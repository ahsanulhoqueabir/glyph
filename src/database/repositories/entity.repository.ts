import type { Table } from 'dexie';
import type { GlyphDB } from '../db';
import type { ChangeAction, EntityByType, EntityType } from '@/shared/types/models';

export function tableFor<K extends EntityType>(db: GlyphDB, type: K): Table<EntityByType[K], string> {
  switch (type) {
    case 'conversation': return db.conversations as unknown as Table<EntityByType[K], string>;
    case 'annotation': return db.annotations as unknown as Table<EntityByType[K], string>;
    case 'note': return db.notes as unknown as Table<EntityByType[K], string>;
    case 'bookmark': return db.bookmarks as unknown as Table<EntityByType[K], string>;
  }
}

/**
 * Thin, typed repository over one syncable table. All writes append to the
 * change log inside the caller's transaction (callers wrap in db.transaction).
 */
export class EntityRepository<K extends EntityType> {
  constructor(private readonly db: GlyphDB, readonly type: K) {}

  get table(): Table<EntityByType[K], string> {
    return tableFor(this.db, this.type);
  }

  get(id: string): Promise<EntityByType[K] | undefined> {
    return this.table.get(id);
  }

  /** Live (non-tombstoned) records of a conversation. */
  async listByConversation(conversationId: string, includeDeleted = false): Promise<EntityByType[K][]> {
    if (this.type === 'conversation') throw new Error('listByConversation is not valid for conversations');
    if (includeDeleted) return this.table.where('conversationId').equals(conversationId).toArray();
    return this.table.where('[conversationId+deleted]').equals([conversationId, 0]).toArray();
  }

  async listLive(): Promise<EntityByType[K][]> {
    return this.table.where('deleted').equals(0).toArray();
  }

  async listAll(): Promise<EntityByType[K][]> {
    return this.table.toArray();
  }

  async write(record: EntityByType[K], action: ChangeAction, deviceId: string, detail?: string): Promise<void> {
    await this.table.put(record);
    await this.db.changeLogs.add({
      entityType: this.type,
      entityId: record.id,
      action,
      at: Date.now(),
      deviceId,
      rev: record.rev,
      ...(detail ? { detail } : {}),
    });
  }

  /** Persist without a change-log entry (local-only field updates). */
  async writeLocalOnly(record: EntityByType[K]): Promise<void> {
    await this.table.put(record);
  }
}

export function repositories(db: GlyphDB) {
  return {
    conversations: new EntityRepository(db, 'conversation'),
    annotations: new EntityRepository(db, 'annotation'),
    notes: new EntityRepository(db, 'note'),
    bookmarks: new EntityRepository(db, 'bookmark'),
  };
}
export type Repositories = ReturnType<typeof repositories>;
