import type { ConversationIdentity } from '@/shared/types/identity';
import { hashHex } from '@/shared/utils/hash';
import { commonSkip, type MessageInfo, type PlatformAdapter } from '../base.adapter';

/**
 * EXPERIMENTAL generic adapter: treats the whole page <body> as one
 * "message" keyed by the canonical URL. Useful for static pages; not
 * suitable for SPAs whose content changes without URL changes. Not injected.
 */
export const GENERIC_MESSAGE_ID = 'page';

export function canonicalPageKey(url: URL): string {
  return hashHex(`${url.origin}${url.pathname}${url.search}`);
}

export class GenericAdapter implements PlatformAdapter {
  readonly id = 'generic' as const;
  readonly displayName = 'Web page';
  readonly status = 'experimental' as const;

  matches(url: URL): boolean { return url.protocol === 'https:' || url.protocol === 'http:'; }

  getConversationIdentity(doc: Document, url: URL): ConversationIdentity {
    return { platform: 'generic', externalId: canonicalPageKey(url), title: doc.title.trim(), url: `${url.origin}${url.pathname}${url.search}`, projectId: null, projectName: null };
  }

  private info(doc: Document): MessageInfo {
    return { id: GENERIC_MESSAGE_ID, element: doc.body, contentRoot: doc.body, role: 'unknown' };
  }

  listMessages(doc: Document): MessageInfo[] { return [this.info(doc)]; }
  findMessageForNode(node: Node): MessageInfo | null { return node.ownerDocument ? this.info(node.ownerDocument) : null; }
  findMessageById(doc: Document, id: string): MessageInfo | null { return id === GENERIC_MESSAGE_ID ? this.info(doc) : null; }
  shouldSkip(el: Element): boolean { return commonSkip(el) || el.tagName === 'NAV' || el.tagName === 'NOSCRIPT'; }
  getObserveRoot(doc: Document): Element { return doc.body; }
}
