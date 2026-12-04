/**
 * Maps a DOM subtree to a flat string and back. The flat string ("anchor
 * text") is the concatenation of visible text nodes in document order,
 * excluding nodes rejected by `skip` (UI chrome such as buttons). It is the
 * coordinate space for all anchors.
 */
export interface TextSegment { node: Text; start: number; end: number }
export interface TextIndex { root: Element; text: string; segments: TextSegment[] }

export type SkipPredicate = (el: Element) => boolean;

export function buildTextIndex(root: Element, skip?: SkipPredicate): TextIndex {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        return skip && skip(node as Element) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const segments: TextSegment[] = [];
  const parts: string[] = [];
  let pos = 0;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n as Text;
    const len = t.data.length;
    if (!len) continue;
    segments.push({ node: t, start: pos, end: pos + len });
    parts.push(t.data);
    pos += len;
  }
  return { root, text: parts.join(''), segments };
}

/** Text offset of a DOM boundary point within the index. */
export function boundaryToOffset(index: TextIndex, container: Node, offset: number): number {
  if (container.nodeType === Node.TEXT_NODE) {
    const seg = index.segments.find((s) => s.node === container);
    if (seg) return seg.start + Math.min(offset, seg.end - seg.start);
  }
  const probe = index.root.ownerDocument.createRange();
  try {
    probe.setStart(container, offset);
  } catch {
    return -1;
  }
  probe.collapse(true);
  for (const seg of index.segments) {
    // First text node that starts at or after the boundary point.
    if (probe.comparePoint(seg.node, 0) >= 0) return seg.start;
    // Boundary lies inside this (non-indexed-container) text node's span.
    if (probe.comparePoint(seg.node, seg.node.data.length) > 0) {
      return container.nodeType === Node.TEXT_NODE ? seg.start : seg.end;
    }
  }
  return index.text.length;
}

export function rangeToOffsets(index: TextIndex, range: Range): { start: number; end: number } | null {
  if (!index.root.contains(range.commonAncestorContainer) && range.commonAncestorContainer !== index.root) {
    // Clip a range that extends beyond the root to the root's bounds.
    const clipped = range.cloneRange();
    if (!index.root.contains(range.startContainer)) clipped.setStart(index.root, 0);
    if (!index.root.contains(range.endContainer)) clipped.setEnd(index.root, index.root.childNodes.length);
    range = clipped;
  }
  const start = boundaryToOffset(index, range.startContainer, range.startOffset);
  const end = boundaryToOffset(index, range.endContainer, range.endOffset);
  if (start < 0 || end < 0 || end <= start) return null;
  return { start, end };
}

export function offsetsToRange(index: TextIndex, start: number, end: number): Range | null {
  if (start < 0 || end > index.text.length || end <= start) return null;
  let startSeg: TextSegment | undefined;
  let endSeg: TextSegment | undefined;
  for (const s of index.segments) {
    if (!startSeg && start >= s.start && start < s.end) startSeg = s;
    if (end > s.start && end <= s.end) { endSeg = s; if (startSeg) break; }
  }
  if (!startSeg || !endSeg) return null;
  const range = index.root.ownerDocument.createRange();
  range.setStart(startSeg.node, start - startSeg.start);
  range.setEnd(endSeg.node, end - endSeg.start);
  return range;
}
