import { TAB_CHANNEL, type TabContext, type TabRequest } from './protocol';

export async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

type Req = TabRequest extends infer R ? R extends { type: infer _T } ? Omit<R, 'channel'> : never : never;

/** Ask the GLYPH content script in a tab. Resolves null if the tab has none. */
export async function askTab<T = unknown>(tabId: number, req: Req): Promise<T | null> {
  try {
    return (await chrome.tabs.sendMessage(tabId, { channel: TAB_CHANNEL, ...req })) as T;
  } catch {
    return null;
  }
}

export async function tabContext(tabId: number): Promise<TabContext | null> {
  return askTab<TabContext>(tabId, { type: 'get-context' });
}
