import { createRecord, reviseRecord, tombstone } from '@/core/sync/records';
import type { ConversationIdentity } from '@/shared/types/identity';
import { conversationKey, parseConversationKey } from '@/shared/types/identity';
import type { Conversation, PlatformId } from '@/shared/types/models';
import { PLATFORM_IDS } from '@/shared/types/models';
import type { ServiceContext } from './context';
import { GlyphError } from './context';

/** Fields of identity that replicate. Empty titles never overwrite known ones. */
function identityPatch(existing: Conversation, identity: ConversationIdentity): Partial<Conversation> {
  const patch: Partial<Conversation> = {};
  if (identity.title && identity.title !== existing.title) patch.title = identity.title;
  if (identity.url && identity.url !== existing.url) patch.url = identity.url;
  if (identity.projectId && identity.projectId !== existing.projectId) patch.projectId = identity.projectId;
  if (identity.projectName && identity.projectName !== existing.projectName) patch.projectName = identity.projectName;
  return patch;
}

/**
 * Get-or-create the conversation record for an identity. Must be called
 * inside a rw transaction covering conversations + changeLogs.
 * Identity is `platform:externalId`, so the same conversation reached via a
 * project URL, the history sidebar or a direct link maps to one record.
 */
export async function ensureConversation(ctx: ServiceContext, identity: ConversationIdentity): Promise<Conversation> {
  const id = conversationKey(identity.platform, identity.externalId);
  const repo = ctx.repos.conversations;
  const existing = await repo.get(id);
  const now = ctx.now();
  if (!existing) {
    const record = createRecord<Conversation>('conversation', id, {
      platform: identity.platform,
      externalId: identity.externalId,
      title: identity.title,
      url: identity.url,
      projectId: identity.projectId,
      projectName: identity.projectName,
      lastAccessedAt: now,
    }, ctx.deviceId, now);
    await repo.write(record, 'create', ctx.deviceId);
    return record;
  }
  const patch: Partial<Conversation> = identityPatch(existing, identity);
  if (existing.deleted) Object.assign(patch, { deleted: 0 as const });
  const { record, changed } = reviseRecord('conversation', existing, patch, ctx.deviceId, now);
  const next = { ...record, lastAccessedAt: now, deletedAt: record.deleted ? record.deletedAt : null };
  if (changed) await repo.write(next, 'update', ctx.deviceId);
  else await repo.writeLocalOnly(next);
  return next;
}

/**
 * Record a visit. Only updates conversations GLYPH already knows about;
 * merely browsing does not create records (no unnecessary storage).
 */
export async function touchConversation(ctx: ServiceContext, identity: ConversationIdentity): Promise<Conversation | null> {
  const { db } = ctx;
  return db.transaction('rw', db.conversations, db.changeLogs, async () => {
    const id = conversationKey(identity.platform, identity.externalId);
    const existing = await ctx.repos.conversations.get(id);
    if (!existing || existing.deleted) return null;
    return ensureConversation(ctx, identity);
  });
}

/** Placeholder for a conversation referenced by imported records but absent from the backup. */
export function stubConversation(ctx: ServiceContext, conversationId: string): Conversation {
  const parsed = parseConversationKey(conversationId);
  if (!parsed) throw new GlyphError('invalid', `Malformed conversation id: ${conversationId}`);
  const platform = (PLATFORM_IDS as readonly string[]).includes(parsed.platform) ? (parsed.platform as PlatformId) : 'generic';
  const now = ctx.now();
  return createRecord<Conversation>('conversation', conversationId, {
    platform,
    externalId: parsed.externalId,
    title: '',
    url: '',
    projectId: null,
    projectName: null,
    lastAccessedAt: 0,
  }, ctx.deviceId, now);
}

/** Tombstone a conversation and every annotation, note and bookmark in it. */
export async function deleteConversationData(ctx: ServiceContext, conversationId: string): Promise<number> {
  const { db, repos } = ctx;
  return db.transaction('rw', [db.conversations, db.annotations, db.notes, db.bookmarks, db.changeLogs], async () => {
    let count = 0;
    const now = ctx.now();
    for (const repo of [repos.annotations, repos.notes, repos.bookmarks] as const) {
      for (const rec of await repo.listByConversation(conversationId)) {
        await (repo as typeof repos.notes).write(tombstone(repo.type, rec as never, ctx.deviceId, now) as never, 'delete', ctx.deviceId);
        count++;
      }
    }
    const conv = await repos.conversations.get(conversationId);
    if (conv && !conv.deleted) {
      await repos.conversations.write(tombstone('conversation', conv, ctx.deviceId, now), 'delete', ctx.deviceId);
    }
    return count;
  });
}
