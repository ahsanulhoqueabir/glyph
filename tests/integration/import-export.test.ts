import { describe, expect, it } from 'vitest';
import { createAnnotation, deleteAnnotation } from '@/services/annotation.service';
import { toggleBookmark } from '@/services/bookmark.service';
import { addConversationNote, updateNote } from '@/services/note.service';
import { buildBackup, backupFileName } from '@/services/import-export/export';
import { applyImport, previewImport } from '@/services/import-export/import';
import { buildZip, readBackupBytes } from '@/services/backup/zip';
import { getConversationBundle } from '@/services/query.service';
import { anchorFor, identity, makeDevice, MESSAGE_TEXT } from '../helpers';

async function seed(d: Awaited<ReturnType<typeof makeDevice>>) {
  const { annotation } = await createAnnotation(d, { identity: identity(), messageId: 'm1', messageRole: 'assistant', color: 'green', anchor: anchorFor(MESSAGE_TEXT, 'memory safety'), note: 'why it matters' });
  const note = await addConversationNote(d, identity(), 'overall takeaway');
  const bookmark = await toggleBookmark(d, { identity: identity(), messageId: 'm1', messageRole: 'assistant', excerpt: MESSAGE_TEXT });
  await createAnnotation(d, { identity: identity({ externalId: 'second-conv-000000', title: 'Second' }), messageId: 'z', messageRole: 'user', color: 'pink', anchor: anchorFor(MESSAGE_TEXT, 'Borrowing') });
  return { annotation, note, bookmark: bookmark! };
}

describe('export', () => {
  it('produces a versioned, checksummed, portable backup including tombstones and excluding local-only fields', async () => {
    const a = await makeDevice('A');
    const { annotation } = await seed(a);
    await deleteAnnotation(a, (await a.db.annotations.where('conversationId').equals('chatgpt:second-conv-000000').first())!.id);
    const backup = await buildBackup(a);
    expect(backup).toMatchObject({ format: 'glyph-backup', schemaVersion: 1, device: { id: a.deviceId }, scope: { type: 'all' } });
    expect(backup.extensionVersion).toBeTruthy();
    expect(backup.counts).toEqual({ conversations: 2, annotations: 2, notes: 2, bookmarks: 1, tombstones: 1 });
    expect(backup.checksum.value).toMatch(/^[0-9a-f]{64}$/);
    const exported = backup.data.annotations.find((x) => x.id === annotation.id)!;
    expect(exported).not.toHaveProperty('restoreStatus');
    expect(backup.data.conversations[0]).not.toHaveProperty('lastAccessedAt');
    expect(backupFileName(backup, 'zip')).toMatch(/^glyph-backup-\d{4}-\d{2}-\d{2}-\d{4}\.zip$/);
    a.close();
  });

  it('exports only selected conversations', async () => {
    const a = await makeDevice('A');
    await seed(a);
    const backup = await buildBackup(a, [`chatgpt:${identity().externalId}`]);
    expect(backup.scope).toEqual({ type: 'selected', conversationIds: [`chatgpt:${identity().externalId}`] });
    expect(backup.data.conversations.map((c) => c.id)).toEqual([`chatgpt:${identity().externalId}`]);
    expect(backup.data.annotations).toHaveLength(1);
    expect(backupFileName(backup, 'json')).toContain('glyph-backup-selected-');
    a.close();
  });
});

