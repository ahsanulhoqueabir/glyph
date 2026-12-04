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
