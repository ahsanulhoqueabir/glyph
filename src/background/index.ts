/**
 * GLYPH background service worker.
 * - Owns the IndexedDB (extension origin) and serves the typed RPC API.
 * - Broadcasts change events to extension pages and content scripts.
 * - No network access, no telemetry.
 */
import { getDb } from '@/database/db';
import { affectedConversations, dispatch, MUTATING_METHODS } from '@/services/api';
import { createContext, type ServiceContext } from '@/services/context';
import { EVENT_CHANNEL, RPC_CHANNEL, type GlyphEvent, type RpcRequest } from '@/shared/messaging/protocol';
import type { ApiMethod } from '@/shared/schemas/api';

let ctxPromise: Promise<ServiceContext> | null = null;
function context(): Promise<ServiceContext> {
  if (!ctxPromise) ctxPromise = createContext(getDb()).catch((e) => { ctxPromise = null; throw e; });
  return ctxPromise;
}

async function broadcast(event: GlyphEvent): Promise<void> {
  // Extension pages (side panel, popup, dashboard).
  chrome.runtime.sendMessage(event).catch(() => undefined);
  // Content scripts. Tabs without a GLYPH content script simply reject.
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) if (tab.id !== undefined) chrome.tabs.sendMessage(tab.id, event).catch(() => undefined);
}

function isRpc(msg: unknown): msg is RpcRequest {
  return !!msg && typeof msg === 'object' && (msg as RpcRequest).channel === RPC_CHANNEL && typeof (msg as RpcRequest).method === 'string';
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false; // only our own extension contexts
  if (!isRpc(msg)) return false;
  (async () => {
    const ctx = await context();
    const res = await dispatch(ctx, msg.method, msg.params);
    sendResponse(res);
    if (res.ok && MUTATING_METHODS.has(msg.method as ApiMethod)) {
      await broadcast({ channel: EVENT_CHANNEL, type: 'data-changed', conversationIds: affectedConversations(msg.method as ApiMethod, msg.params, res.result) });
    }
  })().catch((e) => sendResponse({ ok: false, error: { code: 'internal', message: String(e?.message ?? e) } }));
  return true; // async response
});

chrome.runtime.onInstalled.addListener(() => {
  void context();
  // Clicking the toolbar icon opens the popup; the side panel opens from there.
  chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: false }).catch(() => undefined);
});
