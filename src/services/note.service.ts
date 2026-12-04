import { createRecord, reviseRecord, tombstone } from '@/core/sync/records';
import type { ConversationIdentity } from '@/shared/types/identity';
import type { Note } from '@/shared/types/models';
import { uuid } from '@/shared/utils/id';
import { setHighlightNoteTx } from './annotation.service';
import type { ServiceContext } from './context';
import { GlyphError } from './context';
import { ensureConversation } from './conversation.service';

function tables(ctx: ServiceContext) {
  return [ctx.db.conversations, ctx.db.annotations, ctx.db.notes, ctx.db.changeLogs];
}

export async function setHighlightNote(ctx: ServiceContext, annotationId: string, body: string): Promise<Note | null> {
  return ctx.db.transaction('rw', tables(ctx), async () => {
    const a = await ctx.repos.annotations.get(annotationId);
    if (!a || a.deleted) throw new GlyphError('not-found', 'Highlight not found');
    return setHighlightNoteTx(ctx, a, body);
  });
}

/** One note per message (upsert). Empty body removes it. */
export async function setMessageNote(ctx: ServiceContext, identity: ConversationIdentity, messageId: string, body: string): Promise<Note | null> {
  return ctx.db.transaction('rw', tables(ctx), async () => {
    const conversation = await ensureConversation(ctx, identity);
    const existing = (await ctx.repos.notes.listByConversation(conversation.id))
      .filter((n) => n.kind === 'message' && n.messageId === messageId)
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
      conversationId: conversation.id, kind: 'message', annotationId: null, messageId, body: trimmed,
    }, ctx.deviceId, now);
    await ctx.repos.notes.write(note, 'create', ctx.deviceId);
    return note;
  });
}

export async function addConversationNote(ctx: ServiceContext, identity: ConversationIdentity, body: string): Promise<Note> {
  return ctx.db.transaction('rw', tables(ctx), async () => {
    const conversation = await ensureConversation(ctx, identity);
    const note = createRecord<Note>('note', uuid(), {
      conversationId: conversation.id, kind: 'conversation', annotationId: null, messageId: null, body: body.trim(),
    }, ctx.deviceId, ctx.now());
    await ctx.repos.notes.write(note, 'create', ctx.deviceId);
    return note;
  });
}

export async function updateNote(ctx: ServiceContext, id: string, body: string): Promise<Note | null> {
  return ctx.db.transaction('rw', tables(ctx), async () => {
    const n = await ctx.repos.notes.get(id);
    if (!n || n.deleted) throw new GlyphError('not-found', 'Note not found');
    if (!body.trim()) {
      await ctx.repos.notes.write(tombstone('note', n, ctx.deviceId, ctx.now()), 'delete', ctx.deviceId);
      return null;
    }
    const { record, changed } = reviseRecord('note', n, { body: body.trim() }, ctx.deviceId, ctx.now());
    if (changed) await ctx.repos.notes.write(record, 'update', ctx.deviceId);
    return record;
  });
}

export async function deleteNote(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction('rw', tables(ctx), async () => {
    const n = await ctx.repos.notes.get(id);
    if (!n || n.deleted) throw new GlyphError('not-found', 'Note not found');
    await ctx.repos.notes.write(tombstone('note', n, ctx.deviceId, ctx.now()), 'delete', ctx.deviceId);
  });
}
