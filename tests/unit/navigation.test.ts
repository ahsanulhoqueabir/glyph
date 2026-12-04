import { afterEach, describe, expect, it, vi } from 'vitest';
import { watchNavigation } from '@/content/observers/navigation';
import { watchMessages } from '@/content/observers/mutations';
import { ChatGptAdapter } from '@/adapters/chatgpt/chatgpt.adapter';
import { chatgptFixture } from '../fixtures/chatgpt';

describe('SPA navigation detection', () => {
  afterEach(() => vi.useRealTimers());

  it('detects pushState navigations (which content scripts cannot intercept) via polling', async () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    const stop = watchNavigation((href) => seen.push(new URL(href).pathname), 100);
    history.pushState({}, '', '/c/first-conversation-0001');
    vi.advanceTimersByTime(150);
    history.pushState({}, '', '/g/g-p-abc-proj/c/second-conversation-0002');
    vi.advanceTimersByTime(150);
    stop();
    history.pushState({}, '', '/c/ignored-after-stop-0003');
    vi.advanceTimersByTime(150);
    expect(seen).toEqual(['/c/first-conversation-0001', '/g/g-p-abc-proj/c/second-conversation-0002']);
  });

  it('detects popstate (back/forward)', async () => {
    const seen: string[] = [];
    const stop = watchNavigation((href) => seen.push(new URL(href).pathname), 10_000);
    history.pushState({}, '', '/c/back-forward-test-0001');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await new Promise((r) => setTimeout(r, 5));
    stop();
    expect(seen).toContain('/c/back-forward-test-0001');
  });
});

describe('message mutation observer', () => {
  it('reports changed message ids (debounced) and structural changes', async () => {
    chatgptFixture({ conversationId: 'abcdef12-0000-0000-0000-000000000000' });
    const calls: Array<{ ids: string[]; structural: boolean }> = [];
    const stop = watchMessages(new ChatGptAdapter(), document, (ids, structural) => calls.push({ ids: [...ids].sort(), structural }), 20);
    document.querySelector('[data-message-id="msg-asst-1"] p')!.append(' streamed token');
    document.querySelector('[data-message-id="msg-asst-2"] p')!.append(' another');
    await new Promise((r) => setTimeout(r, 60));
    const art = document.createElement('article');
    art.innerHTML = '<div data-message-author-role="assistant" data-message-id="msg-new"><div class="markdown">new</div></div>';
    document.querySelector('main')!.append(art);
    await new Promise((r) => setTimeout(r, 60));
    stop();
    expect(calls[0]).toEqual({ ids: ['msg-asst-1', 'msg-asst-2'], structural: false });
    expect(calls[1]!.structural).toBe(true);
  });
});
