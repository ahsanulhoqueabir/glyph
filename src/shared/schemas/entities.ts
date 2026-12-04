import { z } from 'zod';
import { HIGHLIGHT_COLORS, NOTE_KINDS, PLATFORM_IDS } from '../types/models';
import { NOTE_MAX_CHARS } from '../constants';

const id = z.string().min(1).max(200);
const ts = z.number().int().nonnegative();
/** Only empty or http(s) URLs are accepted (blocks javascript:, chrome:, data: from imports). */
export const safeUrl = z.string().max(4000).refine((u) => u === '' || /^https?:\/\//i.test(u), 'URL must be http(s)');
const rev = z.string().regex(/^\d+-[0-9a-f]+$/, 'invalid rev');

export const syncMetaSchema = z.object({
  id,
  createdAt: ts,
  createdBy: z.string().min(1).max(100),
  updatedAt: ts,
  updatedBy: z.string().min(1).max(100),
  version: z.number().int().positive(),
  rev,
  revHistory: z.array(rev).max(1000),
  deleted: z.union([z.literal(0), z.literal(1)]),
  deletedAt: ts.nullable(),
});

export const platformSchema = z.enum(PLATFORM_IDS);
export const colorSchema = z.enum(HIGHLIGHT_COLORS);
export const roleSchema = z.enum(['user', 'assistant', 'unknown']);

export const anchorSchema = z.object({
  exact: z.string().max(50_000),
  prefix: z.string().max(500),
  suffix: z.string().max(500),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  messageTextLength: z.number().int().nonnegative(),
  messageFingerprint: z.string().max(64),
});

export const conversationSchema = syncMetaSchema.extend({
  platform: platformSchema,
  externalId: z.string().min(1).max(200),
  title: z.string().max(1000),
  url: safeUrl,
  projectId: z.string().max(200).nullable(),
  projectName: z.string().max(1000).nullable(),
  lastAccessedAt: ts.optional().default(0),
}).refine((c) => c.id === `${c.platform}:${c.externalId}`, { message: 'conversation id must be platform:externalId' });

export const annotationSchema = syncMetaSchema.extend({
  conversationId: id,
  messageId: z.string().min(1).max(200),
  messageRole: roleSchema,
  color: colorSchema,
  anchor: anchorSchema,
  restoreStatus: z.enum(['pending', 'anchored', 'orphaned']).optional().default('pending'),
  restoreCheckedAt: ts.nullable().optional().default(null),
});

export const noteSchema = syncMetaSchema.extend({
  conversationId: id,
  kind: z.enum(NOTE_KINDS),
  annotationId: id.nullable(),
  messageId: z.string().max(200).nullable(),
  body: z.string().max(NOTE_MAX_CHARS),
});

export const bookmarkSchema = syncMetaSchema.extend({
  conversationId: id,
  messageId: z.string().min(1).max(200),
  messageRole: roleSchema,
  label: z.string().max(500),
  excerpt: z.string().max(2000),
});

export const deviceSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().max(200),
});
