import { compareRevisions, LOCAL_ONLY_KEYS, mergeHistories } from '@/core/sync/records';
import type {
  Annotation, Bookmark, ConflictKind, ConflictRecord, Conversation, EntityType, Note, SyncEntity,
} from '@/shared/types/models';
import { uuid } from '@/shared/utils/id';
import type { ServiceContext } from '../context';
import { stubConversation } from '../conversation.service';
import { BackupFormatError, migrateBackup } from '../migration/backup-migrations';
import { backupFileSchema, type BackupFile } from './backup-format';
import { checksumOf } from './export';

export type ImportClass =
  | 'new' | 'new-tombstone' | 'identical' | 'update' | 'delete' | 'local-newer' | 'duplicate' | 'conflict' | 'auto-merged';

export interface PlannedItem {
  type: EntityType;
  cls: ImportClass;
  imported: SyncEntity;
  local: SyncEntity | null;
  conflictKind?: ConflictKind;
  duplicateOf?: string;
}

export type ClassCounts = Record<ImportClass, number>;

export interface ImportPreview {
  source: { deviceId: string; deviceName: string; exportedAt: number; extensionVersion: string; schemaVersion: number; scope: BackupFile['scope'] };
  sameDevice: boolean;
  totals: BackupFile['counts'];
  byType: Record<EntityType, ClassCounts>;
  conflicts: Array<{ type: EntityType; id: string; conversationId: string; kind: ConflictKind; local: SyncEntity; imported: SyncEntity }>;
  missingConversations: string[];
  checksumValid: true;
}

export interface ImportResult {
  importId: string;
  applied: Record<EntityType, ClassCounts>;
  conflictsCreated: number;
  stubsCreated: number;
}

const ENTITY_ORDER: EntityType[] = ['conversation', 'annotation', 'note', 'bookmark'];

function emptyCounts(): ClassCounts {
  return { new: 0, 'new-tombstone': 0, identical: 0, update: 0, delete: 0, 'local-newer': 0, duplicate: 0, conflict: 0, 'auto-merged': 0 };
}

/** Parse + migrate + schema-validate + checksum-verify. Throws BackupFormatError with a readable message. */
export async function parseBackup(raw: unknown): Promise<BackupFile> {
  const { file } = migrateBackup(raw);
  const parsed = backupFileSchema.safeParse(file);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.join('.') || 'file';
    throw new BackupFormatError(`Backup failed validation at "${where}": ${issue?.message ?? 'invalid'}`);
  }
  const backup = parsed.data as unknown as BackupFile;
  // Verify integrity over the data exactly as written in the file (schema
  // parsing may add defaults for local-only fields, which must not count).
  const actual = await checksumOf(file.data as BackupFile['data']);
  if (actual !== backup.checksum.value) {
    throw new BackupFormatError('Backup integrity check failed: checksum does not match its contents. The file may be corrupted or edited.');
  }
  const ids = new Set<string>();
  for (const type of ENTITY_ORDER) {
    for (const rec of listOf(backup, type)) {
      const key = `${type}:${rec.id}`;
      if (ids.has(key)) throw new BackupFormatError(`Backup contains duplicate ${type} id ${rec.id}.`);
      ids.add(key);
    }
  }
  return backup;
}

function listOf(backup: BackupFile, type: EntityType): SyncEntity[] {
  switch (type) {
    case 'conversation': return backup.data.conversations;
    case 'annotation': return backup.data.annotations;
    case 'note': return backup.data.notes;
    case 'bookmark': return backup.data.bookmarks;
  }
}

function withLocalDefaults(type: EntityType, rec: SyncEntity, local: SyncEntity | null): SyncEntity {
  const out = { ...rec } as Record<string, unknown>;
  for (const k of LOCAL_ONLY_KEYS[type]) delete out[k];
  if (type === 'conversation') out.lastAccessedAt = (local as Conversation | null)?.lastAccessedAt ?? 0;
  if (type === 'annotation') { out.restoreStatus = 'pending'; out.restoreCheckedAt = null; }
  return out as unknown as SyncEntity;
}

