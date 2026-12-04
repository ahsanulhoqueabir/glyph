import { useMemo, useState } from 'react';
import type { SearchResultType } from '@/core/search-engine';
import type { ConversationSummary } from '@/services/query.service';
import { useLiveQuery } from '@/shared/hooks';
import { api } from '@/shared/messaging/client';
import { ConversationItems, type PanelTab } from '@/shared/ui/AnnotationViews';
import { Badge, Button, ColorDot, cx, EmptyState, Icon, SearchInput, Spinner, Tabs, platformName } from '@/shared/ui/components';
import { COLOR_LABELS } from '@/shared/constants';
import type { HighlightColor, PlatformId } from '@/shared/types/models';
import { HIGHLIGHT_COLORS } from '@/shared/types/models';
import { formatRelativeTime } from '@/shared/utils/text';
import { navigate, PageHeader } from '../App';
import { downloadBytes } from '../download';
import { backupFileName } from '@/services/import-export/export';

type Notify = (t: string, tone?: 'info' | 'error') => void;

const TYPE_LABEL: Record<SearchResultType, string> = { highlight: 'Highlight', note: 'Note', bookmark: 'Bookmark', conversation: 'Conversation' };

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={cx('h-7 px-2.5 rounded-lg border text-[12px] inline-flex items-center gap-1.5 transition-colors',
        active ? 'border-line-strong bg-surface text-fg shadow-soft' : 'border-line text-muted hover:text-fg')}>{children}</button>
  );
}

export function LibraryPage({ conversationId, notify }: { conversationId?: string; notify: Notify }) {
  if (conversationId) return <ConversationDetail id={conversationId} notify={notify} />;
  return <Overview />;
}

