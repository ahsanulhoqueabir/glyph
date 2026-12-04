import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { GlyphDB } from '@/database/db';
import { CURRENT_DB_VERSION, SCHEMA_V1 } from '@/database/schema';

describe('IndexedDB schema migrations', () => {
  it('upgrades a v1 database to the current version, preserving data and backfilling fields', async () => {
    const name = `glyph-migration-${Math.random()}`;
    const v1 = new Dexie(name);
    v1.version(1).stores(SCHEMA_V1);
    await v1.open();
    await v1.table('annotations').add({ id: 'a1', conversationId: 'chatgpt:c1', messageId: 'm', color: 'yellow', deleted: 0, updatedAt: 1 });
    await v1.table('notes').add({ id: 'n1', conversationId: 'chatgpt:c1', kind: 'conversation', body: 'kept', deleted: 0, updatedAt: 1 });
    v1.close();

    const db = new GlyphDB(name);
    await db.open();
    expect(db.verno).toBe(CURRENT_DB_VERSION);
    const a = await db.annotations.get('a1');
    expect(a?.restoreStatus).toBe('pending');
    expect(a?.restoreCheckedAt).toBeNull();
    const n = await db.notes.get('n1');
    expect(n?.body).toBe('kept');
    expect(n?.annotationId).toBeNull();
    // New v2 compound index is usable.
    expect(await db.notes.where('[conversationId+kind]').equals(['chatgpt:c1', 'conversation']).count()).toBe(1);
    db.close();
  });
});