/** Content-level duplicate check for records with different ids. */
function findDuplicate(type: EntityType, rec: SyncEntity, localLive: Map<string, SyncEntity[]>): SyncEntity | undefined {
  if (rec.deleted) return undefined;
  const siblings = localLive.get((rec as Annotation).conversationId) ?? [];
  switch (type) {
    case 'annotation': {
      const a = rec as Annotation;
      return siblings.find((s) => {
        const b = s as Annotation;
        return b.messageId === a.messageId && b.anchor.start === a.anchor.start && b.anchor.end === a.anchor.end && b.anchor.exact === a.anchor.exact;
      });
    }
    case 'bookmark': {
      const a = rec as Bookmark;
      return siblings.find((s) => (s as Bookmark).messageId === a.messageId);
    }
    case 'note': {
      const a = rec as Note;
      return siblings.find((s) => {
        const b = s as Note;
        return b.kind === a.kind && b.messageId === a.messageId && b.annotationId === a.annotationId && b.body === a.body;
      });
    }
    default:
      return undefined;
  }
}

/**
 * Classify every imported record against local state. Pure with respect to
 * the database (read-only). Never relies on timestamps for user content:
 * revision ancestry decides fast-forward vs. conflict.
 */
export async function planImport(ctx: ServiceContext, backup: BackupFile): Promise<{ items: PlannedItem[]; missingConversations: string[] }> {
  const { db, repos } = ctx;
  const items: PlannedItem[] = [];
  const knownConversations = new Set<string>(backup.data.conversations.map((c) => c.id));
  const referenced = new Set<string>();

  for (const type of ENTITY_ORDER) {
    const list = listOf(backup, type);
    const repo = repos[`${type}s` as const as 'conversations'] as unknown as { table: { bulkGet(ids: string[]): Promise<(SyncEntity | undefined)[]> } };
    const locals = await repo.table.bulkGet(list.map((r) => r.id));
    // Live local records grouped by conversation, for duplicate detection.
    const localLive = new Map<string, SyncEntity[]>();
    if (type !== 'conversation') {
      const convIds = [...new Set(list.map((r) => (r as Annotation).conversationId))];
      const table = type === 'annotation' ? db.annotations : type === 'note' ? db.notes : db.bookmarks;
      const rows = (await (table as typeof db.notes).where('conversationId').anyOf(convIds).toArray()) as SyncEntity[];
      for (const r of rows) {
        if (r.deleted) continue;
        const k = (r as Annotation).conversationId;
        (localLive.get(k) ?? localLive.set(k, []).get(k)!).push(r);
      }
    }
    list.forEach((imported, i) => {
      const local = locals[i] ?? null;
      if (type !== 'conversation') referenced.add((imported as Annotation).conversationId);
      if (!local) {
        const dup = findDuplicate(type, imported, localLive);
        if (dup) { items.push({ type, cls: 'duplicate', imported, local: null, duplicateOf: dup.id }); return; }
        items.push({ type, cls: imported.deleted ? 'new-tombstone' : 'new', imported, local: null });
        return;
      }
      const rel = compareRevisions(type, local, imported);
      if (rel === 'identical') return void items.push({ type, cls: 'identical', imported, local });
      if (rel === 'local-descends') return void items.push({ type, cls: 'local-newer', imported, local });
      if (rel === 'remote-descends') return void items.push({ type, cls: imported.deleted ? 'delete' : 'update', imported, local });
      // Diverged.
      if (local.deleted && imported.deleted) return void items.push({ type, cls: 'auto-merged', imported, local });
      if (type === 'conversation') return void items.push({ type, cls: 'auto-merged', imported, local });
      const conflictKind: ConflictKind = local.deleted !== imported.deleted ? 'edit-vs-delete' : 'concurrent-edit';
      items.push({ type, cls: 'conflict', imported, local, conflictKind });
    });
  }

  const missing: string[] = [];
  if (referenced.size) {
    const ids = [...referenced].filter((id) => !knownConversations.has(id));
    const locals = await db.conversations.bulkGet(ids);
    ids.forEach((id, i) => { if (!locals[i]) missing.push(id); });
  }
  return { items, missingConversations: missing };
}

export async function previewImport(ctx: ServiceContext, raw: unknown): Promise<ImportPreview> {
  const backup = await parseBackup(raw);
  const { items, missingConversations } = await planImport(ctx, backup);
  const byType = { conversation: emptyCounts(), annotation: emptyCounts(), note: emptyCounts(), bookmark: emptyCounts() };
  for (const it of items) byType[it.type][it.cls]++;
  return {
    source: {
      deviceId: backup.device.id, deviceName: backup.device.name, exportedAt: backup.exportedAt,
      extensionVersion: backup.extensionVersion, schemaVersion: backup.schemaVersion, scope: backup.scope,
    },
    sameDevice: backup.device.id === ctx.deviceId,
    totals: backup.counts,
    byType,
    conflicts: items.filter((i) => i.cls === 'conflict').map((i) => ({
      type: i.type, id: i.imported.id, conversationId: (i.imported as Annotation).conversationId, kind: i.conflictKind!, local: i.local!, imported: i.imported,
    })),
    missingConversations,
    checksumValid: true,
  };
}

