import type { ConversationIdentity } from '@/shared/types/identity';
import type { MessageRole } from '@/shared/types/models';
import { commonSkip, cssEscape, type MessageInfo, type PlatformAdapter } from '../base.adapter';
import { CHATGPT_HOSTS, CONVERSATION_PATH, GENERIC_TITLES, PROJECT_SEGMENT, SEL } from './selectors';

export interface ParsedChatGptPath {
  conversationId: string;
  projectId: string | null;
  gizmoSegment: string | null;
}

/** Pure URL parsing (unit-tested). */
export function parseChatGptPath(pathname: string): ParsedChatGptPath | null {
  const m = CONVERSATION_PATH.exec(pathname);
  if (!m) return null;
  const segment = m[1] ?? null;
  const project = segment ? PROJECT_SEGMENT.exec(segment) : null;
  return { conversationId: m[2]!, projectId: project ? project[1]! : null, gizmoSegment: segment };
}

function cleanTitle(raw: string | null | undefined): string {
  const t = (raw ?? '').replace(/\s*[-|–]\s*ChatGPT\s*$/i, '').trim();
  return GENERIC_TITLES.has(t.toLowerCase()) ? '' : t;
}

function legacyInfo(el: Element): MessageInfo | null {
  const id = el.getAttribute('data-message-id');
  if (!id) return null;
  const r = el.getAttribute('data-message-author-role');
  const role: MessageRole = r === 'user' || r === 'assistant' ? r : 'unknown';
  const contentRoot =
    (role === 'assistant' ? el.querySelector(SEL.assistantContent) : el.querySelector(SEL.userContent)) ??
    el.querySelector(SEL.assistantContent) ?? el.querySelector(SEL.userContent) ?? el;
  return { id, element: el, role, contentRoot };
}

function toInfo(el: Element): MessageInfo | null {
  if (el.matches(SEL.legacyMessage)) return legacyInfo(el);
  if (el.matches(SEL.assistantMessage)) {
    const id = el.getAttribute('data-chatgpt-selection-message-id');
    if (!id) return null;
    return { id, element: el, role: 'assistant', contentRoot: el.querySelector(SEL.assistantText) ?? el };
  }
  // Current-layout user message. The id list names the message; the unit key is the fallback.
  const id =
    el.getAttribute('data-chatgpt-search-message-ids')?.trim().split(/\s+/)[0] ||
    el.getAttribute('data-chatgpt-search-unit-key')?.split(':')[0];
  const contentRoot = el.querySelector(SEL.userText);
  return id && contentRoot ? { id, element: el, role: 'user', contentRoot } : null;
}

export class ChatGptAdapter implements PlatformAdapter {
  readonly id = 'chatgpt' as const;
  readonly displayName = 'ChatGPT';
  readonly status = 'supported' as const;

  matches(url: URL): boolean {
    return (CHATGPT_HOSTS as readonly string[]).includes(url.hostname);
  }

  getConversationIdentity(doc: Document, url: URL): ConversationIdentity | null {
    const parsed = parseChatGptPath(url.pathname);
    if (!parsed) return null;
    return {
      platform: 'chatgpt',
      externalId: parsed.conversationId,
      title: this.findTitle(doc, parsed.conversationId),
      url: `${url.origin}${url.pathname}`,
      projectId: parsed.projectId,
      projectName: parsed.projectId ? this.findProjectName(doc, parsed.projectId) : null,
    };
  }

  private findTitle(doc: Document, conversationId: string): string {
    // Sidebar entry for this conversation is the most reliable title source.
    const link = doc.querySelector(`nav a[href$="/c/${cssEscape(conversationId)}"]`);
    const fromNav = cleanTitle(link?.textContent);
    return fromNav || cleanTitle(doc.title);
  }

  private findProjectName(doc: Document, projectId: string): string | null {
    const links = doc.querySelectorAll(`a[href*="/g/${cssEscape(projectId)}"]`);
    for (const a of Array.from(links)) {
      const href = a.getAttribute('href') ?? '';
      if (href.includes('/c/')) continue; // conversation entries inside the project
      const text = a.textContent?.trim();
      if (text) return text;
    }
    return null;
  }

  listMessages(doc: Document): MessageInfo[] {
    const out: MessageInfo[] = [];
    for (const el of Array.from(doc.querySelectorAll(SEL.message))) {
      const info = toInfo(el);
      if (info) out.push(info);
    }
    return out;
  }

  findMessageForNode(node: Node): MessageInfo | null {
    const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
    const msg = el?.closest(SEL.message);
    return msg ? toInfo(msg) : null;
  }

  findMessageById(doc: Document, messageId: string): MessageInfo | null {
    const direct = doc.querySelector(
      `[data-message-id="${cssEscape(messageId)}"][data-message-author-role], [data-chatgpt-selection-message-id="${cssEscape(messageId)}"]`,
    );
    if (direct) return toInfo(direct);
    return this.listMessages(doc).find((m) => m.id === messageId) ?? null;
  }

  shouldSkip(el: Element): boolean {
    return commonSkip(el) || el.matches(SEL.excluded);
  }

  getObserveRoot(doc: Document): Element {
    return doc.querySelector(SEL.main) ?? doc.body;
  }
}