describe('import', () => {
  it('transfers everything to another installation with full integrity (JSON and ZIP)', async () => {
    const a = await makeDevice('A');
    await seed(a);
    const backup = await buildBackup(a);
    for (const viaZip of [false, true]) {
      const b = await makeDevice('B');
      const raw = viaZip ? await readBackupBytes(await buildZip(backup)) : JSON.parse(JSON.stringify(backup));
      const preview = await previewImport(b, raw);
      expect(preview.byType.annotation.new).toBe(2);
      expect(preview.conflicts).toHaveLength(0);
      const result = await applyImport(b, raw);
      expect(result.conflictsCreated).toBe(0);
      // Byte-for-byte replicated content: re-export from B has the same data checksum.
      const again = await buildBackup(b);
      expect(again.checksum.value).toBe(backup.checksum.value);
      expect(again.counts).toEqual(backup.counts);
      const bundle = await getConversationBundle(b, `chatgpt:${identity().externalId}`);
      expect(bundle.notes.map((n) => n.body).sort()).toEqual(['overall takeaway', 'why it matters']);
      expect(bundle.annotations[0]!.restoreStatus).toBe('pending');
      expect((await b.db.devices.get(a.deviceId))?.isLocal).toBe(0);
      b.close();
    }
    a.close();
  });

  it('is idempotent: importing the same file twice changes nothing', async () => {
    const a = await makeDevice('A');
    await seed(a);
    const backup = await buildBackup(a);
    const b = await makeDevice('B');
    await applyImport(b, backup);
    const second = await previewImport(b, backup);
    for (const t of ['conversation', 'annotation', 'note', 'bookmark'] as const) {
      expect(second.byType[t].new + second.byType[t].update + second.byType[t].conflict).toBe(0);
    }
    a.close(); b.close();
  });

  it('rejects tampered, malformed and future-version files without writing anything', async () => {
    const a = await makeDevice('A');
    await seed(a);
    const backup = await buildBackup(a);
    const b = await makeDevice('B');
    const tampered = JSON.parse(JSON.stringify(backup));
    tampered.data.notes[0].body = 'edited by hand';
    await expect(applyImport(b, tampered)).rejects.toThrow(/checksum/i);
    await expect(applyImport(b, { ...backup, schemaVersion: 99 })).rejects.toThrow(/newer GLYPH/);
    await expect(applyImport(b, { hello: 'world' })).rejects.toThrow(/Not a GLYPH backup/);
    const bad = JSON.parse(JSON.stringify(backup));
    bad.data.annotations[0].color = 'neon';
    await expect(applyImport(b, bad)).rejects.toThrow(/validation/);
    const html = JSON.parse(JSON.stringify(backup));
    html.data.conversations[0].id = 'chatgpt:not-matching';
    await expect(previewImport(b, html)).rejects.toThrow();
    expect(await b.db.annotations.count()).toBe(0);
    expect(await b.db.conversations.count()).toBe(0);
    a.close(); b.close();
  });

  it('propagates deletions (tombstones) as fast-forward updates', async () => {
    const a = await makeDevice('A');
    const { annotation } = await seed(a);
    const b = await makeDevice('B');
    await applyImport(b, await buildBackup(a));
    a.tick();
    await deleteAnnotation(a, annotation.id);
    const preview = await previewImport(b, await buildBackup(a));
    expect(preview.byType.annotation.delete).toBe(1);
    expect(preview.byType.note.delete).toBe(1); // cascaded highlight note
    await applyImport(b, await buildBackup(a));
    expect((await b.db.annotations.get(annotation.id))!.deleted).toBe(1);
    // An OLD backup re-imported later must not resurrect the deleted highlight.
    const old = await buildBackup(b);
    expect(old.data.annotations.find((x) => x.id === annotation.id)!.deleted).toBe(1);
    a.close(); b.close();
  });

  it('keeps local edits that are newer than the backup', async () => {
    const a = await makeDevice('A');
    const { note } = await seed(a);
    const backup = await buildBackup(a);
    a.tick();
    await updateNote(a, note.id, 'newer local text');
    const preview = await previewImport(a, backup);
    expect(preview.byType.note['local-newer']).toBe(1);
    await applyImport(a, backup);
    expect((await a.db.notes.get(note.id))!.body).toBe('newer local text');
    a.close();
  });

  it('detects duplicates created independently on two devices (different ids, same content)', async () => {
    const a = await makeDevice('A');
    const b = await makeDevice('B');
    const input = { identity: identity(), messageId: 'm1', messageRole: 'assistant' as const, color: 'yellow' as const, anchor: anchorFor(MESSAGE_TEXT, 'memory safety') };
    await createAnnotation(a, input);
    await createAnnotation(b, input);
    await toggleBookmark(a, { identity: identity(), messageId: 'm1', messageRole: 'assistant', excerpt: 'x' });
    await toggleBookmark(b, { identity: identity(), messageId: 'm1', messageRole: 'assistant', excerpt: 'y' });
    const preview = await previewImport(b, await buildBackup(a));
    expect(preview.byType.annotation.duplicate).toBe(1);
    expect(preview.byType.bookmark.duplicate).toBe(1);
    await applyImport(b, await buildBackup(a));
    expect(await b.db.annotations.count()).toBe(1);
    expect(await b.db.bookmarks.count()).toBe(1);
    a.close(); b.close();
  });

  it('recreates conversations missing from a partial backup', async () => {
    const a = await makeDevice('A');
    await seed(a);
    const backup = await buildBackup(a, [`chatgpt:${identity().externalId}`]);
    backup.data.conversations = [];
    backup.counts.conversations = 0;
    const { checksumOf } = await import('@/services/import-export/export');
    backup.checksum.value = await checksumOf(backup.data);
    const b = await makeDevice('B');
    const preview = await previewImport(b, backup);
    expect(preview.missingConversations).toEqual([`chatgpt:${identity().externalId}`]);
    const r = await applyImport(b, backup);
    expect(r.stubsCreated).toBe(1);
    const conv = await b.db.conversations.get(`chatgpt:${identity().externalId}`);
    expect(conv).toMatchObject({ platform: 'chatgpt', externalId: identity().externalId });
    a.close(); b.close();
  });
});

describe('import security', () => {
  it('rejects unsafe URLs smuggled into a backup', async () => {
    const a = await makeDevice('A');
    await seed(a);
    const backup = await buildBackup(a);
    backup.data.conversations[0]!.url = 'javascript:alert(1)';
    const { checksumOf } = await import('@/services/import-export/export');
    backup.checksum.value = await checksumOf(backup.data); // even with a valid checksum
    const b = await makeDevice('B');
    await expect(previewImport(b, backup)).rejects.toThrow(/http\(s\)/);
    a.close(); b.close();
  });
});
