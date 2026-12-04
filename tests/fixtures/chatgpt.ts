/**
 * Minimal ChatGPT-like DOM used by unit tests and (as HTML) by the e2e
 * fake chatgpt.com. Mirrors the attributes GLYPH's adapter relies on.
 */
export interface FixtureOptions {
  conversationId: string;
  title?: string;
  projectId?: string;
  projectName?: string;
}

export const ASSISTANT_1 = 'Ownership is Rust\'s most unique feature. It enables memory safety without a garbage collector.';

export function chatgptHtml(o: FixtureOptions): string {
  const href = o.projectId ? `/g/${o.projectId}-slug/c/${o.conversationId}` : `/c/${o.conversationId}`;
  return `
  <nav>
    ${o.projectId ? `<a href="/g/${o.projectId}-slug/project">${o.projectName ?? ''}</a>` : ''}
    <a href="${href}">${o.title ?? ''}</a>
    <a href="/c/other-conversation-0000">Other chat</a>
  </nav>
  <main>
    <article data-testid="conversation-turn-1">
      <div data-message-author-role="user" data-message-id="msg-user-1"><div class="whitespace-pre-wrap">Explain Rust ownership briefly.</div></div>
    </article>
    <article data-testid="conversation-turn-2">
      <div data-message-author-role="assistant" data-message-id="msg-asst-1"><div class="markdown prose"><p>Ownership is Rust's most unique feature. It enables <strong>memory safety</strong> without a garbage collector.</p><pre><div>rust<button>Copy code</button></div><code>let s = String::from("hi");</code></pre></div></div>
    </article>
    <article data-testid="conversation-turn-3">
      <div data-message-author-role="user" data-message-id="msg-user-2"><div class="whitespace-pre-wrap">And borrowing?</div></div>
    </article>
    <article data-testid="conversation-turn-4">
      <div data-message-author-role="assistant" data-message-id="msg-asst-2"><div class="markdown prose"><p>Borrowing lets you reference data without taking ownership.</p><ul><li>Shared references: &amp;T</li><li>Mutable references: &amp;mut T</li></ul></div></div>
    </article>
  </main>`;
}

export function chatgptFixture(o: FixtureOptions): void {
  document.title = o.title ? `${o.title} - ChatGPT` : 'ChatGPT';
  document.body.innerHTML = chatgptHtml(o);
}

/** Current chatgpt.com layout (attribute names copied from the live page, Dec 2026; text is invented). */
export function chatgptCurrentHtml(): string {
  const turn = (id: string, question: string, answer: string) => `
    <div data-virtualized-turn=""><div data-turn-key="${id}"><div data-content-search-turn-key="${id}">
      <h4 class="sr-only" data-conversation-role="user">You said:</h4>
      <div data-chatgpt-search-unit-key="${id}:0:user" data-chatgpt-search-message-ids="${id}">
        <div data-content-search-unit-key="${id}:0:user"><div data-user-message-bubble="true">
          <div data-search-result-target=""><div class="text-size-chat whitespace-pre-wrap"><span class="block whitespace-pre-wrap">${question}</span></div></div>
        </div><div data-markdown-copy="exclude"><button>Copy</button></div></div>
      </div>
      <div data-content-search-unit-key="${id}:4:assistant" data-chatgpt-search-unit-key="${id}:4:assistant" data-chatgpt-search-message-ids="${id} reply-${id}" data-chatgpt-assistant-response="">
        <h4 class="sr-only" data-conversation-role="assistant">ChatGPT said:</h4>
        <div data-response-body="reply-${id}"><div data-chatgpt-selection-message-id="reply-${id}">
          <div data-selected-text-overlay-target="x"><div><p>${answer}</p></div></div>
        </div></div>
      </div>
    </div></div></div>`;
  return `<main>${turn('turn-1', 'Explain Rust ownership briefly.', ASSISTANT_1)}${turn('turn-2', 'And borrowing?', 'Borrowing lets you reference data.')}</main>`;
}
