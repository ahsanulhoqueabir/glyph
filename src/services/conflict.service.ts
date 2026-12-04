import { resolveConflict } from '@/core/conflict-resolution/resolve';
import type { ConflictRecord, ConflictResolution, SyncEntity } from '@/shared/types/models';
import { uuid } from '@/shared/utils/id';
import type { ServiceContext } from './context';
import { GlyphError } from './context';

/** List conflicts. Open conflicts get their `local` snapshot refreshed to the current record. */
export async function listConflicts(ctx: ServiceContext, status?: 'open' | 'resolved'): Promise<ConflictRecord[]> {
  const rows = status ? await ctx.db.conflicts.where('status').equals(status).toArray() : await ctx.db.conflicts.toArray();
  for (const c of rows) {
    if (c.status !== 'open') continue;
    const repo = ctx.repos[`${c.entityType}s` as 'notes'] as unknown as { get(id: string): Promise<SyncEntity | undefined> };
    const current = await repo.get(c.entityId);
    if (current) c.local = current;
  }
  return rows.sort((a, b) => b.detectedAt - a.detectedAt);
}

export async function resolveConflictById(
  ctx: ServiceContext,
  id: string,
  resolution: ConflictResolution,
  manual?: Record<string, unknown>,
): Promise<ConflictRecord> {
  const { db } = ctx;
  return db.transaction('rw', [db.conflicts, db.conversations, db.annotations, db.notes, db.bookmarks, db.changeLogs], async () => {
    const conflict = await db.conflicts.get(id);
    if (!conflict) throw new GlyphError('not-found', 'Conflict not found');
    if (conflict.status !== 'open') throw new GlyphError('conflict', 'Conflict is already resolved');
    const repo = ctx.repos[`${conflict.entityType}s` as 'notes'] as unknown as {
      get(id: string): Promise<SyncEntity | undefined>;
      write(r: SyncEntity, a: 'resolve', d: string, detail?: string): Promise<void>;
    };
    const current = (await repo.get(conflict.entityId)) ?? conflict.local;
    const now = ctx.now();
    let outcome;
    try {
      outcome = resolveConflict(conflict, current, resolution, ctx.deviceId, now, uuid, manual);
    } catch (e) {
      throw new GlyphError('invalid', e instanceof Error ? e.message : 'Invalid resolution');
    }
    for (const rec of outcome.writes) await repo.write(rec, 'resolve', ctx.deviceId, `conflict ${conflict.id}: ${resolution}`);
    const resolved: ConflictRecord = { ...conflict, local: current, status: 'resolved', resolution, resolvedAt: now };
    await db.conflicts.put(resolved);
    await db.changeLogs.add({ entityType: 'conflict', entityId: conflict.id, action: 'resolve', at: now, deviceId: ctx.deviceId, rev: outcome.writes[0]?.rev ?? null, detail: resolution });
    // Other open conflicts for the same entity from older imports are now subsumed if their revs were absorbed.
    const siblings = await db.conflicts.where('[entityType+entityId+status]').equals([conflict.entityType, conflict.entityId, 'open']).toArray();
    const head = outcome.writes[0]!;
    for (const s of siblings) {
      if (head.revHistory.includes(s.imported.rev)) {
        await db.conflicts.put({ ...s, status: 'resolved', resolution, resolvedAt: now });
      }
    }
    return resolved;
  });
}
