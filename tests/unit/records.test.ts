import { describe, expect, it } from 'vitest';
import { compareRevisions, contentHash, createRecord, mergeHistories, reviseRecord, tombstone } from '@/core/sync/records';
import type { Note } from '@/shared/types/models';

const base = (): Note => createRecord<Note>('note', 'n1', {
  conversationId: 'chatgpt:abc', kind: 'conversation', annotationId: null, messageId: null, body: 'hello',
}, 'devA', 1000);

describe('revision records', () => {
  it('creates v1 with a content-derived rev', () => {
    const n = base();
    expect(n.version).toBe(1);
    expect(n.rev).toMatch(/^1-[0-9a-f]+$/);
    expect(n.revHistory).toEqual([]);
    expect(n.deleted).toBe(0);
  });

  it('bumps version and records ancestry only when replicated content changes', () => {
    const n = base();
    const same = reviseRecord('note', n, { body: 'hello' }, 'devA', 2000);
    expect(same.changed).toBe(false);
    const next = reviseRecord('note', n, { body: 'hello world' }, 'devA', 2000);
    expect(next.changed).toBe(true);
    expect(next.record.version).toBe(2);
    expect(next.record.revHistory).toEqual([n.rev]);
    expect(next.record.updatedAt).toBe(2000);
  });

  it('ignores local-only fields in the content hash', () => {
    const a = { id: 'x', restoreStatus: 'anchored', restoreCheckedAt: 1, color: 'yellow' };
    const b = { id: 'x', restoreStatus: 'orphaned', restoreCheckedAt: 99, color: 'yellow' };
    expect(contentHash('annotation', a)).toBe(contentHash('annotation', b));
  });

  it('tombstones clear user text but keep identity', () => {
    const t = tombstone('note', base(), 'devA', 3000);
    expect(t.deleted).toBe(1);
    expect(t.deletedAt).toBe(3000);
    expect(t.body).toBe('');
    expect(t.id).toBe('n1');
    expect(t.revHistory).toContain(base().rev);
  });

  it('classifies revision relationships without clocks', () => {
    const a = base();
    const b = reviseRecord('note', a, { body: 'edited on A' }, 'devA', 2000).record;
    expect(compareRevisions('note', a, a)).toBe('identical');
    expect(compareRevisions('note', a, b)).toBe('remote-descends');
    expect(compareRevisions('note', b, a)).toBe('local-descends');
    const c = reviseRecord('note', a, { body: 'edited on B' }, 'devB', 1500).record;
    expect(compareRevisions('note', b, c)).toBe('diverged');
    // Same content reached independently counts as identical.
    const d = reviseRecord('note', a, { body: 'edited on A' }, 'devB', 9999).record;
    expect(compareRevisions('note', b, d)).toBe('identical');
  });

  it('merges histories in version order without duplicates', () => {
    expect(mergeHistories(['1-a', '3-c'], ['2-b', '1-a'])).toEqual(['1-a', '2-b', '3-c']);
  });

  it('forces a new revision when absorbing ancestors (conflict resolution)', () => {
    const a = base();
    const r = reviseRecord('note', a, {}, 'devA', 5000, ['7-ffff']);
    expect(r.changed).toBe(true);
    expect(r.record.version).toBe(8);
    expect(r.record.revHistory).toEqual(expect.arrayContaining([a.rev, '7-ffff']));
  });
});
