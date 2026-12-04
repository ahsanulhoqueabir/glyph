import { useEffect, useState } from 'react';
import { useLiveQuery, useTheme } from '@/shared/hooks';
import { api } from '@/shared/messaging/client';
import type { TabContext } from '@/shared/messaging/protocol';
import { activeTab, tabContext } from '@/shared/messaging/tabs';
import { Badge, Button, Icon, Logo, platformName } from '@/shared/ui/components';
import { PRODUCT_TAGLINE } from '@/shared/constants';
import type { IconName } from '@/shared/ui/icon-paths';

const dash = (hash = '') => chrome.tabs.create({ url: chrome.runtime.getURL(`dashboard/index.html${hash}`) }).then(() => window.close());

function Row({ icon, label, onClick, hint }: { icon: IconName; label: string; onClick: () => void; hint?: string }) {
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-2.5 h-9 px-2.5 rounded-lg text-[13px] text-fg hover:bg-hover">
      <Icon name={icon} size={15} className="text-muted" />
      <span className="flex-1 text-left">{label}</span>
      {hint && <span className="text-[11.5px] text-faint">{hint}</span>}
    </button>
  );
}

export function App() {
  useTheme();
  const [tab, setTab] = useState<chrome.tabs.Tab | undefined>();
  const [ctx, setCtx] = useState<TabContext | null | undefined>(undefined);
  useEffect(() => { void activeTab().then(async (t) => { setTab(t); setCtx(t?.id !== undefined ? await tabContext(t.id) : null); }); }, []);
  const stats = useLiveQuery(() => api('stats.get'));
  const bundle = useLiveQuery(async () => (ctx?.conversationId ? api('conversation.bundle', { conversationId: ctx.conversationId }) : null), [ctx?.conversationId]);

  const openPanel = async () => {
    try {
      if (tab?.windowId !== undefined) await chrome.sidePanel.open({ windowId: tab.windowId });
      window.close();
    } catch { /* side panel unavailable */ }
  };
  const b = bundle.data;
  const title = b?.conversation?.title || ctx?.identity?.title || 'Untitled conversation';

  return (
    <div className="w-[320px] bg-bg">
      <header className="flex items-center justify-between px-4 h-12 border-b border-line bg-surface">
        <Logo size={18} />
        <span className="text-[11px] text-faint">Local-first</span>
      </header>
      <section className="p-3">
        <div className="rounded-xl border border-line bg-surface p-3.5" data-testid="popup-status">
          {ctx === undefined ? <div className="h-12" /> : ctx?.supported && ctx.conversationId ? (
            <>
              <div className="flex items-center gap-1.5 mb-1"><Badge>{platformName((ctx.platform ?? 'chatgpt') as 'chatgpt')}</Badge>
                {(ctx.identity?.projectId) && <Badge tone="accent">{b?.conversation?.projectName || ctx.identity?.projectName || 'Project'}</Badge>}</div>
              <div className="text-[13.5px] font-semibold truncate" title={title}>{title}</div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                {[['Highlights', b?.annotations.length ?? 0], ['Notes', b?.notes.length ?? 0], ['Bookmarks', b?.bookmarks.length ?? 0]].map(([l, n]) => (
                  <div key={l as string} className="rounded-lg bg-surface-2 py-2">
                    <div className="text-[16px] font-semibold tabular-nums">{n}</div>
                    <div className="text-[11px] text-muted">{l}</div>
                  </div>
                ))}
              </div>
              {ctx.restore.orphaned > 0 && <div className="mt-2.5 text-[12px] text-danger flex items-center gap-1.5"><Icon name="alert" size={13} />{ctx.restore.orphaned} highlight(s) need re-anchoring</div>}
            </>
          ) : ctx?.supported ? (
            <div className="text-[12.5px] text-muted">Open or start a conversation — GLYPH activates once it has a conversation link.</div>
          ) : (
            <div className="text-[12.5px] text-muted leading-relaxed"><span className="text-fg font-medium">Not active on this page.</span><br />GLYPH currently supports ChatGPT conversations.</div>
          )}
        </div>
        <Button variant="primary" icon="panel" className="w-full mt-3" onClick={openPanel}>Open side panel</Button>
      </section>
      <nav className="px-2 pb-2 border-t border-line pt-2">
        <Row icon="grid" label="Dashboard" hint={stats.data ? `${stats.data.highlights + stats.data.notes + stats.data.bookmarks} items` : undefined} onClick={() => void dash()} />
        <Row icon="download" label="Export" onClick={() => void dash('#/backup')} />
        <Row icon="upload" label="Import" onClick={() => void dash('#/backup')} />
        {stats.data && stats.data.openConflicts > 0 && <Row icon="merge" label="Resolve conflicts" hint={String(stats.data.openConflicts)} onClick={() => void dash('#/conflicts')} />}
        <Row icon="settings" label="Settings" onClick={() => void dash('#/settings')} />
      </nav>
      <footer className="px-4 py-2.5 border-t border-line text-[11px] text-faint">{PRODUCT_TAGLINE}</footer>
    </div>
  );
}
