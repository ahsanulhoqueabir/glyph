import { z } from 'zod';
import { anchorSchema, colorSchema, platformSchema, roleSchema } from './entities';
import { NOTE_MAX_CHARS } from '../constants';

export const identitySchema = z.object({
  platform: platformSchema,
  externalId: z.string().min(1).max(200),
  title: z.string().max(1000),
  url: z.string().max(4000),
  projectId: z.string().max(200).nullable(),
  projectName: z.string().max(1000).nullable(),
});

const body = z.string().max(NOTE_MAX_CHARS);

export const apiSchemas = {
  'conversation.touch': z.object({ identity: identitySchema }),
  'conversation.bundle': z.object({ conversationId: z.string() }),
  'conversation.list': z.object({}).optional(),
  'conversation.deleteAll': z.object({ conversationId: z.string() }),
  'annotation.create': z.object({
    identity: identitySchema,
    messageId: z.string().min(1).max(200),
    messageRole: roleSchema,
    color: colorSchema,
    anchor: anchorSchema.refine((a) => a.exact.trim().length > 0 && a.end > a.start, 'empty anchor'),
    note: body.optional(),
  }),
  'annotation.setColor': z.object({ id: z.string(), color: colorSchema }),
  'annotation.reanchor': z.object({ id: z.string(), messageId: z.string().min(1).max(200), anchor: anchorSchema }),
  'annotation.delete': z.object({ id: z.string() }),
  'annotation.reportRestore': z.object({
    updates: z.array(z.object({ id: z.string(), status: z.enum(['anchored', 'orphaned', 'pending']) })).max(5000),
  }),
  'note.setHighlightNote': z.object({ annotationId: z.string(), body }),
  'note.setMessageNote': z.object({ identity: identitySchema, messageId: z.string().min(1).max(200), body }),
  'note.addConversationNote': z.object({ identity: identitySchema, body: body.refine((b) => b.trim().length > 0, 'empty note') }),
  'note.update': z.object({ id: z.string(), body }),
  'note.delete': z.object({ id: z.string() }),
  'bookmark.toggle': z.object({
    identity: identitySchema,
    messageId: z.string().min(1).max(200),
    messageRole: roleSchema,
    excerpt: z.string().max(5000),
  }),
  'bookmark.setLabel': z.object({ id: z.string(), label: z.string().max(500) }),
  'bookmark.delete': z.object({ id: z.string() }),
  'search.query': z.object({
    text: z.string().max(500),
    platform: platformSchema.optional(),
    types: z.array(z.enum(['highlight', 'note', 'bookmark', 'conversation'])).optional(),
    colors: z.array(colorSchema).optional(),
    conversationId: z.string().optional(),
    limit: z.number().int().positive().max(1000).optional(),
  }),
  'stats.get': z.object({}).optional(),
  'export.build': z.object({ conversationIds: z.array(z.string()).optional() }),
  'import.preview': z.object({ backup: z.unknown() }),
  'import.apply': z.object({ backup: z.unknown() }),
  'conflict.list': z.object({ status: z.enum(['open', 'resolved']).optional() }),
  'conflict.resolve': z.object({
    id: z.string(),
    resolution: z.enum(['keep-local', 'use-imported', 'keep-both', 'merge-manual']),
    manual: z.record(z.string(), z.unknown()).optional(),
  }),
  'settings.get': z.object({}).optional(),
  'settings.update': z.object({
    theme: z.enum(['system', 'light', 'dark']).optional(),
    defaultColor: colorSchema.optional(),
    showMessageActions: z.boolean().optional(),
    deviceName: z.string().max(100).optional(),
  }),
  'device.info': z.object({}).optional(),
} as const;

export type ApiMethod = keyof typeof apiSchemas;
export type ApiParams<M extends ApiMethod> = z.input<(typeof apiSchemas)[M]>;
