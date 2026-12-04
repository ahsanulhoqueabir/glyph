import { search, type SearchQuery, type SearchResult } from '@/core/search-engine';
import type { Annotation, Bookmark, Conversation, Note, PlatformId } from '@/shared/types/models';
import type { ServiceContext } from './context';

export interface ConversationBundle {
  conversation: Conversation | null;
  annotations: Annotation[];
  notes: Note[];
  bookmarks: Bookmark[];
}

/** Everything the content script / side panel needs for one conversation (indexed query). */
export async function getConversationBundle(ctx: ServiceContext, conversationId: string): Promise<ConversationBundle> {
  const [conversation, annotations, notes, bookmarks] = await Promise.all([
    ctx.repos.conversations.get(conversationId),
    ctx.repos.annotations.listByConversation(conversationId),
    ctx.repos.notes.listByConversation(conversationId),
    ctx.repos.bookmarks.listByConversation(conversationId),
  ]);
  return {
    conversation: conversation && !conversation.deleted ? conversation : null,
    annotations: annotations.sort((a, b) => a.createdAt - b.createdAt),
    notes: notes.sort((a, b) => a.createdAt - b.createdAt),
    bookmarks: bookmarks.sort((a, b) => a.createdAt - b.createdAt),
  };
}

export interface ConversationSummary {
  id: string;
  platform: PlatformId;
  title: string;
  url: string;
  projectId: string | null;
  projectName: string | null;
  updatedAt: number;
  lastAccessedAt: number;
  highlights: number;
  notes: number;
  bookmarks: number;
  orphaned: number;
}

export async function listConversations(ctx: ServiceContext): Promise<ConversationSummary[]> {
  const [convs, annotations, notes, bookmarks] = await Promise.all([
    ctx.repos.conversations.listLive(),
    ctx.repos.annotations.listLive(),
    ctx.repos.notes.listLive(),
    ctx.repos.bookmarks.listLive(),
  ]);
  const map = new Map<string, ConversationSummary>();
  for (const c of convs) {
    map.set(c.id, {
      id: c.id, platform: c.platform, title: c.title, url: c.url, projectId: c.projectId, projectName: c.projectName,
      updatedAt: c.updatedAt, lastAccessedAt: c.lastAccessedAt, highlights: 0, notes: 0, bookmarks: 0, orphaned: 0,
    });
  }
  const latest = (id: string, t: number) => { const s = map.get(id); if (s && t > s.updatedAt) s.updatedAt = t; return s; };
  for (const a of annotations) { const s = latest(a.conversationId, a.updatedAt); if (s) { s.highlights++; if (a.restoreStatus === 'orphaned') s.orphaned++; } }
  for (const n of notes) { const s = latest(n.conversationId, n.updatedAt); if (s) s.notes++; }
  for (const b of bookmarks) { const s = latest(b.conversationId, b.updatedAt); if (s) s.bookmarks++; }
  return [...map.values()].sort((a, b) => Math.max(b.updatedAt, b.lastAccessedAt) - Math.max(a.updatedAt, a.lastAccessedAt));
}

export async function runSearch(ctx: ServiceContext, query: SearchQuery): Promise<SearchResult[]> {
  const [conversations, annotations, notes, bookmarks] = await Promise.all([
    ctx.repos.conversations.listAll(),
    query.conversationId ? ctx.repos.annotations.listByConversation(query.conversationId) : ctx.repos.annotations.listLive(),
    query.conversationId ? ctx.repos.notes.listByConversation(query.conversationId) : ctx.repos.notes.listLive(),
    query.conversationId ? ctx.repos.bookmarks.listByConversation(query.conversationId) : ctx.repos.bookmarks.listLive(),
  ]);
  return search({ conversations, annotations, notes, bookmarks }, query);
}

export interface GlyphStats {
  conversations: number;
  highlights: number;
  notes: number;
  bookmarks: number;
  orphaned: number;
  openConflicts: number;
}

export async function getStats(ctx: ServiceContext): Promise<GlyphStats> {
  const [conversations, annotations, notes, bookmarks, openConflicts] = await Promise.all([
    ctx.db.conversations.where('deleted').equals(0).count(),
    ctx.repos.annotations.listLive(),
    ctx.db.notes.where('deleted').equals(0).count(),
    ctx.db.bookmarks.where('deleted').equals(0).count(),
    ctx.db.conflicts.where('status').equals('open').count(),
  ]);
  return {
    conversations,
    highlights: annotations.length,
    notes,
    bookmarks,
    orphaned: annotations.filter((a) => a.restoreStatus === 'orphaned').length,
    openConflicts,
  };
}
