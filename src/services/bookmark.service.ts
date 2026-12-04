import { createRecord, reviseRecord, tombstone } from '@/core/sync/records';
import { EXCERPT_MAX_CHARS } from '@/shared/constants';
import type { ConversationIdentity } from '@/shared/types/identity';
import type { Bookmark, MessageRole } from '@/shared/types/models';
import { uuid } from '@/shared/utils/id';
import { truncate } from '@/shared/utils/text';
import type { ServiceContext } from './context';
import { GlyphError } from './context';
import { ensureConversation } from './conversation.service';

function tables(ctx: ServiceContext) {
  return [ctx.db.conversations, ctx.db.bookmarks, ctx.db.changeLogs];
}

/**
 * Toggle the bookmark on a message. At most one live bookmark per message:
 * re-bookmarking revives the previous tombstone instead of duplicating it.
 * Returns the live bookmark, or null when it was removed.
 */
export async function toggleBookmark(
  ctx: ServiceContext,
  input: { identity: ConversationIdentity; messageId: string; messageRole: MessageRole; excerpt: string },
): Promise<Bookmark | null> {
  return ctx.db.transaction('rw', tables(ctx), async () => {
    const conversation = await ensureConversation(ctx, input.identity);
    const all = await ctx.db.bookmarks.where('[conversationId+messageId]').equals([conversation.id, input.messageId]).toArray();
    const live = all.find((b) => !b.deleted);
    const now = ctx.now();
    if (live) {
      await ctx.repos.bookmarks.write(tombstone('bookmark', live, ctx.deviceId, now), 'delete', ctx.deviceId);
      return null;
    }
    const excerpt = truncate(input.excerpt, EXCERPT_MAX_CHARS);
    const dead = all.sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (dead) {
      const { record } = reviseRecord('bookmark', dead, { deleted: 0, excerpt, messageRole: input.messageRole }, ctx.deviceId, now);
      const revived = { ...record, deletedAt: null };
      await ctx.repos.bookmarks.write(revived, 'update', ctx.deviceId);
      return revived;
    }
    const bookmark = createRecord<Bookmark>('bookmark', uuid(), {
      conversationId: conversation.id, messageId: input.messageId, messageRole: input.messageRole, label: '', excerpt,
    }, ctx.deviceId, now);
    await ctx.repos.bookmarks.write(bookmark, 'create', ctx.deviceId);
    return bookmark;
  });
}

export async function setBookmarkLabel(ctx: ServiceContext, id: string, label: string): Promise<Bookmark> {
  return ctx.db.transaction('rw', tables(ctx), async () => {
    const b = await ctx.repos.bookmarks.get(id);
    if (!b || b.deleted) throw new GlyphError('not-found', 'Bookmark not found');
    const { record, changed } = reviseRecord('bookmark', b, { label: label.trim() }, ctx.deviceId, ctx.now());
    if (changed) await ctx.repos.bookmarks.write(record, 'update', ctx.deviceId);
    return record;
  });
}

export async function deleteBookmark(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction('rw', tables(ctx), async () => {
    const b = await ctx.repos.bookmarks.get(id);
    if (!b || b.deleted) throw new GlyphError('not-found', 'Bookmark not found');
    await ctx.repos.bookmarks.write(tombstone('bookmark', b, ctx.deviceId, ctx.now()), 'delete', ctx.deviceId);
  });
}
