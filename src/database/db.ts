import Dexie, { type Table } from 'dexie';
import { DB_NAME } from '@/shared/constants';
import type {
  Annotation, Bookmark, ChangeLogEntry, ConflictRecord, Conversation, DeviceRecord, Note, SettingRecord,
} from '@/shared/types/models';
import { SCHEMA_V1, SCHEMA_V2 } from './schema';

export class GlyphDB extends Dexie {
  conversations!: Table<Conversation, string>;
  annotations!: Table<Annotation, string>;
  notes!: Table<Note, string>;
  bookmarks!: Table<Bookmark, string>;
  conflicts!: Table<ConflictRecord, string>;
  devices!: Table<DeviceRecord, string>;
  settings!: Table<SettingRecord, string>;
  changeLogs!: Table<ChangeLogEntry, number>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores(SCHEMA_V1);
    this.version(2)
      .stores(SCHEMA_V2)
      .upgrade(async (tx) => {
        await tx.table('annotations').toCollection().modify((a: Partial<Annotation>) => {
          if (!a.restoreStatus) a.restoreStatus = 'pending';
          if (a.restoreCheckedAt === undefined) a.restoreCheckedAt = null;
        });
        await tx.table('notes').toCollection().modify((n: Partial<Note>) => {
          if (n.annotationId === undefined) n.annotationId = null;
          if (n.messageId === undefined) n.messageId = null;
        });
      });
  }
}

let instance: GlyphDB | null = null;

/** Lazily-opened singleton for the extension origin. */
export function getDb(): GlyphDB {
  if (!instance) instance = new GlyphDB();
  return instance;
}

/** Test hook. */
export function setDb(db: GlyphDB | null): void {
  instance = db;
}
