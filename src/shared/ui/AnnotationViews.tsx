import { useMemo, useState } from 'react';
import type { ConversationBundle } from '@/services/query.service';
import { api } from '../messaging/client';
import type { Annotation, Bookmark, Note } from '../types/models';
import { formatRelativeTime } from '../utils/text';
import { notesByAnnotation } from '@/core/annotation-engine';
import { Badge, Button, ColorDot, ColorPicker, cx, EmptyState, Icon, IconButton, InlineEditor } from './components';

export interface ItemActions {
  /** Scroll the live page to an item (side panel only). */
  locate?: (target: { annotationId?: string; messageId?: string }) => void;
  /** Start manual re-anchoring of an orphaned highlight (side panel only). */
  reanchor?: (annotationId: string) => void;
  notify: (text: string, tone?: 'info' | 'error') => void;
  /** Live restoration status from the page, overriding stored status. */
  liveStatus?: Map<string, 'anchored' | 'orphaned' | 'pending'>;
}

async function guard(notify: ItemActions['notify'], fn: () => Promise<unknown>, ok?: string) {
  try { await fn(); if (ok) notify(ok); } catch (e) { notify(e instanceof Error ? e.message : 'Something went wrong', 'error'); }
}

function StatusBadge({ status }: { status: 'anchored' | 'orphaned' | 'pending' | undefined }) {
  if (status === 'orphaned') return <Badge tone="warn"><Icon name="alert" size={11} />Orphaned</Badge>;
  if (status === 'pending') return <Badge>Not on screen</Badge>;
  return null;
}

export function HighlightItem({ a, note, actions, onOpen }: { a: Annotation; note?: Note; actions: ItemActions; onOpen?: () => void }) {
  const [editing, setEditing] = useState(false);
  const [colors, setColors] = useState(false);
  const status = actions.liveStatus?.get(a.id) ?? (a.restoreStatus === 'orphaned' ? 'orphaned' : undefined);
  return (
    <div className="group relative rounded-xl border border-line bg-surface px-3 py-2.5 hover:border-line-strong transition-colors" data-testid="highlight-item">
      <div className="flex gap-2.5">
        <span className={`w-[3px] rounded-full shrink-0 bg-hl-${a.color}`} />
        <div className="min-w-0 flex-1">
          <button type="button" className="block text-left w-full text-[13px] leading-relaxed text-fg clamp-3 cursor-pointer" onClick={() => (onOpen ? onOpen() : actions.locate?.({ annotationId: a.id }))}
            title={actions.locate ? 'Show in conversation' : undefined}>
            {a.anchor.exact}
          </button>
          {note && !editing && (
            <div className="mt-1.5 text-[12.5px] text-muted leading-relaxed whitespace-pre-wrap break-words flex gap-1.5">
              <Icon name="note" size={13} className="mt-[3px] shrink-0 text-faint" /><span>{note.body}</span>
            </div>
          )}
          {editing && (
            <div className="mt-2">
              <InlineEditor initial={note?.body ?? ''} placeholder="Add a note to this highlight…" onCancel={() => setEditing(false)}
                onSave={async (body) => { await guard(actions.notify, () => api('note.setHighlightNote', { annotationId: a.id, body }), body.trim() ? 'Note saved' : 'Note removed'); setEditing(false); }} />
            </div>
          )}
          <div className="mt-2 flex items-center gap-1.5 text-[11.5px] text-faint">
            <StatusBadge status={status} />
            <span>{a.messageRole === 'user' ? 'You' : a.messageRole === 'assistant' ? 'Assistant' : 'Message'}</span>
            <span>·</span>
            <span>{formatRelativeTime(a.updatedAt)}</span>
          </div>
          {status === 'orphaned' && actions.reanchor && (
            <div className="mt-2 rounded-lg bg-surface-2 px-2.5 py-2 text-[12px] text-muted leading-relaxed">
              The text changed and GLYPH couldn't match it safely. Select the right passage in the conversation, then re-anchor.
              <div className="mt-1.5"><Button size="sm" variant="secondary" icon="anchor" onClick={() => actions.reanchor!(a.id)}>Re-anchor to selection</Button></div>
            </div>
          )}
          {colors && <div className="mt-2"><ColorPicker value={a.color} onChange={(c) => { setColors(false); void guard(actions.notify, () => api('annotation.setColor', { id: a.id, color: c })); }} /></div>}
        </div>
      </div>
      <div className="absolute right-1.5 top-1.5 hidden group-hover:flex group-focus-within:flex items-center gap-0.5 bg-surface rounded-md">
        {actions.locate && <IconButton icon="locate" label="Show in conversation" onClick={() => actions.locate!({ annotationId: a.id })} />}
        <IconButton icon="highlighter" label="Change color" onClick={() => setColors((v) => !v)} />
        <IconButton icon="note" label={note ? 'Edit note' : 'Add note'} onClick={() => setEditing(true)} />
        <IconButton icon="copy" label="Copy text" onClick={() => void guard(actions.notify, () => navigator.clipboard.writeText(a.anchor.exact), 'Copied')} />
        <IconButton icon="trash" label="Delete highlight" className="hover:!text-danger" onClick={() => void guard(actions.notify, () => api('annotation.delete', { id: a.id }), 'Highlight removed')} />
      </div>
    </div>
  );
}

