import type { ConversationIdentity } from '@/shared/types/identity';
import { commonSkip, type MessageInfo, type PlatformAdapter } from '../base.adapter';

/**
 * EXPERIMENTAL — not injected by the manifest and not verified on claude.ai.
 * Identity parsing is unit-tested. Message detection is a starting point
 * for whoever completes this adapter (see docs/PLATFORM_ADAPTERS.md).
 * Claude does not expose stable per-message ids in the DOM, so a complete
 * implementation must derive one (e.g. turn index + content hash) and accept
 * that edits/regenerations change it.
 */
export function parseClaudePath(pathname: string): { conversationId: string; projectId: string | null } | null {
  const m = /^\/chat\/([0-9a-f-]{36})(?:\/|$)/i.exec(pathname);
  return m ? { conversationId: m[1]!, projectId: null } : null;
}

export class ClaudeAdapter implements PlatformAdapter {
  readonly id = 'claude' as const;
  readonly displayName = 'Claude';
  readonly status = 'experimental' as const;

  matches(url: URL): boolean { return url.hostname === 'claude.ai'; }

  getConversationIdentity(doc: Document, url: URL): ConversationIdentity | null {
    const p = parseClaudePath(url.pathname);
    if (!p) return null;
    const title = (doc.title ?? '').replace(/\s*[-|–]\s*Claude\s*$/i, '').trim();
    return { platform: 'claude', externalId: p.conversationId, title: title === 'Claude' ? '' : title, url: `${url.origin}${url.pathname}`, projectId: null, projectName: null };
  }

  listMessages(_doc: Document): MessageInfo[] { return []; }
  findMessageForNode(_node: Node): MessageInfo | null { return null; }
  findMessageById(_doc: Document, _id: string): MessageInfo | null { return null; }
  shouldSkip(el: Element): boolean { return commonSkip(el); }
  getObserveRoot(doc: Document): Element { return doc.body; }
}
