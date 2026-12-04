import { REV_HISTORY_LIMIT } from '@/shared/constants';
import type { EntityType, SyncEntity, SyncMeta } from '@/shared/types/models';
import { canonicalJson } from '@/shared/utils/canonical';
import { hashHex } from '@/shared/utils/hash';

/** Fields that are replication metadata, excluded from content hashing. */
const META_KEYS: ReadonlyArray<keyof SyncMeta> = [
  'id', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'version', 'rev', 'revHistory', 'deletedAt',
];

/** Per-entity fields that are local-only (derived/ephemeral, never replicated as content). */
export const LOCAL_ONLY_KEYS: Record<EntityType, readonly string[]> = {
  conversation: ['lastAccessedAt'],
  annotation: ['restoreStatus', 'restoreCheckedAt'],
  note: [],
  bookmark: [],
};

/** The replicated content of a record (includes `deleted`, excludes metadata and local-only fields). */
export function syncContent(type: EntityType, record: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const skip = new Set<string>([...META_KEYS, ...LOCAL_ONLY_KEYS[type]]);
  for (const [k, v] of Object.entries(record)) if (!skip.has(k)) out[k] = v;
  return out;
}

export function contentHash(type: EntityType, record: Record<string, unknown>): string {
  return hashHex(canonicalJson(syncContent(type, record)));
}

export function makeRev(version: number, hash: string): string {
  return `${version}-${hash}`;
}

export function revVersion(rev: string): number {
  const n = Number.parseInt(rev.split('-')[0] ?? '', 10);
  return Number.isFinite(n) ? n : 0;
}

function capHistory(history: string[]): string[] {
  return history.length > REV_HISTORY_LIMIT ? history.slice(history.length - REV_HISTORY_LIMIT) : history;
}

/** Union of rev histories preserving order (oldest first), without duplicates. */
export function mergeHistories(...histories: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const h of histories) for (const r of h) if (!seen.has(r)) { seen.add(r); out.push(r); }
  out.sort((a, b) => revVersion(a) - revVersion(b));
  return capHistory(out);
}

type Content<T extends SyncEntity> = Omit<T, keyof SyncMeta>;

/** Create a brand-new record at version 1. */
export function createRecord<T extends SyncEntity>(
  type: EntityType,
  id: string,
  content: Content<T>,
  deviceId: string,
  now: number,
): T {
  const base = {
    ...content,
    id,
    createdAt: now,
    createdBy: deviceId,
    updatedAt: now,
    updatedBy: deviceId,
    version: 1,
    revHistory: [] as string[],
    deleted: 0 as const,
    deletedAt: null,
  } as unknown as T;
  base.rev = makeRev(1, contentHash(type, base as unknown as Record<string, unknown>));
  return base;
}

/**
 * Produce the next revision of a record. Returns the same object reference
 * if the patch does not change replicated content (only local-only fields),
 * in which case the caller may persist without a version bump.
 *
 * `extraAncestors` lets conflict resolution absorb the other side's revs so
 * the same backup never re-raises a conflict that was already resolved.
 */
export function reviseRecord<T extends SyncEntity>(
  type: EntityType,
  existing: T,
  patch: Partial<Content<T>> & { deleted?: 0 | 1 },
  deviceId: string,
  now: number,
  extraAncestors: string[] = [],
): { record: T; changed: boolean } {
  const merged = { ...existing, ...patch } as T;
  const oldHash = contentHash(type, existing as unknown as Record<string, unknown>);
  const newHash = contentHash(type, merged as unknown as Record<string, unknown>);
  if (oldHash === newHash && extraAncestors.length === 0) return { record: merged, changed: false };
  const version = Math.max(existing.version, ...extraAncestors.map(revVersion)) + 1;
  const record = {
    ...merged,
    version,
    updatedAt: now,
    updatedBy: deviceId,
    revHistory: mergeHistories(existing.revHistory, [existing.rev], extraAncestors),
    rev: makeRev(version, newHash),
  } as T;
  return { record, changed: true };
}

/** Tombstone payload: clears user-authored text so deleted content does not linger. */
export function tombstonePatch(type: EntityType): Record<string, unknown> {
  switch (type) {
    case 'note':
      return { body: '' };
    case 'bookmark':
      return { label: '', excerpt: '' };
    case 'annotation':
      return {
        anchor: { exact: '', prefix: '', suffix: '', start: 0, end: 0, messageTextLength: 0, messageFingerprint: '' },
      };
    case 'conversation':
      return {};
  }
}

export function tombstone<T extends SyncEntity>(type: EntityType, existing: T, deviceId: string, now: number): T {
  const { record } = reviseRecord(
    type,
    existing,
    { ...(tombstonePatch(type) as Partial<Content<T>>), deleted: 1 },
    deviceId,
    now,
  );
  return { ...record, deletedAt: now };
}

/** Compare two copies of the same record (same id) without trusting clocks. */
export type RevisionRelation = 'identical' | 'remote-descends' | 'local-descends' | 'diverged';

export function compareRevisions(type: EntityType, local: SyncEntity, remote: SyncEntity): RevisionRelation {
  if (local.rev === remote.rev) return 'identical';
  if (
    contentHash(type, local as unknown as Record<string, unknown>) ===
    contentHash(type, remote as unknown as Record<string, unknown>)
  ) return 'identical';
  if (remote.revHistory.includes(local.rev)) return 'remote-descends';
  if (local.revHistory.includes(remote.rev)) return 'local-descends';
  return 'diverged';
}
