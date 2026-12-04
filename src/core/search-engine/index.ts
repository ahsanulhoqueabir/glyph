import type { Annotation, Bookmark, Conversation, HighlightColor, Note, PlatformId } from '@/shared/types/models';

export type SearchResultType = 'highlight' | 'note' | 'bookmark' | 'conversation';

export interface SearchQuery {
  text: string;
  platform?: PlatformId;
  types?: SearchResultType[];
  colors?: HighlightColor[];
  conversationId?: string;
  limit?: number;
}

export interface SearchResult {
  type: SearchResultType;
  id: string;
  conversationId: string;
  conversationTitle: string;
  platform: PlatformId;
  projectName: string | null;
  /** Primary text (highlight text, note body, bookmark excerpt, title). */
  text: string;
  /** Secondary text (e.g. the note attached to a highlight). */
  detail: string;
  color: HighlightColor | null;
  messageId: string | null;
  updatedAt: number;
  score: number;
}

export interface SearchCorpus {
  conversations: Conversation[];
  annotations: Annotation[];
  notes: Note[];
  bookmarks: Bookmark[];
}

export function tokenize(q: string): string[] {
  return q.toLowerCase().normalize('NFKC').split(/\s+/).map((t) => t.trim()).filter(Boolean);
}

/** Score a document: every token must match; title/text hits weigh more than detail hits. */
function score(tokens: string[], primary: string, secondary: string): number {
  if (tokens.length === 0) return 1;
  const p = primary.toLowerCase();
  const s = secondary.toLowerCase();
  let total = 0;
  for (const t of tokens) {
    const ip = p.indexOf(t);
    const is = s.indexOf(t);
    if (ip < 0 && is < 0) return 0;
    if (ip >= 0) {
      total += 3;
      const before = ip === 0 ? ' ' : p[ip - 1]!;
      if (/[\s\p{P}]/u.test(before)) total += 1; // word-start bonus
    } else total += 1;
  }
  return total;
}

/**
 * In-memory search across all annotation types. GLYPH data is personal and
 * small (thousands of records), so a linear scan over indexed live records
 * is fast and keeps the engine dependency-free and platform-independent.
 */
export function search(corpus: SearchCorpus, query: SearchQuery): SearchResult[] {
  const tokens = tokenize(query.text);
  const convs = new Map(corpus.conversations.map((c) => [c.id, c]));
  const types = new Set<SearchResultType>(query.types?.length ? query.types : ['highlight', 'note', 'bookmark', 'conversation']);
  const colors = query.colors?.length ? new Set(query.colors) : null;
  const highlightNotes = new Map<string, string>();
  for (const n of corpus.notes) if (!n.deleted && n.kind === 'highlight' && n.annotationId) highlightNotes.set(n.annotationId, n.body);

  const results: SearchResult[] = [];
  const accept = (conversationId: string) => {
    if (query.conversationId && conversationId !== query.conversationId) return null;
    const c = convs.get(conversationId);
    if (query.platform && c?.platform !== query.platform) return null;
    return c ?? null;
  };
  const push = (r: Omit<SearchResult, 'conversationTitle' | 'platform' | 'projectName' | 'score'>, c: Conversation | null, sc: number, fallbackPlatform: PlatformId = 'generic') => {
    results.push({
      ...r,
      conversationTitle: c?.title || 'Untitled conversation',
      platform: c?.platform ?? fallbackPlatform,
      projectName: c?.projectName ?? null,
      score: sc,
    });
  };

  if (types.has('highlight')) {
    for (const a of corpus.annotations) {
      if (a.deleted || (colors && !colors.has(a.color))) continue;
      const c = accept(a.conversationId);
      if (c === null && (query.conversationId || query.platform)) continue;
      const detail = highlightNotes.get(a.id) ?? '';
      const sc = score(tokens, a.anchor.exact, detail + ' ' + (c?.title ?? ''));
      if (sc > 0) push({ type: 'highlight', id: a.id, conversationId: a.conversationId, text: a.anchor.exact, detail, color: a.color, messageId: a.messageId, updatedAt: a.updatedAt }, c, sc);
    }
  }
  if (!colors) {
    if (types.has('note')) {
      for (const n of corpus.notes) {
        if (n.deleted || n.kind === 'highlight') continue; // highlight notes surface with their highlight
        const c = accept(n.conversationId);
        if (c === null && (query.conversationId || query.platform)) continue;
        const sc = score(tokens, n.body, c?.title ?? '');
        if (sc > 0) push({ type: 'note', id: n.id, conversationId: n.conversationId, text: n.body, detail: n.kind, color: null, messageId: n.messageId, updatedAt: n.updatedAt }, c, sc);
      }
    }
    if (types.has('bookmark')) {
      for (const b of corpus.bookmarks) {
        if (b.deleted) continue;
        const c = accept(b.conversationId);
        if (c === null && (query.conversationId || query.platform)) continue;
        const sc = score(tokens, b.label + ' ' + b.excerpt, c?.title ?? '');
        if (sc > 0) push({ type: 'bookmark', id: b.id, conversationId: b.conversationId, text: b.excerpt, detail: b.label, color: null, messageId: b.messageId, updatedAt: b.updatedAt }, c, sc);
      }
    }
    if (types.has('conversation') && tokens.length > 0) {
      for (const c of corpus.conversations) {
        if (c.deleted || accept(c.id) === null) continue;
        const sc = score(tokens, c.title, c.projectName ?? '');
        if (sc > 0) push({ type: 'conversation', id: c.id, conversationId: c.id, text: c.title || 'Untitled conversation', detail: c.projectName ?? '', color: null, messageId: null, updatedAt: c.updatedAt }, c, sc + 1);
      }
    }
  }
  results.sort((x, y) => y.score - x.score || y.updatedAt - x.updatedAt);
  return results.slice(0, query.limit ?? 200);
}
