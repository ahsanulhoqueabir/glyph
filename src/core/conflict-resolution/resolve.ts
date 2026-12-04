import { z } from 'zod';
import { createRecord, reviseRecord, syncContent } from '@/core/sync/records';
import { anchorSchema, colorSchema } from '@/shared/schemas/entities';
import { NOTE_MAX_CHARS } from '@/shared/constants';
import type { ConflictRecord, ConflictResolution, EntityType, SyncEntity } from '@/shared/types/models';

/** Which fields a user may set in a manual merge, per entity type. */
export const manualMergeSchemas: Record<Exclude<EntityType, 'conversation'>, z.ZodType<Record<string, unknown>>> = {
  note: z.object({ body: z.string().max(NOTE_MAX_CHARS) }).strict(),
  bookmark: z.object({ label: z.string().max(500) }).strict(),
  annotation: z.object({
    color: colorSchema.optional(),
    messageId: z.string().min(1).max(200).optional(),
    anchor: anchorSchema.optional(),
  }).strict().refine((v) => (v.anchor === undefined) === (v.messageId === undefined), 'anchor and messageId go together'),
};

export interface ResolutionOutcome {
  /** Records to write (the resolved original, plus a copy for keep-both). */
  writes: SyncEntity[];
}

/**
 * Compute the records that result from resolving a conflict. Pure function:
 * every outcome *descends from both sides* (the imported rev and its history
 * are absorbed as ancestors), so re-importing the same backup later is a
 * no-op instead of resurfacing the conflict.
 *
 * `current` is the live local record now (may have moved since detection).
 */
export function resolveConflict(
  conflict: ConflictRecord,
  current: SyncEntity,
  resolution: ConflictResolution,
  deviceId: string,
  now: number,
  newId: () => string,
  manual?: Record<string, unknown>,
): ResolutionOutcome {
  const type = conflict.entityType;
  const imported = conflict.imported;
  const ancestors = [...imported.revHistory, imported.rev];
  if (type === 'conversation') throw new Error('Conversation metadata conflicts are auto-merged');

  switch (resolution) {
    case 'keep-local': {
      const { record } = reviseRecord(type, current, {}, deviceId, now, ancestors);
      return { writes: [record] };
    }
    case 'use-imported': {
      const content = syncContent(type, imported as unknown as Record<string, unknown>);
      const { record } = reviseRecord(type, current, content as never, deviceId, now, ancestors);
      const finalRec = { ...record, deletedAt: record.deleted ? (imported.deletedAt ?? now) : null };
      return { writes: [finalRec] };
    }
    case 'keep-both': {
      const { record } = reviseRecord(type, current, {}, deviceId, now, ancestors);
      const writes: SyncEntity[] = [record];
      if (!imported.deleted) {
        const content = syncContent(type, imported as unknown as Record<string, unknown>);
        const copy = createRecord(type, newId(), content as never, deviceId, now) as SyncEntity;
        if (type === 'annotation') Object.assign(copy, { restoreStatus: 'pending', restoreCheckedAt: null });
        writes.push(copy);
      }
      // Edit-vs-delete: the local side (tombstone or live) keeps its state and
      // absorbs the imported ancestry; a live imported version survives as a copy.
      return { writes };
    }
    case 'merge-manual': {
      const schema = manualMergeSchemas[type];
      const patch = schema.parse(manual ?? {});
      const { record } = reviseRecord(type, current, { ...patch, deleted: 0 } as never, deviceId, now, ancestors);
      return { writes: [{ ...record, deletedAt: null } as SyncEntity] };
    }
  }
}
