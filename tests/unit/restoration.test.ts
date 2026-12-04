import { beforeEach, describe, expect, it } from 'vitest';
import { messageSource } from '@/adapters/base.adapter';
import { ChatGptAdapter } from '@/adapters/chatgpt/chatgpt.adapter';
import { anchorFromRange } from '@/core/annotation-engine';
import { RestorationEngine } from '@/core/restoration-engine';
import { createRecord, tombstone } from '@/core/sync/records';
import type { Annotation, TextAnchor } from '@/shared/types/models';
import { chatgptFixture } from '../fixtures/chatgpt';

const CID = '6751f0aa-1234-8000-9abc-0123456789ab';
const adapter = new ChatGptAdapter();
const skip = (el: Element) => adapter.shouldSkip(el);

function selectText(messageId: string, needle: string): { range: Range; root: Element } {
  const msg = adapter.findMessageById(document, messageId)!;
  const walker = document.createTreeWalker(msg.contentRoot, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const i = (n as Text).data.indexOf(needle);
    if (i >= 0) {
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + needle.length);
      return { range: r, root: msg.contentRoot };
    }
  }
  throw new Error('needle not in DOM: ' + needle);
}

function annotation(id: string, messageId: string, anchor: TextAnchor): Annotation {
  return createRecord<Annotation>('annotation', id, {
    conversationId: `chatgpt:${CID}`, messageId, messageRole: 'assistant', color: 'yellow', anchor, restoreStatus: 'pending', restoreCheckedAt: null,
  }, 'dev', 1);
}

describe('restoration engine (ChatGPT DOM)', () => {
  beforeEach(() => chatgptFixture({ conversationId: CID, title: 'Rust' }));

  it('creates an anchor across inline formatting and restores it after a full re-render', () => {
    // Select "enables memory safety without" which spans a <strong>.
    const msg = adapter.findMessageById(document, 'msg-asst-1')!;
    const p = msg.contentRoot.querySelector('p')!;
    const range = document.createRange();
    range.setStart(p.firstChild!, (p.firstChild as Text).data.indexOf('enables'));
    range.setEnd(p.lastChild!, ' without'.length);
    const anchor = anchorFromRange(msg.contentRoot, range, skip)!;
    expect(anchor.exact).toBe('enables memory safety without');

    // Simulate navigating away and back: the whole DOM is rebuilt.
    chatgptFixture({ conversationId: CID, title: 'Rust' });
    const out = new RestorationEngine(messageSource(adapter, document)).restore([annotation('a1', 'msg-asst-1', anchor)]);
    expect(out).toHaveLength(1);
    expect(out[0]!.status).toBe('anchored');
    if (out[0]!.status === 'anchored') expect(out[0]!.range.toString()).toBe('enables memory safety without');
  });

  it('excludes code-block button text from anchor coordinates', () => {
    const { range, root } = selectText('msg-asst-1', 'String::from');
    const anchor = anchorFromRange(root, range, skip)!;
    expect(anchor.prefix).not.toContain('Copy code');
  });

  it('marks an annotation orphaned when its text was edited away', () => {
    const { range, root } = selectText('msg-asst-2', 'reference data');
    const anchor = anchorFromRange(root, range, skip)!;
    document.querySelector('[data-message-id="msg-asst-2"] p')!.textContent = 'Borrowing is explained differently now.';
    const [o] = new RestorationEngine(messageSource(adapter, document)).restore([annotation('a2', 'msg-asst-2', anchor)]);
    expect(o).toMatchObject({ status: 'orphaned', reason: 'not-found' });
  });

  it('keeps an annotation pending (not orphaned) when its message is not rendered yet', () => {
    const { range, root } = selectText('msg-asst-2', 'reference data');
    const anchor = anchorFromRange(root, range, skip)!;
    const turn = document.querySelector('[data-testid="conversation-turn-4"]')!;
    turn.remove(); // lazy-loaded / not yet rendered
    const [o] = new RestorationEngine(messageSource(adapter, document)).restore([annotation('a3', 'msg-asst-2', anchor)]);
    expect(o).toMatchObject({ status: 'pending', reason: 'message-not-found' });
  });

  it('recovers via strict cross-message fallback when the platform changed the message id', () => {
    const { range, root } = selectText('msg-asst-2', 'reference data without taking');
    const anchor = anchorFromRange(root, range, skip)!;
    document.querySelector('[data-message-id="msg-asst-2"]')!.setAttribute('data-message-id', 'msg-asst-2-regenerated');
    const [o] = new RestorationEngine(messageSource(adapter, document)).restore([annotation('a4', 'msg-asst-2', anchor)], { crossMessageFallback: true });
    expect(o).toMatchObject({ status: 'anchored', messageId: 'msg-asst-2-regenerated', method: 'cross-message' });
  });

  it('restores incrementally (only requested messages) and skips tombstones', () => {
    const a = selectText('msg-asst-1', 'garbage collector');
    const b = selectText('msg-asst-2', 'Borrowing');
    const anns = [
      annotation('x1', 'msg-asst-1', anchorFromRange(a.root, a.range, skip)!),
      annotation('x2', 'msg-asst-2', anchorFromRange(b.root, b.range, skip)!),
    ];
    const engine = new RestorationEngine(messageSource(adapter, document));
    expect(engine.restore(anns, { messageIds: new Set(['msg-asst-2']) }).map((o) => o.id)).toEqual(['x2']);
    expect(engine.restore([tombstone('annotation', anns[0]!, 'dev', 5), anns[1]!]).map((o) => o.id)).toEqual(['x2']);
  });
});