export function NoteItem({ n, context, actions }: { n: Note; context?: string; actions: ItemActions }) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="group relative rounded-xl border border-line bg-surface px-3 py-2.5 hover:border-line-strong transition-colors" data-testid="note-item">
      <div className="eyebrow mb-1 flex items-center gap-1.5">
        <Icon name={n.kind === 'conversation' ? 'layers' : n.kind === 'message' ? 'message' : 'note'} size={11} />
        {n.kind === 'conversation' ? 'Conversation note' : n.kind === 'message' ? 'Message note' : 'Highlight note'}
      </div>
      {context && <div className="text-[12px] text-faint clamp-2 mb-1 border-l-2 border-line pl-2">{context}</div>}
      {editing ? (
        <InlineEditor initial={n.body} onCancel={() => setEditing(false)}
          onSave={async (body) => { await guard(actions.notify, () => api('note.update', { id: n.id, body }), body.trim() ? 'Note saved' : 'Note removed'); setEditing(false); }} />
      ) : (
        <div className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">{n.body}</div>
      )}
      <div className="mt-1.5 text-[11.5px] text-faint">{formatRelativeTime(n.updatedAt)}</div>
      {!editing && (
        <div className="absolute right-1.5 top-1.5 hidden group-hover:flex group-focus-within:flex items-center gap-0.5 bg-surface rounded-md">
          {actions.locate && n.messageId && <IconButton icon="locate" label="Show message" onClick={() => actions.locate!({ annotationId: n.annotationId ?? undefined, messageId: n.messageId ?? undefined })} />}
          <IconButton icon="note" label="Edit note" onClick={() => setEditing(true)} />
          <IconButton icon="trash" label="Delete note" className="hover:!text-danger" onClick={() => void guard(actions.notify, () => api('note.delete', { id: n.id }), 'Note removed')} />
        </div>
      )}
    </div>
  );
}

export function BookmarkItem({ b, actions }: { b: Bookmark; actions: ItemActions }) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="group relative rounded-xl border border-line bg-surface px-3 py-2.5 hover:border-line-strong transition-colors" data-testid="bookmark-item">
      <div className="flex gap-2">
        <Icon name="bookmarkFilled" size={14} className="text-accent mt-[3px] shrink-0" />
        <div className="min-w-0 flex-1">
          {b.label && !editing && <div className="text-[13px] font-medium mb-0.5">{b.label}</div>}
          {editing ? (
            <InlineEditor initial={b.label} rows={1} placeholder="Label this bookmark" onCancel={() => setEditing(false)}
              onSave={async (label) => { await guard(actions.notify, () => api('bookmark.setLabel', { id: b.id, label }), 'Label saved'); setEditing(false); }} />
          ) : (
            <button type="button" className="block text-left text-[12.5px] text-muted clamp-3 leading-relaxed" onClick={() => actions.locate?.({ messageId: b.messageId })}>{b.excerpt || 'Message'}</button>
          )}
          <div className="mt-1.5 text-[11.5px] text-faint">{b.messageRole === 'user' ? 'You' : 'Assistant'} · {formatRelativeTime(b.updatedAt)}</div>
        </div>
      </div>
      {!editing && (
        <div className="absolute right-1.5 top-1.5 hidden group-hover:flex group-focus-within:flex items-center gap-0.5 bg-surface rounded-md">
          {actions.locate && <IconButton icon="locate" label="Show message" onClick={() => actions.locate!({ messageId: b.messageId })} />}
          <IconButton icon="note" label="Edit label" onClick={() => setEditing(true)} />
          <IconButton icon="trash" label="Remove bookmark" className="hover:!text-danger" onClick={() => void guard(actions.notify, () => api('bookmark.delete', { id: b.id }), 'Bookmark removed')} />
        </div>
      )}
    </div>
  );
}

