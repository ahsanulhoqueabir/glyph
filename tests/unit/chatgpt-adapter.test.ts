import { describe, expect, it } from 'vitest';
import { ChatGptAdapter, parseChatGptPath } from '@/adapters/chatgpt/chatgpt.adapter';
import { conversationKey } from '@/shared/types/identity';
import { ASSISTANT_1, chatgptCurrentHtml, chatgptFixture } from '../fixtures/chatgpt';

const CID = '6751f0aa-1234-8000-9abc-0123456789ab';
const PROJECT = 'g-p-67a1b2c3d4e5f60718293a4b5c6d7e8f';

describe('ChatGPT URL parsing', () => {
  it('parses normal conversations', () => {
    expect(parseChatGptPath(`/c/${CID}`)).toEqual({ conversationId: CID, projectId: null, gizmoSegment: null });
  });
  it('parses project conversations', () => {
    expect(parseChatGptPath(`/g/${PROJECT}-research/c/${CID}`)).toEqual({ conversationId: CID, projectId: PROJECT, gizmoSegment: `${PROJECT}-research` });
  });
  it('parses custom GPT conversations without treating them as projects', () => {
    expect(parseChatGptPath(`/g/g-abc123XYZ-code-helper/c/${CID}`)?.projectId).toBeNull();
  });
  it('returns null for non-conversation pages', () => {
    for (const p of ['/', '/gpts', `/share/${CID}`, `/g/${PROJECT}-research/project`, '/c/']) expect(parseChatGptPath(p)).toBeNull();
  });
});

describe('ChatGPT adapter', () => {
  const adapter = new ChatGptAdapter();

  it('matches only ChatGPT hosts', () => {
    expect(adapter.matches(new URL('https://chatgpt.com/c/x'))).toBe(true);
    expect(adapter.matches(new URL('https://chat.openai.com/'))).toBe(true);
    expect(adapter.matches(new URL('https://example.com/'))).toBe(false);
  });

  it('extracts identity, title from the sidebar and strips query strings', () => {
    chatgptFixture({ conversationId: CID, title: 'Rust ownership deep dive' });
    const id = adapter.getConversationIdentity(document, new URL(`https://chatgpt.com/c/${CID}?model=gpt-5`))!;
    expect(id).toMatchObject({ platform: 'chatgpt', externalId: CID, title: 'Rust ownership deep dive', projectId: null, url: `https://chatgpt.com/c/${CID}` });
  });

  it('gives the same primary key for project and direct URLs of a conversation', () => {
    chatgptFixture({ conversationId: CID, title: 'Plan', projectId: PROJECT, projectName: 'Thesis research' });
    const viaProject = adapter.getConversationIdentity(document, new URL(`https://chatgpt.com/g/${PROJECT}-thesis/c/${CID}`))!;
    const direct = adapter.getConversationIdentity(document, new URL(`https://chatgpt.com/c/${CID}`))!;
    expect(viaProject.projectId).toBe(PROJECT);
    expect(viaProject.projectName).toBe('Thesis research');
    expect(conversationKey(viaProject.platform, viaProject.externalId)).toBe(conversationKey(direct.platform, direct.externalId));
  });

  it('ignores generic document titles', () => {
    document.body.innerHTML = '<main></main>';
    document.title = 'ChatGPT';
    expect(adapter.getConversationIdentity(document, new URL(`https://chatgpt.com/c/${CID}`))!.title).toBe('');
  });

  it('lists messages with roles and content roots', () => {
    chatgptFixture({ conversationId: CID });
    const msgs = adapter.listMessages(document);
    expect(msgs.map((m) => [m.id, m.role])).toEqual([['msg-user-1', 'user'], ['msg-asst-1', 'assistant'], ['msg-user-2', 'user'], ['msg-asst-2', 'assistant']]);
    expect(msgs[1]!.contentRoot.classList.contains('markdown')).toBe(true);
    expect(msgs[0]!.contentRoot.classList.contains('whitespace-pre-wrap')).toBe(true);
  });

  it('finds the message containing a node and by id', () => {
    chatgptFixture({ conversationId: CID });
    const strong = document.querySelector('[data-message-id="msg-asst-1"] strong')!;
    expect(adapter.findMessageForNode(strong.firstChild!)?.id).toBe('msg-asst-1');
    expect(adapter.findMessageById(document, 'msg-user-2')?.role).toBe('user');
    expect(adapter.findMessageForNode(document.querySelector('nav')!)).toBeNull();
  });

  it('skips buttons and hidden KaTeX MathML from anchor text', () => {
    const el = document.createElement('span');
    el.className = 'katex-mathml';
    expect(adapter.shouldSkip(el)).toBe(true);
    expect(adapter.shouldSkip(document.createElement('button'))).toBe(true);
    expect(adapter.shouldSkip(document.createElement('p'))).toBe(false);
  });
});

describe('ChatGPT adapter: current layout', () => {
  const adapter = new ChatGptAdapter();

  it('lists user and assistant messages with clean content roots', () => {
    document.body.innerHTML = chatgptCurrentHtml();
    const msgs = adapter.listMessages(document);
    expect(msgs.map((m) => [m.id, m.role])).toEqual([['turn-1', 'user'], ['reply-turn-1', 'assistant'], ['turn-2', 'user'], ['reply-turn-2', 'assistant']]);
    expect(msgs[0]!.contentRoot.textContent).toBe('Explain Rust ownership briefly.');
    expect(msgs[1]!.contentRoot.textContent?.trim()).toBe(ASSISTANT_1);
  });

  it('finds messages from selected text and by id', () => {
    document.body.innerHTML = chatgptCurrentHtml();
    for (const m of adapter.listMessages(document)) {
      const text = document.createTreeWalker(m.contentRoot, NodeFilter.SHOW_TEXT);
      let n = text.nextNode();
      while (n && !n.textContent?.trim()) n = text.nextNode();
      expect(adapter.findMessageForNode(n!)?.id).toBe(m.id);
      expect(adapter.findMessageById(document, m.id)?.role).toBe(m.role);
    }
    expect(adapter.findMessageById(document, 'missing')).toBeNull();
  });
});
