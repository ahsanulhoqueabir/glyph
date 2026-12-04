import { BACKUP_FORMAT, BACKUP_SCHEMA_VERSION, GLYPH_VERSION } from '@/shared/constants';
import { LOCAL_ONLY_KEYS } from '@/core/sync/records';
import type { EntityType } from '@/shared/types/models';
import { canonicalJson } from '@/shared/utils/canonical';
import { sha256Hex } from '@/shared/utils/hash';
import type { ServiceContext } from '../context';
import type { BackupData, BackupFile } from './backup-format';

function stripLocal<T extends object>(type: EntityType, rec: T): T {
  const out = { ...rec } as Record<string, unknown>;
  for (const k of LOCAL_ONLY_KEYS[type]) delete out[k];
  return out as T;
}

export async function checksumOf(data: BackupData): Promise<string> {
  return sha256Hex(canonicalJson(data));
}

/**
 * Build a portable backup. Tombstones are included on purpose: they carry
 * deletions to other installations so deleted items are not resurrected.
 * Local-only fields (restore status, last access) are stripped.
 */
export async function buildBackup(ctx: ServiceContext, conversationIds?: string[]): Promise<BackupFile> {
  const { db } = ctx;
  const data = await db.transaction('r', [db.conversations, db.annotations, db.notes, db.bookmarks], async () => {
    if (conversationIds && conversationIds.length) {
      const ids = [...new Set(conversationIds)];
      const [conversations, annotations, notes, bookmarks] = await Promise.all([
        db.conversations.bulkGet(ids),
        db.annotations.where('conversationId').anyOf(ids).toArray(),
        db.notes.where('conversationId').anyOf(ids).toArray(),
        db.bookmarks.where('conversationId').anyOf(ids).toArray(),
      ]);
      return { conversations: conversations.filter((c) => !!c), annotations, notes, bookmarks };
    }
    const [conversations, annotations, notes, bookmarks] = await Promise.all([
      db.conversations.toArray(), db.annotations.toArray(), db.notes.toArray(), db.bookmarks.toArray(),
    ]);
    return { conversations, annotations, notes, bookmarks };
  });
  const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const clean: BackupData = {
    conversations: data.conversations.map((c) => stripLocal('conversation', c!)).sort(byId),
    annotations: data.annotations.map((a) => stripLocal('annotation', a)).sort(byId),
    notes: data.notes.map((n) => stripLocal('note', n)).sort(byId),
    bookmarks: data.bookmarks.map((b) => stripLocal('bookmark', b)).sort(byId),
  };
  const tombstones = [clean.conversations, clean.annotations, clean.notes, clean.bookmarks]
    .reduce((s, list) => s + list.filter((r) => r.deleted).length, 0);
  const device = await db.devices.get(ctx.deviceId);
  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    extensionVersion: GLYPH_VERSION,
    device: { id: ctx.deviceId, name: device?.name ?? '' },
    exportedAt: ctx.now(),
    scope: conversationIds && conversationIds.length ? { type: 'selected', conversationIds: [...new Set(conversationIds)] } : { type: 'all' },
    counts: {
      conversations: clean.conversations.length,
      annotations: clean.annotations.length,
      notes: clean.notes.length,
      bookmarks: clean.bookmarks.length,
      tombstones,
    },
    checksum: { algorithm: 'SHA-256', value: await checksumOf(clean) },
    data: clean,
  };
}

export function backupFileName(file: Pick<BackupFile, 'exportedAt' | 'scope'>, ext: 'json' | 'zip'): string {
  const d = new Date(file.exportedAt);
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  return `glyph-backup${file.scope.type === 'selected' ? '-selected' : ''}-${stamp}.${ext}`;
}