export function AddConversationNote({ conversation, actions }: { conversation: ConversationBundle['conversation'] | { identity: import('../types/identity').ConversationIdentity }; actions: ItemActions }) {
  const [open, setOpen] = useState(false);
  const identity = conversation && 'identity' in conversation ? conversation.identity : conversation ? {
    platform: conversation.platform, externalId: conversation.externalId, title: conversation.title, url: conversation.url,
    projectId: conversation.projectId, projectName: conversation.projectName,
  } : null;
  if (!identity) return null;
  if (!open) return <Button size="sm" variant="secondary" icon="plus" onClick={() => setOpen(true)} className="w-full" data-testid="add-conversation-note">Add conversation note</Button>;
  return (
    <div className="rounded-xl border border-line bg-surface p-2.5">
      <InlineEditor initial="" placeholder="A note about this whole conversation…" saveLabel="Add note" onCancel={() => setOpen(false)}
        onSave={async (body) => { if (!body.trim()) return; await guard(actions.notify, () => api('note.addConversationNote', { identity, body }), 'Note added'); setOpen(false); }} />
    </div>
  );
}

export type PanelTab = 'highlights' | 'notes' | 'bookmarks';

/** Shared list view of one conversation's annotations (side panel + dashboard). */
export function ConversationItems({ bundle, tab, query, actions, identityForNew }: {
  bundle: ConversationBundle; tab: PanelTab; query: string; actions: ItemActions;
  identityForNew?: import('../types/identity').ConversationIdentity | null;
}) {
  const q = query.trim().toLowerCase();
  const noteMap = useMemo(() => notesByAnnotation(bundle.notes), [bundle.notes]);
  const highlights = bundle.annotations.filter((a) => !q || a.anchor.exact.toLowerCase().includes(q) || (noteMap.get(a.id)?.body.toLowerCase().includes(q) ?? false));
  const msgExcerpt = (messageId: string | null) => bundle.bookmarks.find((b) => b.messageId === messageId)?.excerpt
    ?? bundle.annotations.find((a) => a.messageId === messageId)?.anchor.exact;
  const notes = bundle.notes.filter((n) => n.kind !== 'highlight' && (!q || n.body.toLowerCase().includes(q)));
  const hlNotes = bundle.notes.filter((n) => n.kind === 'highlight' && (!q || n.body.toLowerCase().includes(q)));
  const bookmarks = bundle.bookmarks.filter((b) => !q || b.excerpt.toLowerCase().includes(q) || b.label.toLowerCase().includes(q));
  const annById = new Map(bundle.annotations.map((a) => [a.id, a]));

  if (tab === 'highlights') {
    if (!highlights.length) return <EmptyState icon="highlighter" title={q ? 'No matching highlights' : 'No highlights yet'}>{!q && 'Select text in a message and pick a color from the GLYPH toolbar.'}</EmptyState>;
    return <div className="flex flex-col gap-2">{highlights.map((a) => <HighlightItem key={a.id} a={a} note={noteMap.get(a.id)} actions={actions} />)}</div>;
  }
  if (tab === 'notes') {
    const conversationNotes = notes.filter((n) => n.kind === 'conversation');
    const messageNotes = notes.filter((n) => n.kind === 'message');
    const identity = identityForNew ?? null;
    return (
      <div className="flex flex-col gap-4">
        <section className="flex flex-col gap-2">
          <div className="eyebrow">Conversation</div>
          {conversationNotes.map((n) => <NoteItem key={n.id} n={n} actions={actions} />)}
          {(identity || bundle.conversation) && <AddConversationNote conversation={identity ? { identity } : bundle.conversation} actions={actions} />}
        </section>
        {messageNotes.length > 0 && (
          <section className="flex flex-col gap-2">
            <div className="eyebrow">Messages</div>
            {messageNotes.map((n) => <NoteItem key={n.id} n={n} context={msgExcerpt(n.messageId)} actions={actions} />)}
          </section>
        )}
        {hlNotes.length > 0 && (
          <section className="flex flex-col gap-2">
            <div className="eyebrow">Highlights</div>
            {hlNotes.map((n) => <NoteItem key={n.id} n={n} context={n.annotationId ? annById.get(n.annotationId)?.anchor.exact : undefined} actions={actions} />)}
          </section>
        )}
        {!conversationNotes.length && !messageNotes.length && !hlNotes.length && q && <EmptyState icon="note" title="No matching notes" />}
      </div>
    );
  }
  if (!bookmarks.length) return <EmptyState icon="bookmark" title={q ? 'No matching bookmarks' : 'No bookmarks yet'}>{!q && 'Hover a message and click the bookmark icon to save it here.'}</EmptyState>;
  return <div className={cx('flex flex-col gap-2')}>{bookmarks.map((b) => <BookmarkItem key={b.id} b={b} actions={actions} />)}</div>;
}
