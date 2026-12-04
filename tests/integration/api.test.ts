import { describe, expect, it } from 'vitest';
import { affectedConversations, dispatch } from '@/services/api';
import { anchorFor, identity, makeDevice, MESSAGE_TEXT } from '../helpers';

describe('API dispatch', () => {
  it('validates input and returns structured errors instead of throwing', async () => {
    const d = await makeDevice();
    expect(await dispatch(d, 'nope.method', {})).toMatchObject({ ok: false, error: { code: 'unsupported' } });
    const bad = await dispatch(d, 'annotation.create', { identity: identity(), messageId: 'm', messageRole: 'assistant', color: 'red', anchor: anchorFor(MESSAGE_TEXT, 'Ownership') });
    expect(bad).toMatchObject({ ok: false, error: { code: 'invalid' } });
    const missing = await dispatch(d, 'note.update', { id: 'does-not-exist', body: 'x' });
    expect(missing).toMatchObject({ ok: false, error: { code: 'not-found' } });
    const badBackup = await dispatch(d, 'import.preview', { backup: { format: 'glyph-backup', schemaVersion: 1 } });
    expect(badBackup).toMatchObject({ ok: false, error: { code: 'invalid-backup' } });
    d.close();
  });

  it('runs a full create → search → stats round trip', async () => {
    const d = await makeDevice();
    const created = await dispatch(d, 'annotation.create', { identity: identity(), messageId: 'm', messageRole: 'assistant', color: 'yellow', anchor: anchorFor(MESSAGE_TEXT, 'garbage collector'), note: 'GC-free' });
    expect(created.ok).toBe(true);
    const found = await dispatch(d, 'search.query', { text: 'gc-free' });
    expect(found.ok && (found.result as unknown[]).length).toBe(1);
    const stats = await dispatch(d, 'stats.get', {});
    expect(stats).toMatchObject({ ok: true, result: { highlights: 1, notes: 1, conversations: 1 } });
    expect(affectedConversations('annotation.create', { identity: identity() }, null)).toEqual([`chatgpt:${identity().externalId}`]);
    d.close();
  });
});
