import { describe, expect, it } from 'vitest';
import { createAnnotation, deleteAnnotation, setAnnotationColor } from '@/services/annotation.service';
import { setBookmarkLabel, toggleBookmark } from '@/services/bookmark.service';
import { listConflicts, resolveConflictById } from '@/services/conflict.service';
import { addConversationNote, deleteNote, updateNote } from '@/services/note.service';
import { touchConversation } from '@/services/conversation.service';
import { buildBackup } from '@/services/import-export/export';
import { applyImport, previewImport } from '@/services/import-export/import';
import type { Note } from '@/shared/types/models';
import { anchorFor, identity, makeDevice, MESSAGE_TEXT } from '../helpers';

/** Two devices that share a note (A created it, B imported it), then both edit it. */
async function divergedNote() {
  const a = await makeDevice('A');
  const b = await makeDevice('B');
  const note = await addConversationNote(a, identity(), 'original');
  await applyImport(b, await buildBackup(a));
  a.tick(); b.tick();
  await updateNote(a, note.id, 'edited on A');
  await updateNote(b, note.id, 'edited on B');
  return { a, b, note };
}

describe('conflict detection', () => {
  it('detects concurrent modifications and never overwrites local data', async () => {
    const { a, b, note } = await divergedNote();
    const preview = await previewImport(b, await buildBackup(a));
    expect(preview.byType.note.conflict).toBe(1);
    expect(preview.conflicts[0]).toMatchObject({ type: 'note', id: note.id, kind: 'concurrent-edit' });
    const r = await applyImport(b, await buildBackup(a));
    expect(r.conflictsCreated).toBe(1);
    expect((await b.db.notes.get(note.id))!.body).toBe('edited on B'); // untouched
    const [c] = await listConflicts(b, 'open');
    expect((c!.local as Note).body).toBe('edited on B');
    expect((c!.imported as Note).body).toBe('edited on A');
    // Re-importing the same backup does not duplicate the open conflict.
    expect((await applyImport(b, await buildBackup(a))).conflictsCreated).toBe(0);
    a.close(); b.close();
  });

  it('does not rely on timestamps: a later clock on one side is still a conflict', async () => {
    const { a, b } = await divergedNote();
    a.tick(10 ** 9); // A's clock far ahead
    const preview = await previewImport(b, await buildBackup(a));
    expect(preview.byType.note.conflict).toBe(1);
    a.close(); b.close();
  });

  it('detects edit-vs-delete', async () => {
    const a = await makeDevice('A');
    const b = await makeDevice('B');
    const note = await addConversationNote(a, identity(), 'original');
    await applyImport(b, await buildBackup(a));
    await deleteNote(a, note.id);
    await updateNote(b, note.id, 'still needed on B');
    const preview = await previewImport(b, await buildBackup(a));
    expect(preview.conflicts[0]!.kind).toBe('edit-vs-delete');
    a.close(); b.close();
  });

  it('auto-merges conversation metadata (not user content) without conflicts', async () => {
    const a = await makeDevice('A');
    const b = await makeDevice('B');
    await addConversationNote(a, identity(), 'n');
    await applyImport(b, await buildBackup(a));
    a.tick(); b.tick(2000);
    await touchConversation(a, identity({ title: 'Title from A' }));
    await touchConversation(b, identity({ title: 'Title from B' }));
    const preview = await previewImport(b, await buildBackup(a));
    expect(preview.byType.conversation['auto-merged']).toBe(1);
    expect(preview.conflicts).toHaveLength(0);
    a.close(); b.close();
  });
});

