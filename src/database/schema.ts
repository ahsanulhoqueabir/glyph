/**
 * IndexedDB schema history. Each entry is applied in order by Dexie.
 * NEVER edit a published version — add a new one with an upgrade function.
 */
export const SCHEMA_V1 = {
  conversations: 'id, platform, externalId, projectId, updatedAt, lastAccessedAt, deleted',
  annotations: 'id, conversationId, [conversationId+deleted], messageId, color, updatedAt, deleted',
  notes: 'id, conversationId, [conversationId+deleted], kind, annotationId, messageId, updatedAt, deleted',
  bookmarks: 'id, conversationId, [conversationId+deleted], [conversationId+messageId], updatedAt, deleted',
  conflicts: 'id, status, entityType, entityId, conversationId, detectedAt, importId',
  devices: 'id, lastSeenAt',
  settings: 'key',
  changeLogs: '++seq, entityType, entityId, at, action',
} as const;

/**
 * v2: adds [conversationId+kind] on notes (fast lookup of conversation notes)
 * and [entityType+entityId+status] on conflicts (one open conflict per
 * entity), and backfills local-only restore status on annotations.
 */
export const SCHEMA_V2 = {
  ...SCHEMA_V1,
  notes: 'id, conversationId, [conversationId+deleted], [conversationId+kind], kind, annotationId, messageId, updatedAt, deleted',
  conflicts: 'id, status, entityType, entityId, [entityType+entityId+status], conversationId, detectedAt, importId',
} as const;

export const CURRENT_DB_VERSION = 2;
