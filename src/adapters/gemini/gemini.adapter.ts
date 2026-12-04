import type { ConversationIdentity } from '@/shared/types/identity';
import { commonSkip, type MessageInfo, type PlatformAdapter } from '../base.adapter';

/**
 * EXPERIMENTAL — not injected by the manifest and not verified on
 * gemini.google.com. Identity parsing is unit-tested; message detection is
 * intentionally unimplemented until it can be verified against the live DOM.
 */
export function parseGeminiPath(pathname: string): { conversationId: string } | null {
  const m = /^\/(?:u\/\d+\/)?app\/([0-9a-zA-Z_-]{6,})(?:\/|$)/.exec(pathname);
  return m ? { conversationId: m[1]! } : null;
}

export class GeminiAdapter implements PlatformAdapter {
  readonly id = 'gemini' as const;
  readonly displayName = 'Gemini';
  readonly status = 'experimental' as const;

  matches(url: URL): boolean { return url.hostname === 'gemini.google.com'; }

  getConversationIdentity(_doc: Document, url: URL): ConversationIdentity | null {
    const p = parseGeminiPath(url.pathname);
    if (!p) return null;
    return { platform: 'gemini', externalId: p.conversationId, title: '', url: `${url.origin}${url.pathname}`, projectId: null, projectName: null };
  }

  listMessages(_doc: Document): MessageInfo[] { return []; }
  findMessageForNode(_node: Node): MessageInfo | null { return null; }
  findMessageById(_doc: Document, _id: string): MessageInfo | null { return null; }
  shouldSkip(el: Element): boolean { return commonSkip(el); }
  getObserveRoot(doc: Document): Element { return doc.body; }
}