describe('conflict resolution', () => {
  async function conflictOnB() {
    const ctx = await divergedNote();
    await applyImport(ctx.b, await buildBackup(ctx.a));
    const [c] = await listConflicts(ctx.b, 'open');
    return { ...ctx, conflict: c! };
  }

  it('Keep Local keeps B and absorbs A so the conflict never returns', async () => {
    const { a, b, note, conflict } = await conflictOnB();
    await resolveConflictById(b, conflict.id, 'keep-local');
    expect((await b.db.notes.get(note.id))!.body).toBe('edited on B');
    expect(await listConflicts(b, 'open')).toHaveLength(0);
    expect((await previewImport(b, await buildBackup(a))).byType.note['local-newer']).toBe(1);
    // And A now fast-forwards to B's resolution.
    const back = await previewImport(a, await buildBackup(b));
    expect(back.byType.note.update).toBe(1);
    await applyImport(a, await buildBackup(b));
    expect((await a.db.notes.get(note.id))!.body).toBe('edited on B');
    a.close(); b.close();
  });

  it('Use Imported takes A’s version', async () => {
    const { a, b, note, conflict } = await conflictOnB();
    await resolveConflictById(b, conflict.id, 'use-imported');
    expect((await b.db.notes.get(note.id))!.body).toBe('edited on A');
    expect((await previewImport(b, await buildBackup(a))).byType.note.conflict).toBe(0);
    a.close(); b.close();
  });

  it('Keep Both preserves both versions as separate notes', async () => {
    const { a, b, note, conflict } = await conflictOnB();
    await resolveConflictById(b, conflict.id, 'keep-both');
    const live = (await b.db.notes.toArray()).filter((n) => !n.deleted).map((n) => n.body).sort();
    expect(live).toEqual(['edited on A', 'edited on B']);
    expect((await b.db.notes.get(note.id))!.body).toBe('edited on B');
    a.close(); b.close();
  });

  it('Merge Manually writes the user’s merged content', async () => {
    const { a, b, note, conflict } = await conflictOnB();
    await resolveConflictById(b, conflict.id, 'merge-manual', { body: 'A and B combined' });
    expect((await b.db.notes.get(note.id))!.body).toBe('A and B combined');
    await expect(resolveConflictById(b, conflict.id, 'keep-local')).rejects.toThrow(/already resolved/);
    const history = await listConflicts(b, 'resolved');
    expect(history[0]).toMatchObject({ status: 'resolved', resolution: 'merge-manual' });
    a.close(); b.close();
  });

  it('validates manual merge fields per entity type', async () => {
    const { a, b, conflict } = await conflictOnB();
    await expect(resolveConflictById(b, conflict.id, 'merge-manual', { body: 'x', deleted: 1 })).rejects.toThrow();
    expect(await listConflicts(b, 'open')).toHaveLength(1);
    a.close(); b.close();
  });

  it('resolves highlight and bookmark conflicts, including edit-vs-delete with Keep Both', async () => {
    const a = await makeDevice('A');
    const b = await makeDevice('B');
    const { annotation } = await createAnnotation(a, { identity: identity(), messageId: 'm', messageRole: 'assistant', color: 'yellow', anchor: anchorFor(MESSAGE_TEXT, 'memory safety') });
    const bm = await toggleBookmark(a, { identity: identity(), messageId: 'm', messageRole: 'assistant', excerpt: 'x' });
    await applyImport(b, await buildBackup(a));
    await deleteAnnotation(a, annotation.id);
    await setAnnotationColor(b, annotation.id, 'blue');
    await setBookmarkLabel(a, bm!.id, 'from A');
    await setBookmarkLabel(b, bm!.id, 'from B');
    const r = await applyImport(b, await buildBackup(a));
    expect(r.conflictsCreated).toBe(2);
    const open = await listConflicts(b, 'open');
    const ann = open.find((c) => c.entityType === 'annotation')!;
    const bmc = open.find((c) => c.entityType === 'bookmark')!;
    expect(ann.kind).toBe('edit-vs-delete');
    await resolveConflictById(b, ann.id, 'keep-both'); // local (blue, live) survives
    await resolveConflictById(b, bmc.id, 'merge-manual', { label: 'from A / from B' });
    expect((await b.db.annotations.get(annotation.id))!).toMatchObject({ deleted: 0, color: 'blue' });
    expect((await b.db.bookmarks.get(bm!.id))!.label).toBe('from A / from B');
    // Nothing re-conflicts afterwards, in either direction.
    expect((await previewImport(b, await buildBackup(a))).conflicts).toHaveLength(0);
    expect((await previewImport(a, await buildBackup(b))).conflicts).toHaveLength(0);
    a.close(); b.close();
  });
});
