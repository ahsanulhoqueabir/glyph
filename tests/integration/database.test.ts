import { describe, expect, it } from 'vitest';
import { createAnnotation, deleteAnnotation, reanchorAnnotation, reportRestore, setAnnotationColor } from '@/services/annotation.service';
import { toggleBookmark, setBookmarkLabel } from '@/services/bookmark.service';
import { deleteConversationData, touchConversation } from '@/services/conversation.service';
import { addConversationNote, setHighlightNote, setMessageNote, updateNote } from '@/services/note.service';
import { getConversationBundle, getStats, listConversations } from '@/services/query.service';
import { anchorFor, identity, makeDevice, MESSAGE_TEXT } from '../helpers';

const PROJECT = 'g-p-67a1b2c3d4e5f60718293a4b5c6d7e8f';

describe('database CRUD via services', () => {
  it('creates a highlight with a note and reads it back by conversation', async () => {
    const d = await makeDevice();
    const { annotation, note } = await createAnnotation(d, {
      identity: identity(), messageId: 'msg-1', messageRole: 'assistant', color: 'green', anchor: anchorFor(MESSAGE_TEXT, 'memory safety'), note: 'key idea',
    });
    expect(annotation.conversationId).toBe(`chatgpt:${identity().externalId}`);
    expect(note?.body).toBe('key idea');
    const bundle = await getConversationBundle(d, annotation.conversationId);
    expect(bundle.conversation?.title).toBe('Rust ownership deep dive');
    expect(bundle.annotations).toHaveLength(1);
    expect(bundle.notes.map((n) => n.kind)).toEqual(['highlight']);
    d.close();
  });

  it('maps project and direct navigation of the same conversation to ONE record', async () => {
    const d = await makeDevice();
    await createAnnotation(d, { identity: identity({ url: `https://chatgpt.com/g/${PROJECT}-x/c/${identity().externalId}`, projectId: PROJECT, projectName: 'Thesis' }), messageId: 'm', messageRole: 'user', color: 'yellow', anchor: anchorFor(MESSAGE_TEXT, 'Borrowing') });
    await toggleBookmark(d, { identity: identity({ title: '' }), messageId: 'm', messageRole: 'user', excerpt: 'x' });
    const convs = await d.db.conversations.toArray();
    expect(convs).toHaveLength(1);
    expect(convs[0]!.projectId).toBe(PROJECT); // project context kept; empty title did not erase the known one
    expect(convs[0]!.title).toBe('Rust ownership deep dive');
    d.close();
  });

  it('prevents duplicate highlights for the same selection', async () => {
    const d = await makeDevice();
    const input = { identity: identity(), messageId: 'm', messageRole: 'assistant' as const, color: 'yellow' as const, anchor: anchorFor(MESSAGE_TEXT, 'Ownership') };
    const a = await createAnnotation(d, input);
    const b = await createAnnotation(d, { ...input, color: 'blue' });
    expect(b.annotation.id).toBe(a.annotation.id);
    expect(b.annotation.color).toBe('blue');
    expect(await d.db.annotations.count()).toBe(1);
    d.close();
  });

  it('updates, re-anchors and deletes with tombstones (cascading highlight notes)', async () => {
    const d = await makeDevice();
    const { annotation } = await createAnnotation(d, { identity: identity(), messageId: 'm', messageRole: 'assistant', color: 'yellow', anchor: anchorFor(MESSAGE_TEXT, 'Ownership'), note: 'n' });
    d.tick();
    const recolored = await setAnnotationColor(d, annotation.id, 'purple');
    expect(recolored.version).toBe(2);
    const re = await reanchorAnnotation(d, annotation.id, 'm2', anchorFor(MESSAGE_TEXT, 'garbage collector'));
    expect(re.messageId).toBe('m2');
    expect(re.version).toBe(3);
    await deleteAnnotation(d, annotation.id);
    const stored = await d.db.annotations.get(annotation.id);
    expect(stored?.deleted).toBe(1);
    expect(stored?.anchor.exact).toBe(''); // deleted text does not linger
    const notes = await d.db.notes.toArray();
    expect(notes.every((n) => n.deleted === 1)).toBe(true);
    expect((await getConversationBundle(d, annotation.conversationId)).annotations).toHaveLength(0);
    await expect(setAnnotationColor(d, annotation.id, 'blue')).rejects.toThrow(/not found/i);
    d.close();
  });

  it('supports message notes (upsert), conversation notes and highlight notes independently', async () => {
    const d = await makeDevice();
    const { annotation } = await createAnnotation(d, { identity: identity(), messageId: 'm', messageRole: 'assistant', color: 'yellow', anchor: anchorFor(MESSAGE_TEXT, 'Ownership') });
    const hn = await setHighlightNote(d, annotation.id, 'highlight note');
    const mn1 = await setMessageNote(d, identity(), 'm', 'message note');
    const mn2 = await setMessageNote(d, identity(), 'm', 'message note v2');
    expect(mn2!.id).toBe(mn1!.id);
    const cn = await addConversationNote(d, identity(), 'conversation note');
    await updateNote(d, cn.id, 'conversation note edited');
    const bundle = await getConversationBundle(d, annotation.conversationId);
    expect(bundle.notes.map((n) => [n.kind, n.body]).sort()).toEqual([
      ['conversation', 'conversation note edited'], ['highlight', 'highlight note'], ['message', 'message note v2'],
    ]);
    expect(await setHighlightNote(d, annotation.id, '   ')).toBeNull(); // empty body removes
    expect((await d.db.notes.get(hn!.id))!.deleted).toBe(1);
    d.close();
  });

  it('toggles bookmarks and revives the tombstone instead of duplicating', async () => {
    const d = await makeDevice();
    const b1 = await toggleBookmark(d, { identity: identity(), messageId: 'm', messageRole: 'assistant', excerpt: 'Some long message text' });
    await setBookmarkLabel(d, b1!.id, 'Important');
    expect(await toggleBookmark(d, { identity: identity(), messageId: 'm', messageRole: 'assistant', excerpt: '' })).toBeNull();
    const b2 = await toggleBookmark(d, { identity: identity(), messageId: 'm', messageRole: 'assistant', excerpt: 'Some long message text' });
    expect(b2!.id).toBe(b1!.id);
    expect(b2!.deleted).toBe(0);
    expect(await d.db.bookmarks.count()).toBe(1);
    d.close();
  });

  it('records restore status as local-only state (no version bump)', async () => {
    const d = await makeDevice();
    const { annotation } = await createAnnotation(d, { identity: identity(), messageId: 'm', messageRole: 'assistant', color: 'yellow', anchor: anchorFor(MESSAGE_TEXT, 'Ownership') });
    expect(await reportRestore(d, [{ id: annotation.id, status: 'orphaned' }])).toBe(1);
    const stored = await d.db.annotations.get(annotation.id);
    expect(stored!.restoreStatus).toBe('orphaned');
    expect(stored!.version).toBe(annotation.version);
    expect(stored!.rev).toBe(annotation.rev);
    expect((await getStats(d)).orphaned).toBe(1);
    d.close();
  });

  it('touch only updates known conversations (browsing alone stores nothing)', async () => {
    const d = await makeDevice();
    expect(await touchConversation(d, identity())).toBeNull();
    expect(await d.db.conversations.count()).toBe(0);
    await addConversationNote(d, identity(), 'x');
    d.tick(5000);
    const touched = await touchConversation(d, identity({ title: 'Renamed' }));
    expect(touched!.title).toBe('Renamed');
    expect(touched!.lastAccessedAt).toBeGreaterThan(touched!.createdAt);
    d.close();
  });

  it('deletes all GLYPH data of a conversation and lists summaries', async () => {
    const d = await makeDevice();
    await createAnnotation(d, { identity: identity(), messageId: 'm', messageRole: 'assistant', color: 'yellow', anchor: anchorFor(MESSAGE_TEXT, 'Ownership') });
    await toggleBookmark(d, { identity: identity(), messageId: 'm', messageRole: 'assistant', excerpt: 'x' });
    const [summary] = await listConversations(d);
    expect(summary).toMatchObject({ highlights: 1, bookmarks: 1, notes: 0 });
    expect(await deleteConversationData(d, summary!.id)).toBe(2);
    expect(await listConversations(d)).toHaveLength(0);
    expect(await d.db.changeLogs.where('action').equals('delete').count()).toBe(3);
    d.close();
  });
});