/**
 * Apply a backup atomically (single transaction: all or nothing).
 * Local data is never overwritten unless the import is a strict descendant
 * of it. Divergent user records become open conflicts for the user to resolve.
 */
export async function applyImport(ctx: ServiceContext, raw: unknown): Promise<ImportResult> {
  const backup = await parseBackup(raw);
  const { db, repos } = ctx;
  const importId = uuid();
  const tables = [db.conversations, db.annotations, db.notes, db.bookmarks, db.conflicts, db.devices, db.changeLogs];
  return db.transaction('rw', tables, async () => {
    const { items, missingConversations } = await planImport(ctx, backup);
    const applied = { conversation: emptyCounts(), annotation: emptyCounts(), note: emptyCounts(), bookmark: emptyCounts() };
    let conflictsCreated = 0;
    const now = ctx.now();
    const detail = `import ${importId} from ${backup.device.id}`;

    for (const it of items) {
      const repo = repos[`${it.type}s` as 'notes'] as unknown as {
        write(r: SyncEntity, a: 'import', d: string, detail?: string): Promise<void>;
        writeLocalOnly(r: SyncEntity): Promise<void>;
      };
      switch (it.cls) {
        case 'new':
        case 'new-tombstone':
        case 'update':
        case 'delete':
          await repo.write(withLocalDefaults(it.type, it.imported, it.local), 'import', ctx.deviceId, detail);
          break;
        case 'identical':
          // Same content, possibly different rev lineage: absorb ancestry silently (no version bump).
          if (it.local!.rev !== it.imported.rev) {
            await repo.writeLocalOnly({
              ...it.local!,
              revHistory: mergeHistories(it.local!.revHistory, it.imported.revHistory, [it.imported.rev]).filter((r) => r !== it.local!.rev),
            });
          }
          break;
        case 'auto-merged': {
          // Conversation metadata (titles/urls, not user-authored) or two tombstones:
          // keep the most recently updated content, union the ancestry.
          const winner = it.imported.updatedAt > it.local!.updatedAt ? it.imported : it.local!;
          const loser = winner === it.local ? it.imported : it.local!;
          const merged = {
            ...withLocalDefaults(it.type, winner, it.local),
            revHistory: mergeHistories(winner.revHistory, loser.revHistory, [loser.rev]).filter((r) => r !== winner.rev),
          } as SyncEntity;
          await repo.write(merged, 'import', ctx.deviceId, `${detail} (auto-merged metadata)`);
          break;
        }
        case 'conflict': {
          const existing = await db.conflicts
            .where('[entityType+entityId+status]').equals([it.type, it.imported.id, 'open']).toArray();
          if (existing.some((c) => c.imported.rev === it.imported.rev)) break; // already queued
          const record: ConflictRecord = {
            id: uuid(),
            importId,
            entityType: it.type,
            entityId: it.imported.id,
            conversationId: (it.imported as Annotation).conversationId,
            kind: it.conflictKind!,
            local: it.local!,
            imported: it.imported,
            sourceDeviceId: backup.device.id,
            detectedAt: now,
            status: 'open',
            resolution: null,
            resolvedAt: null,
          };
          await db.conflicts.add(record);
          await db.changeLogs.add({ entityType: 'conflict', entityId: record.id, action: 'import', at: now, deviceId: ctx.deviceId, rev: it.imported.rev, detail });
          conflictsCreated++;
          break;
        }
        case 'local-newer':
        case 'duplicate':
          break;
      }
      applied[it.type][it.cls]++;
    }

    let stubsCreated = 0;
    for (const id of missingConversations) {
      try {
        await repos.conversations.write(stubConversation(ctx, id), 'create', ctx.deviceId, `${detail} (missing conversation stub)`);
        stubsCreated++;
      } catch {
        // Malformed conversation id — schema validation should prevent this; skip safely.
      }
    }

    if (backup.device.id !== ctx.deviceId) {
      const known = await db.devices.get(backup.device.id);
      await db.devices.put({
        id: backup.device.id,
        name: backup.device.name || known?.name || 'Unnamed device',
        isLocal: 0,
        firstSeenAt: known?.firstSeenAt ?? now,
        lastSeenAt: Math.max(known?.lastSeenAt ?? 0, backup.exportedAt),
      });
    }
    return { importId, applied, conflictsCreated, stubsCreated };
  });
}
