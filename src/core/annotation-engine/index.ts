import type { Annotation, Note } from '@/shared/types/models';
import { createAnchor } from '../anchor-engine/anchor';
import { buildTextIndex, rangeToOffsets, type SkipPredicate } from '../anchor-engine/text-index';

/** Build an anchor from a DOM range inside a message content root. */
export function anchorFromRange(contentRoot: Element, range: Range, skip?: SkipPredicate) {
  const index = buildTextIndex(contentRoot, skip);
  const offsets = rangeToOffsets(index, range);
  if (!offsets) return null;
  return createAnchor(index.text, offsets.start, offsets.end);
}

/** Highlight notes keyed by annotation id (latest live note wins). */
export function notesByAnnotation(notes: Note[]): Map<string, Note> {
  const m = new Map<string, Note>();
  for (const n of notes) {
    if (n.deleted || n.kind !== 'highlight' || !n.annotationId) continue;
    const prev = m.get(n.annotationId);
    if (!prev || n.updatedAt > prev.updatedAt) m.set(n.annotationId, n);
  }
  return m;
}

/** Sort annotations by message order in the page, then by position. */
export function sortByDocumentOrder(annotations: Annotation[], messageOrder: string[]): Annotation[] {
  const rank = new Map(messageOrder.map((id, i) => [id, i]));
  return [...annotations].sort((a, b) =>
    (rank.get(a.messageId) ?? 1e9) - (rank.get(b.messageId) ?? 1e9) || a.anchor.start - b.anchor.start || a.createdAt - b.createdAt);
}
