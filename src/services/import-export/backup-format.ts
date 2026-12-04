import { z } from 'zod';
import { BACKUP_FORMAT, BACKUP_SCHEMA_VERSION } from '@/shared/constants';
import { annotationSchema, bookmarkSchema, conversationSchema, deviceSchema, noteSchema } from '@/shared/schemas/entities';
import type { Annotation, Bookmark, Conversation, Note } from '@/shared/types/models';

export interface BackupData {
  conversations: Conversation[];
  annotations: Annotation[];
  notes: Note[];
  bookmarks: Bookmark[];
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  extensionVersion: string;
  device: { id: string; name: string };
  exportedAt: number;
  scope: { type: 'all' } | { type: 'selected'; conversationIds: string[] };
  counts: { conversations: number; annotations: number; notes: number; bookmarks: number; tombstones: number };
  checksum: { algorithm: 'SHA-256'; value: string };
  data: BackupData;
}

export const backupFileSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  schemaVersion: z.literal(BACKUP_SCHEMA_VERSION),
  extensionVersion: z.string().max(50),
  device: deviceSchema,
  exportedAt: z.number().int().nonnegative(),
  scope: z.union([
    z.object({ type: z.literal('all') }),
    z.object({ type: z.literal('selected'), conversationIds: z.array(z.string().max(300)).max(100_000) }),
  ]),
  counts: z.object({
    conversations: z.number().int().nonnegative(),
    annotations: z.number().int().nonnegative(),
    notes: z.number().int().nonnegative(),
    bookmarks: z.number().int().nonnegative(),
    tombstones: z.number().int().nonnegative(),
  }),
  checksum: z.object({ algorithm: z.literal('SHA-256'), value: z.string().regex(/^[0-9a-f]{64}$/) }),
  data: z.object({
    conversations: z.array(conversationSchema).max(200_000),
    annotations: z.array(annotationSchema).max(1_000_000),
    notes: z.array(noteSchema).max(1_000_000),
    bookmarks: z.array(bookmarkSchema).max(1_000_000),
  }),
});
