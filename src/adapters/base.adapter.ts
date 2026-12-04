import type { MessageHandle, MessageSource } from '@/core/restoration-engine';
import type { ConversationIdentity } from '@/shared/types/identity';
import type { MessageRole, PlatformId } from '@/shared/types/models';

/**
 * Support level of an adapter.
 * - `supported`: implemented and verified; injected via the manifest.
 * - `experimental`: identity/message logic exists and is unit-tested against
 *   fixtures, but it has NOT been verified on the live site. Not injected.
 */
export type AdapterStatus = 'supported' | 'experimental';

export interface MessageInfo extends MessageHandle {
  element: Element;
  role: MessageRole;
}

/**
 * Everything platform-specific lives behind this interface. The core
 * engines (anchoring, restoration, sync, search) never touch platform DOM.
 */
export interface PlatformAdapter {
  readonly id: PlatformId;
  readonly displayName: string;
  readonly status: AdapterStatus;

  /** Whether this adapter handles the given URL. */
  matches(url: URL): boolean;

  /** Stable identity of the open conversation, or null (e.g. new chat, settings page). */
  getConversationIdentity(doc: Document, url: URL): ConversationIdentity | null;

  /** All message elements currently rendered, in document order. */
  listMessages(doc: Document): MessageInfo[];

  /** Message containing `node` (selection endpoints, hover targets). */
  findMessageForNode(node: Node): MessageInfo | null;

  /** Message by platform id, if rendered. */
  findMessageById(doc: Document, messageId: string): MessageInfo | null;

  /** Elements excluded from anchor text (buttons, hidden a11y text, ...). */
  shouldSkip(el: Element): boolean;

  /** Subtree to watch for new/changed messages. */
  getObserveRoot(doc: Document): Element;
}

/** Bridge an adapter to the restoration engine's MessageSource. */
export function messageSource(adapter: PlatformAdapter, doc: Document): MessageSource {
  return {
    findMessage: (id) => adapter.findMessageById(doc, id),
    listMessages: () => adapter.listMessages(doc),
    skip: (el) => adapter.shouldSkip(el),
  };
}

/** Shared skip rules every adapter should apply. */
export function commonSkip(el: Element): boolean {
  if (el.hasAttribute('data-glyph-ui')) return true;
  const tag = el.tagName;
  if (tag === 'BUTTON' || tag === 'SVG' || tag === 'svg' || tag === 'STYLE' || tag === 'SCRIPT' || tag === 'TEXTAREA' || tag === 'INPUT') return true;
  if (el.classList.contains('sr-only')) return true;
  return false;
}

export function cssEscape(value: string): string {
  const css = (globalThis as { CSS?: { escape?: (s: string) => string } }).CSS;
  if (css?.escape) return css.escape(value);
  return value.replace(/["\\\]\[]/g, '\\$&');
}
