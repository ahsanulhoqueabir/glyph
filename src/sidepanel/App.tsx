import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ConversationBundle } from '@/services/query.service';
import { useGlyphEvents, useTheme, useToast } from '@/shared/hooks';
import { api } from '@/shared/messaging/client';
import type { TabContext } from '@/shared/messaging/protocol';
import { activeTab, askTab, tabContext } from '@/shared/messaging/tabs';
import { ConversationItems, type ItemActions, type PanelTab } from '@/shared/ui/AnnotationViews';
import { Badge, EmptyState, IconButton, Logo, SearchInput, Spinner, Tabs, platformName } from '@/shared/ui/components';
import { Toast } from '@/shared/ui/Toast';
import type { RestoreStatus } from '@/shared/types/models';

export function App() {
  useTheme();
  const toast = useToast();
  const [tabId, setTabId] = useState<number | null>(null);
  const [ctx, setCtx] = useState<TabContext | null | undefined>(undefined);
  const [bundle, setBundle] = useState<ConversationBundle | null>(null);
  const [tab, setTab] = useState<PanelTab>('highlights');
  const [query, setQuery] = useState('');

  const refreshContext = useCallback(async () => {
    // `?tabId=N` binds the panel to a specific tab (e.g. when opened as a page).
    const pinned = Number(new URLSearchParams(location.search).get('tabId'));
    const t = Number.isInteger(pinned) && pinned > 0 ? await chrome.tabs.get(pinned).catch(() => undefined) : await activeTab();
    setTabId(t?.id ?? null);
    setCtx(t?.id !== undefined ? await tabContext(t.id) : null);
  }, []);

  useEffect(() => {
    void refreshContext();
    const onActivated = () => void refreshContext();
    const onUpdated = (id: number, info: chrome.tabs.OnUpdatedInfo) => { if (info.status === 'complete' || info.url) { void activeTab().then((t) => { if (t?.id === id) void refreshContext(); }); } };
    chrome.tabs.onActivated.addListener(onActivated);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.windows?.onFocusChanged.addListener(onActivated);
    return () => {
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.windows?.onFocusChanged.removeListener(onActivated);
    };
  }, [refreshContext]);

  const conversationId = ctx?.conversationId ?? null;
  const loadBundle = useCallback(async () => {
    if (!conversationId) { setBundle(null); return; }
    try { setBundle(await api('conversation.bundle', { conversationId })); } catch (e) { toast.show(e instanceof Error ? e.message : 'Failed to load', 'error'); }
  }, [conversationId, toast.show]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void loadBundle(); }, [loadBundle]);

  useGlyphEvents((e, sender) => {
    if (e.type === 'data-changed') {
      if (e.conversationIds === 'all' || (conversationId && e.conversationIds.includes(conversationId))) void loadBundle();
    } else if (e.type === 'context-changed' && sender.tab?.id !== undefined && sender.tab.id === tabId) {
      setCtx(e.context);
    }
  });

  // Live restoration status of the open page is fresher than the stored one.
  const liveStatus = useMemo(() => new Map<string, RestoreStatus>(Object.entries(ctx?.statuses ?? {})), [ctx]);

  const actions: ItemActions = {
    notify: toast.show,
    liveStatus,
    locate: async (target) => {
      if (tabId === null) return;
      const res = await askTab<{ ok: boolean; reason?: string }>(tabId, { type: 'scroll-to', ...target });
      if (!res?.ok && target.annotationId && target.messageId) {
        const r2 = await askTab<{ ok: boolean }>(tabId, { type: 'scroll-to', messageId: target.messageId });
        if (r2?.ok) return;
      }
      if (!res?.ok) toast.show(res?.reason === 'orphaned' ? 'This highlight is orphaned — see Re-anchor below it' : 'Not on screen — scroll the conversation to load it', 'error');
    },
    reanchor: async (annotationId) => {
      if (tabId === null) return;
      const res = await askTab<{ ok: boolean; reason?: string }>(tabId, { type: 'reanchor', annotationId });
      toast.show(res?.ok ? 'Highlight re-anchored' : res?.reason ?? 'Open the conversation tab first', res?.ok ? 'info' : 'error');
    },
  };

  const counts = bundle ? {
    highlights: bundle.annotations.length,
    notes: bundle.notes.length,
    bookmarks: bundle.bookmarks.length,
  } : { highlights: 0, notes: 0, bookmarks: 0 };

  const title = bundle?.conversation?.title || ctx?.identity?.title || 'Untitled conversation';
  const project = bundle?.conversation?.projectName || ctx?.identity?.projectName || (ctx?.identity?.projectId ? 'Project' : null);

  return (
    <div className="h-screen flex flex-col bg-bg">
      <header className="flex items-center justify-between px-4 h-12 border-b border-line bg-surface">
        <Logo size={18} />
        <div className="flex items-center gap-0.5">
          <IconButton icon="grid" label="Open dashboard" onClick={() => chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/index.html') })} />
          <IconButton icon="settings" label="Settings" onClick={() => chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/index.html#/settings') })} />
        </div>
      </header>

      {ctx === undefined ? (
        <div className="flex-1 grid place-items-center"><Spinner /></div>
      ) : !ctx?.supported ? (
        <EmptyState icon="message" title="Open a ChatGPT conversation">
          GLYPH works inside ChatGPT conversations. Your highlights, notes and bookmarks for the open conversation will appear here.
        </EmptyState>
      ) : !conversationId ? (
        <EmptyState icon="message" title="No conversation yet">Start or open a conversation in {ctx.platformName}. GLYPH activates once it has a conversation link.</EmptyState>
      ) : (
        <>
          <div className="px-4 pt-3.5 pb-3 border-b border-line bg-surface flex flex-col gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 mb-0.5">
                <Badge>{platformName((ctx.platform ?? 'chatgpt') as 'chatgpt')}</Badge>
                {project && <Badge tone="accent">{project}</Badge>}
              </div>
              <div className="text-[14px] font-semibold leading-snug truncate" title={title} data-testid="panel-title">{title}</div>
            </div>
            <SearchInput value={query} onChange={setQuery} placeholder="Search this conversation" />
            <Tabs value={tab} onChange={setTab} items={[
              { value: 'highlights', label: 'Highlights', count: counts.highlights },
              { value: 'notes', label: 'Notes', count: counts.notes },
              { value: 'bookmarks', label: 'Bookmarks', count: counts.bookmarks },
            ]} />
          </div>
          <main className="flex-1 overflow-auto px-3 py-3">
            {bundle ? (
              <ConversationItems bundle={bundle} tab={tab} query={query} actions={actions} identityForNew={ctx.identity} />
            ) : <div className="grid place-items-center py-10"><Spinner /></div>}
          </main>
          <footer className="px-4 h-9 border-t border-line bg-surface flex items-center gap-3 text-[11.5px] text-faint" data-testid="restore-status">
            <span>{ctx.restore.anchored} restored</span>
            {ctx.restore.orphaned > 0 && <span className="text-danger">{ctx.restore.orphaned} orphaned</span>}
            {ctx.restore.pending > 0 && <span>{ctx.restore.pending} not on screen</span>}
            <span className="ml-auto">Stored locally</span>
          </footer>
        </>
      )}
      <Toast message={toast.message} />
    </div>
  );
}
