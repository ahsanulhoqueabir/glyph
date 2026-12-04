import { createRecord, reviseRecord, tombstone } from '@/core/sync/records';
import type { ConversationIdentity } from '@/shared/types/identity';
import type { Annotation, HighlightColor, MessageRole, Note, RestoreStatus, TextAnchor } from '@/shared/types/models';
import { uuid } from '@/shared/utils/id';
import type { ServiceContext } from './context';
import { GlyphError } from './context';
import { ensureConversation } from './conversation.service';

export interface CreateAnnotationInput {
  identity: ConversationIdentity;
  messageId: string;
  messageRole: MessageRole;
  color: HighlightColor;
  anchor: TextAnchor;
  note?: string;
}

function rwTables(ctx: ServiceContext) {
  const { db } = ctx;
  return [db.conversations, db.annotations, db.notes, db.changeLogs];
}

/**
 * Create a highlight. Duplicate prevention: an identical live highlight
 * (same message, same offsets, same text) is returned instead of duplicated.
 */
export async function createAnnotation(ctx: ServiceContext, input: CreateAnnotationInput): Promise<{ annotation: Annotation; note: Note | null }> {
  return ctx.db.transaction('rw', rwTables(ctx), async () => {
    const conversation = await ensureConversation(ctx, input.identity);
    const siblings = await ctx.repos.annotations.listByConversation(conversation.id);
    const dup = siblings.find((a) =>
      a.messageId === input.messageId && a.anchor.start === input.anchor.start &&
      a.anchor.end === input.anchor.end && a.anchor.exact === input.anchor.exact);
    const now = ctx.now();
    let annotation: Annotation;
    if (dup) {
      const { record, changed } = reviseRecord('annotation', dup, { color: input.color }, ctx.deviceId, now);
      annotation = record;
      if (changed) await ctx.repos.annotations.write(record, 'update', ctx.deviceId);
    } else {
      annotation = createRecord<Annotation>('annotation', uuid(), {
        conversationId: conversation.id,
        messageId: input.messageId,
        messageRole: input.messageRole,
        color: input.color,
        anchor: input.anchor,
        restoreStatus: 'anchored',
        restoreCheckedAt: now,
      }, ctx.deviceId, now);
      await ctx.repos.annotations.write(annotation, 'create', ctx.deviceId);
    }
    let note: Note | null = null;
    if (input.note && input.note.trim()) note = await setHighlightNoteTx(ctx, annotation, input.note);
    return { annotation, note };
  });
}

async function requireLive(ctx: ServiceContext, id: string): Promise<Annotation> {
  const a = await ctx.repos.annotations.get(id);
  if (!a || a.deleted) throw new GlyphError('not-found', 'Highlight not found');
  return a;
}

export async function setAnnotationColor(ctx: ServiceContext, id: string, color: HighlightColor): Promise<Annotation> {
  return ctx.db.transaction('rw', rwTables(ctx), async () => {
    const a = await requireLive(ctx, id);
    const { record, changed } = reviseRecord('annotation', a, { color }, ctx.deviceId, ctx.now());
    if (changed) await ctx.repos.annotations.write(record, 'update', ctx.deviceId);
    return record;
  });
}

/** Manual recovery: attach an (orphaned) highlight to a newly selected range. */
export async function reanchorAnnotation(ctx: ServiceContext, id: string, messageId: string, anchor: TextAnchor): Promise<Annotation> {
  if (!anchor.exact.trim() || anchor.end <= anchor.start) throw new GlyphError('invalid', 'Select some text first');
  return ctx.db.transaction('rw', rwTables(ctx), async () => {
    const a = await requireLive(ctx, id);
    const { record } = reviseRecord('annotation', a, { messageId, anchor }, ctx.deviceId, ctx.now());
    const next = { ...record, restoreStatus: 'anchored' as const, restoreCheckedAt: ctx.now() };
    await ctx.repos.annotations.write(next, 'reanchor', ctx.deviceId);
    return next;
  });
}

/** Delete a highlight and (cascading) its highlight notes, as tombstones. */
export async function deleteAnnotation(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction('rw', rwTables(ctx), async () => {
    const a = await requireLive(ctx, id);
    const now = ctx.now();
    await ctx.repos.annotations.write(tombstone('annotation', a, ctx.deviceId, now), 'delete', ctx.deviceId);
    const notes = await ctx.db.notes.where('annotationId').equals(id).toArray();
    for (const n of notes) {
      if (!n.deleted) await ctx.repos.notes.write(tombstone('note', n, ctx.deviceId, now), 'delete', ctx.deviceId);
    }
  });
}

/** Persist restoration outcomes. Local-only: never bumps version or creates conflicts. */
export async function reportRestore(ctx: ServiceContext, updates: { id: string; status: RestoreStatus }[]): Promise<number> {
  return ctx.db.transaction('rw', ctx.db.annotations, async () => {
    let n = 0;
    const now = ctx.now();
    for (const u of updates) {
      const a = await ctx.db.annotations.get(u.id);
      if (!a || a.deleted || a.restoreStatus === u.status) continue;
      await ctx.db.annotations.put({ ...a, restoreStatus: u.status, restoreCheckedAt: now });
      n++;
    }
    return n;
  });
}

/** Upsert/clear the note attached to a highlight (inside an open transaction). */
export async function setHighlightNoteTx(ctx: ServiceContext, annotation: Annotation, body: string): Promise<Note | null> {
  const existing = (await ctx.db.notes.where('annotationId').equals(annotation.id).toArray())
    .filter((n) => !n.deleted && n.kind === 'highlight')
    .sort((a, b) => a.createdAt - b.createdAt)[0];
  const now = ctx.now();
  const trimmed = body.trim();
  if (!trimmed) {
    if (existing) await ctx.repos.notes.write(tombstone('note', existing, ctx.deviceId, now), 'delete', ctx.deviceId);
    return null;
  }
  if (existing) {
    const { record, changed } = reviseRecord('note', existing, { body: trimmed }, ctx.deviceId, now);
    if (changed) await ctx.repos.notes.write(record, 'update', ctx.deviceId);
    return record;
  }
  const note = createRecord<Note>('note', uuid(), {
    conversationId: annotation.conversationId,
    kind: 'highlight',
    annotationId: annotation.id,
    messageId: annotation.messageId,
    body: trimmed,
  }, ctx.deviceId, now);
  await ctx.repos.notes.write(note, 'create', ctx.deviceId);
  return note;
}
