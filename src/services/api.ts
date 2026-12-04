import { apiSchemas, type ApiMethod } from '@/shared/schemas/api';
import { getSettings, updateSettings } from '@/database/repositories/settings.repository';
import type { ConversationIdentity } from '@/shared/types/identity';
import { conversationKey } from '@/shared/types/identity';
import {
  createAnnotation, deleteAnnotation, reanchorAnnotation, reportRestore, setAnnotationColor,
} from './annotation.service';
import { deleteBookmark, setBookmarkLabel, toggleBookmark } from './bookmark.service';
import { listConflicts, resolveConflictById } from './conflict.service';
import type { ServiceContext } from './context';
import { GlyphError } from './context';
import { deleteConversationData, touchConversation } from './conversation.service';
import { buildBackup } from './import-export/export';
import { applyImport, previewImport } from './import-export/import';
import { BackupFormatError } from './migration/backup-migrations';
import { addConversationNote, deleteNote, setHighlightNote, setMessageNote, updateNote } from './note.service';
import { getConversationBundle, getStats, listConversations, runSearch } from './query.service';

/** Methods that change replicated data; callers broadcast a change event after them. */
export const MUTATING_METHODS: ReadonlySet<ApiMethod> = new Set<ApiMethod>([
  'conversation.deleteAll', 'annotation.create', 'annotation.setColor', 'annotation.reanchor', 'annotation.delete',
  'note.setHighlightNote', 'note.setMessageNote', 'note.addConversationNote', 'note.update', 'note.delete',
  'bookmark.toggle', 'bookmark.setLabel', 'bookmark.delete', 'import.apply', 'conflict.resolve', 'settings.update',
]);

type Handler = (ctx: ServiceContext, p: any) => Promise<unknown>; // eslint-disable-line @typescript-eslint/no-explicit-any

const id = (i: ConversationIdentity) => conversationKey(i.platform, i.externalId);

const handlers: Record<ApiMethod, Handler> = {
  'conversation.touch': (ctx, p) => touchConversation(ctx, p.identity),
  'conversation.bundle': (ctx, p) => getConversationBundle(ctx, p.conversationId),
  'conversation.list': (ctx) => listConversations(ctx),
  'conversation.deleteAll': (ctx, p) => deleteConversationData(ctx, p.conversationId),
  'annotation.create': (ctx, p) => createAnnotation(ctx, p),
  'annotation.setColor': (ctx, p) => setAnnotationColor(ctx, p.id, p.color),
  'annotation.reanchor': (ctx, p) => reanchorAnnotation(ctx, p.id, p.messageId, p.anchor),
  'annotation.delete': (ctx, p) => deleteAnnotation(ctx, p.id),
  'annotation.reportRestore': (ctx, p) => reportRestore(ctx, p.updates),
  'note.setHighlightNote': (ctx, p) => setHighlightNote(ctx, p.annotationId, p.body),
  'note.setMessageNote': (ctx, p) => setMessageNote(ctx, p.identity, p.messageId, p.body),
  'note.addConversationNote': (ctx, p) => addConversationNote(ctx, p.identity, p.body),
  'note.update': (ctx, p) => updateNote(ctx, p.id, p.body),
  'note.delete': (ctx, p) => deleteNote(ctx, p.id),
  'bookmark.toggle': (ctx, p) => toggleBookmark(ctx, p),
  'bookmark.setLabel': (ctx, p) => setBookmarkLabel(ctx, p.id, p.label),
  'bookmark.delete': (ctx, p) => deleteBookmark(ctx, p.id),
  'search.query': (ctx, p) => runSearch(ctx, p),
  'stats.get': (ctx) => getStats(ctx),
  'export.build': (ctx, p) => buildBackup(ctx, p.conversationIds),
  'import.preview': (ctx, p) => previewImport(ctx, p.backup),
  'import.apply': (ctx, p) => applyImport(ctx, p.backup),
  'conflict.list': (ctx, p) => listConflicts(ctx, p.status),
  'conflict.resolve': (ctx, p) => resolveConflictById(ctx, p.id, p.resolution, p.manual),
  'settings.get': (ctx) => getSettings(ctx.db),
  'settings.update': (ctx, p) => updateSettings(ctx.db, p),
  'device.info': async (ctx) => {
    const device = await ctx.db.devices.get(ctx.deviceId);
    const known = await ctx.db.devices.toArray();
    return { device, knownDevices: known };
  },
};

export interface ApiErrorShape { code: string; message: string }

export type ApiResponse = { ok: true; result: unknown } | { ok: false; error: ApiErrorShape };

/** Validate + dispatch one call. Never throws; errors become structured responses. */
export async function dispatch(ctx: ServiceContext, method: string, params: unknown): Promise<ApiResponse> {
  if (!Object.prototype.hasOwnProperty.call(handlers, method)) {
    return { ok: false, error: { code: 'unsupported', message: `Unknown method ${method}` } };
  }
  const m = method as ApiMethod;
  const parsed = apiSchemas[m].safeParse(params ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: { code: 'invalid', message: `${issue?.path.join('.') || 'params'}: ${issue?.message ?? 'invalid'}` } };
  }
  try {
    return { ok: true, result: await handlers[m](ctx, parsed.data ?? {}) };
  } catch (e) {
    if (e instanceof GlyphError) return { ok: false, error: { code: e.code, message: e.message } };
    if (e instanceof BackupFormatError) return { ok: false, error: { code: 'invalid-backup', message: e.message } };
    console.error('[GLYPH] API error', method, e);
    return { ok: false, error: { code: 'internal', message: e instanceof Error ? e.message : 'Unexpected error' } };
  }
}

/** Conversation ids touched by a call, for targeted change notifications. */
export function affectedConversations(method: ApiMethod, params: any, result: unknown): string[] | 'all' { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (method === 'import.apply' || method === 'conflict.resolve' || method === 'settings.update') return 'all';
  if (params?.identity) return [id(params.identity)];
  if (params?.conversationId) return [params.conversationId];
  const r = result as { conversationId?: string; annotation?: { conversationId: string } } | null;
  if (r?.annotation?.conversationId) return [r.annotation.conversationId];
  if (r?.conversationId) return [r.conversationId];
  return 'all';
}
