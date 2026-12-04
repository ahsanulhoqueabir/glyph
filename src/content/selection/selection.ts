import type { MessageInfo, PlatformAdapter } from '@/adapters/base.adapter';

export interface MessageSelection { range: Range; message: MessageInfo }

/**
 * Returns the current selection if it lies within exactly one message's
 * content, clipped to that content root; otherwise null.
 */
export function currentMessageSelection(adapter: PlatformAdapter, doc: Document): MessageSelection | null {
  const sel = doc.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  if (!range.toString().trim()) return null;
  const a = adapter.findMessageForNode(range.startContainer);
  const b = adapter.findMessageForNode(range.endContainer);
  if (!a || !b || a.id !== b.id) return null;
  const root = a.contentRoot;
  const clipped = range.cloneRange();
  if (!root.contains(clipped.startContainer)) clipped.setStart(root, 0);
  if (!root.contains(clipped.endContainer)) clipped.setEnd(root, root.childNodes.length);
  if (clipped.collapsed || !clipped.toString().trim()) return null;
  return { range: clipped, message: a };
}

/** Selection spans more than one message (used to show a hint). */
export function selectionSpansMessages(adapter: PlatformAdapter, doc: Document): boolean {
  const sel = doc.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return false;
  const r = sel.getRangeAt(0);
  const a = adapter.findMessageForNode(r.startContainer);
  const b = adapter.findMessageForNode(r.endContainer);
  return !!a && !!b && a.id !== b.id;
}

/** Caret position under a point (for clicking existing highlights). */
export function caretAt(doc: Document, x: number, y: number): { node: Node; offset: number } | null {
  const d = doc as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  if (d.caretPositionFromPoint) {
    const p = d.caretPositionFromPoint(x, y);
    return p ? { node: p.offsetNode, offset: p.offset } : null;
  }
  if (d.caretRangeFromPoint) {
    const r = d.caretRangeFromPoint(x, y);
    return r ? { node: r.startContainer, offset: r.startOffset } : null;
  }
  return null;
}
