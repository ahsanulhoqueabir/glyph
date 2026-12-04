import type { Annotation } from '@/shared/types/models';
import { resolveAnchor, strictLocate } from '../anchor-engine/anchor';
import { buildTextIndex, offsetsToRange, type SkipPredicate, type TextIndex } from '../anchor-engine/text-index';

/** Minimal view of a platform's messages. Implemented via platform adapters. */
export interface MessageHandle { id: string; contentRoot: Element }
export interface MessageSource {
  findMessage(messageId: string): MessageHandle | null;
  listMessages(): MessageHandle[];
  skip?: SkipPredicate;
}

export type RestoreOutcome =
  | { id: string; status: 'anchored'; range: Range; messageId: string; method: 'exact-position' | 'context' | 'normalized-context' | 'cross-message' }
  | { id: string; status: 'orphaned'; reason: string }
  | { id: string; status: 'pending'; reason: 'message-not-found' | 'message-empty' };

/**
 * Re-attaches stored anchors to the live DOM. Stateless per call; callers
 * restrict work to messages that actually changed (incremental restoration).
 */
export class RestorationEngine {
  constructor(private readonly source: MessageSource) {}

  restore(annotations: Annotation[], opts: { messageIds?: Set<string>; crossMessageFallback?: boolean } = {}): RestoreOutcome[] {
    const indexes = new Map<string, TextIndex | null>();
    const indexFor = (messageId: string): TextIndex | null => {
      if (indexes.has(messageId)) return indexes.get(messageId)!;
      const handle = this.source.findMessage(messageId);
      const idx = handle ? buildTextIndex(handle.contentRoot, this.source.skip) : null;
      indexes.set(messageId, idx);
      return idx;
    };
    let allIndexes: Array<{ id: string; index: TextIndex }> | null = null;
    const everyMessage = () => {
      if (!allIndexes) allIndexes = this.source.listMessages().map((m) => ({ id: m.id, index: buildTextIndex(m.contentRoot, this.source.skip) }));
      return allIndexes;
    };

    const out: RestoreOutcome[] = [];
    for (const a of annotations) {
      if (a.deleted) continue;
      if (opts.messageIds && !opts.messageIds.has(a.messageId)) continue;
      const index = indexFor(a.messageId);
      if (!index) {
        if (opts.crossMessageFallback) {
          const hits = everyMessage()
            .map((m) => ({ m, hit: strictLocate(m.index.text, a.anchor) }))
            .filter((h) => h.hit !== null);
          if (hits.length === 1 && hits[0]!.hit !== 'ambiguous') {
            const { m, hit } = hits[0]! as { m: { id: string; index: TextIndex }; hit: { start: number; end: number } };
            const range = offsetsToRange(m.index, hit.start, hit.end);
            if (range) { out.push({ id: a.id, status: 'anchored', range, messageId: m.id, method: 'cross-message' }); continue; }
          }
        }
        out.push({ id: a.id, status: 'pending', reason: 'message-not-found' });
        continue;
      }
      if (!index.text.trim()) { out.push({ id: a.id, status: 'pending', reason: 'message-empty' }); continue; }
      const match = resolveAnchor(index.text, a.anchor);
      if (!match.ok) { out.push({ id: a.id, status: 'orphaned', reason: match.reason }); continue; }
      const range = offsetsToRange(index, match.start, match.end);
      if (!range) { out.push({ id: a.id, status: 'orphaned', reason: 'range-failed' }); continue; }
      out.push({ id: a.id, status: 'anchored', range, messageId: a.messageId, method: match.method });
    }
    return out;
  }
}