function Overview() {
  const [query, setQuery] = useState('');
  const [types, setTypes] = useState<SearchResultType[]>([]);
  const [colors, setColors] = useState<HighlightColor[]>([]);
  const [platform, setPlatform] = useState<PlatformId | ''>('');
  const searching = query.trim().length > 0 || types.length > 0 || colors.length > 0 || platform !== '';
  const conversations = useLiveQuery(() => api('conversation.list'));
  const results = useLiveQuery(
    async () => (searching ? api('search.query', { text: query, types: types.length ? types : undefined, colors: colors.length ? colors : undefined, platform: platform || undefined, limit: 300 }) : []),
    [query, types.join(), colors.join(), platform, searching],
  );
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const groups = useMemo(() => {
    const byPlatform = new Map<PlatformId, Map<string, ConversationSummary[]>>();
    for (const c of conversations.data ?? []) {
      const p = byPlatform.get(c.platform) ?? byPlatform.set(c.platform, new Map()).get(c.platform)!;
      const key = c.projectId ? `project:${c.projectId}` : '';
      (p.get(key) ?? p.set(key, []).get(key)!).push(c);
    }
    return byPlatform;
  }, [conversations.data]);

  return (
    <div className="max-w-[980px]">
      <PageHeader title="Library" subtitle="Everything you've captured, across conversations." />
      <div className="px-10 flex flex-col gap-3">
        <SearchInput value={query} onChange={setQuery} placeholder="Search highlights, notes, bookmarks and titles" autoFocus />
        <div className="flex flex-wrap items-center gap-1.5">
          {(['highlight', 'note', 'bookmark', 'conversation'] as SearchResultType[]).map((t) => (
            <FilterChip key={t} active={types.includes(t)} onClick={() => setTypes(toggle(types, t))}>{TYPE_LABEL[t]}s</FilterChip>
          ))}
          <span className="w-px h-5 bg-line mx-1" />
          {HIGHLIGHT_COLORS.map((c) => (
            <FilterChip key={c} active={colors.includes(c)} onClick={() => setColors(toggle(colors, c))}><ColorDot color={c} size={9} />{COLOR_LABELS[c]}</FilterChip>
          ))}
          <span className="w-px h-5 bg-line mx-1" />
          <FilterChip active={platform === 'chatgpt'} onClick={() => setPlatform(platform === 'chatgpt' ? '' : 'chatgpt')}>ChatGPT</FilterChip>
          {searching && <Button size="sm" variant="ghost" onClick={() => { setQuery(''); setTypes([]); setColors([]); setPlatform(''); }}>Clear</Button>}
        </div>
      </div>

      <div className="px-10 py-6">
        {searching ? (
          results.loading && !results.data ? <Spinner /> : !results.data?.length ? (
            <EmptyState icon="search" title="Nothing found">Try fewer words or remove a filter.</EmptyState>
          ) : (
            <div className="flex flex-col gap-2" data-testid="search-results">
              <div className="eyebrow mb-1">{results.data.length} result{results.data.length === 1 ? '' : 's'}</div>
              {results.data.map((r) => (
                <button key={`${r.type}:${r.id}`} type="button" onClick={() => navigate(`#/conversation/${encodeURIComponent(r.conversationId)}`)}
                  className="text-left rounded-xl border border-line bg-surface px-4 py-3 hover:border-line-strong transition-colors">
                  <div className="flex items-center gap-2 text-[11.5px] text-faint mb-1">
                    {r.color ? <ColorDot color={r.color} size={8} /> : <Icon name={r.type === 'bookmark' ? 'bookmark' : r.type === 'note' ? 'note' : 'layers'} size={12} />}
                    <span>{TYPE_LABEL[r.type]}</span><span>·</span><span className="truncate">{r.conversationTitle}</span>
                    {r.projectName && <Badge tone="accent">{r.projectName}</Badge>}
                    <span className="ml-auto">{formatRelativeTime(r.updatedAt)}</span>
                  </div>
                  <div className="text-[13px] clamp-2">{r.text}</div>
                  {r.type === 'highlight' && r.detail && <div className="text-[12.5px] text-muted mt-1 clamp-2">{r.detail}</div>}
                </button>
              ))}
            </div>
          )
        ) : conversations.loading && !conversations.data ? <Spinner /> : !conversations.data?.length ? (
          <EmptyState icon="highlighter" title="Your library is empty">Open a ChatGPT conversation, select any text and choose a color. Everything you capture appears here.</EmptyState>
        ) : (
          <div className="flex flex-col gap-8">
            {[...groups.entries()].map(([p, projects]) => (
              <section key={p}>
                <div className="eyebrow mb-3">{platformName(p)}</div>
                <div className="flex flex-col gap-5">
                  {[...projects.entries()].sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b))).map(([key, list]) => (
                    <div key={key}>
                      {key && <div className="text-[12.5px] font-medium text-muted mb-2 flex items-center gap-1.5"><Icon name="layers" size={13} />{list[0]?.projectName || 'Project'}</div>}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {list.map((c) => (
                          <button key={c.id} type="button" onClick={() => navigate(`#/conversation/${encodeURIComponent(c.id)}`)} data-testid="conversation-card"
                            className="text-left rounded-xl border border-line bg-surface px-4 py-3.5 hover:border-line-strong transition-colors">
                            <div className="text-[13.5px] font-medium truncate">{c.title || 'Untitled conversation'}</div>
                            <div className="mt-2 flex items-center gap-3 text-[12px] text-muted tabular-nums">
                              <span className="inline-flex items-center gap-1"><Icon name="highlighter" size={12} />{c.highlights}</span>
                              <span className="inline-flex items-center gap-1"><Icon name="note" size={12} />{c.notes}</span>
                              <span className="inline-flex items-center gap-1"><Icon name="bookmark" size={12} />{c.bookmarks}</span>
                              {c.orphaned > 0 && <Badge tone="warn">{c.orphaned} orphaned</Badge>}
                              <span className="ml-auto text-faint">{formatRelativeTime(Math.max(c.updatedAt, c.lastAccessedAt))}</span>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ConversationDetail({ id, notify }: { id: string; notify: Notify }) {
  const bundle = useLiveQuery(() => api('conversation.bundle', { conversationId: id }), [id]);
  const [tab, setTab] = useState<PanelTab>('highlights');
  const [query, setQuery] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const b = bundle.data;
  const c = b?.conversation;

  const exportThis = async () => {
    try {
      const backup = await api('export.build', { conversationIds: [id] });
      downloadBytes(JSON.stringify(backup, null, 2), backupFileName(backup, 'json'), 'application/json');
      notify('Exported this conversation');
    } catch (e) { notify(e instanceof Error ? e.message : 'Export failed', 'error'); }
  };

  return (
    <div className="max-w-[860px]">
      <div className="px-10 pt-8">
        <button type="button" className="text-[12.5px] text-muted hover:text-fg inline-flex items-center gap-1" onClick={() => navigate('#/')}>
          <Icon name="chevronRight" size={13} className="rotate-180" />Library
        </button>
      </div>
      {!b ? <div className="px-10 py-10"><Spinner /></div> : (
        <>
          <PageHeader title={c?.title || 'Untitled conversation'}
            subtitle={[c ? platformName(c.platform) : null, c?.projectName, c?.url ? undefined : 'Link unknown'].filter(Boolean).join(' · ')}
            actions={<>
              {c?.url && /^https?:\/\//i.test(c.url) && <Button icon="external" onClick={() => chrome.tabs.create({ url: c.url })}>Open</Button>}
              <Button icon="download" onClick={exportThis}>Export</Button>
              {confirmDelete
                ? <Button variant="danger" icon="trash" onClick={async () => { try { await api('conversation.deleteAll', { conversationId: id }); notify('GLYPH data for this conversation deleted'); navigate('#/'); } catch (e) { notify(String(e), 'error'); } }}>Confirm delete</Button>
                : <Button variant="ghost" icon="trash" onClick={() => setConfirmDelete(true)}>Delete</Button>}
            </>} />
          <div className="px-10 flex flex-col gap-3">
            <div className="flex gap-3 items-center">
              <div className="w-[360px]"><Tabs value={tab} onChange={setTab} items={[
                { value: 'highlights', label: 'Highlights', count: b.annotations.length },
                { value: 'notes', label: 'Notes', count: b.notes.length },
                { value: 'bookmarks', label: 'Bookmarks', count: b.bookmarks.length },
              ]} /></div>
              <SearchInput value={query} onChange={setQuery} placeholder="Filter" className="flex-1" />
            </div>
          </div>
          <div className="px-10 py-5">
            <ConversationItems bundle={b} tab={tab} query={query} actions={{ notify }} />
          </div>
        </>
      )}
    </div>
  );
}
