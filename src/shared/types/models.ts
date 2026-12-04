/**
 * GLYPH domain model. Platform-independent: nothing here knows about ChatGPT.
 */
export const PLATFORM_IDS = ['chatgpt', 'claude', 'gemini', 'generic'] as const;
export type PlatformId = (typeof PLATFORM_IDS)[number];

export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink', 'purple'] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export type MessageRole = 'user' | 'assistant' | 'unknown';

/**
 * Replication metadata carried by every syncable record.
 *
 * - `version` increments on every local content change.
 * - `rev` = `${version}-${contentHash}` identifies one exact revision.
 * - `revHistory` lists ancestor revs (oldest first, capped). Import uses it to
 *   decide whether one side is a descendant of the other (fast-forward) or
 *   whether both changed independently (conflict) — without trusting clocks.
 * - Deletion is a tombstone (`deleted = 1`), never a physical delete, so a
 *   deletion can propagate through export/import.
 */
export interface SyncMeta {
  id: string;
  createdAt: number;
  createdBy: string;
  updatedAt: number;
  updatedBy: string;
  version: number;
  rev: string;
  revHistory: string[];
  deleted: 0 | 1;
  deletedAt: number | null;
}

/** Conversation identity record. `id` is always `${platform}:${externalId}`. */
export interface Conversation extends SyncMeta {
  platform: PlatformId;
  externalId: string;
  title: string;
  url: string;
  projectId: string | null;
  projectName: string | null;
  /** Local-only (not replicated, does not bump version). */
  lastAccessedAt: number;
}

/** Everything required to re-find a piece of text inside a message. */
export interface TextAnchor {
  exact: string;
  prefix: string;
  suffix: string;
  /** Offsets into the message's normalized anchor text. */
  start: number;
  end: number;
  messageTextLength: number;
  /** Hash of the whole message's anchor text when the anchor was created. */
  messageFingerprint: string;
}

export type RestoreStatus = 'pending' | 'anchored' | 'orphaned';

export interface Annotation extends SyncMeta {
  conversationId: string;
  messageId: string;
  messageRole: MessageRole;
  color: HighlightColor;
  anchor: TextAnchor;
  /** Local-only, derived by the restoration engine. */
  restoreStatus: RestoreStatus;
  restoreCheckedAt: number | null;
}

export const NOTE_KINDS = ['highlight', 'message', 'conversation'] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

export interface Note extends SyncMeta {
  conversationId: string;
  kind: NoteKind;
  annotationId: string | null;
  messageId: string | null;
  body: string;
}

export interface Bookmark extends SyncMeta {
  conversationId: string;
  messageId: string;
  messageRole: MessageRole;
  label: string;
  /** Short excerpt (capped) so bookmarks are recognisable offline. */
  excerpt: string;
}

export type EntityType = 'conversation' | 'annotation' | 'note' | 'bookmark';
export type SyncEntity = Conversation | Annotation | Note | Bookmark;

export interface EntityByType {
  conversation: Conversation;
  annotation: Annotation;
  note: Note;
  bookmark: Bookmark;
}

export type ConflictResolution = 'keep-local' | 'use-imported' | 'keep-both' | 'merge-manual';
export type ConflictKind = 'concurrent-edit' | 'edit-vs-delete';

export interface ConflictRecord {
  id: string;
  importId: string;
  entityType: EntityType;
  entityId: string;
  conversationId: string;
  kind: ConflictKind;
  local: SyncEntity;
  imported: SyncEntity;
  sourceDeviceId: string;
  detectedAt: number;
  status: 'open' | 'resolved';
  resolution: ConflictResolution | null;
  resolvedAt: number | null;
}

export interface DeviceRecord {
  id: string;
  name: string;
  isLocal: 0 | 1;
  firstSeenAt: number;
  lastSeenAt: number;
}

export interface SettingRecord {
  key: string;
  value: unknown;
}

export type ChangeAction = 'create' | 'update' | 'delete' | 'import' | 'resolve' | 'reanchor';

export interface ChangeLogEntry {
  seq?: number;
  entityType: EntityType | 'conflict';
  entityId: string;
  action: ChangeAction;
  at: number;
  deviceId: string;
  rev: string | null;
  detail?: string;
}

export type ThemePreference = 'system' | 'light' | 'dark';

export interface GlyphSettings {
  theme: ThemePreference;
  defaultColor: HighlightColor;
  showMessageActions: boolean;
  deviceName: string;
}
