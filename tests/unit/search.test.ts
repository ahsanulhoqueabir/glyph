import { describe, expect, it } from 'vitest';
import { search, tokenize } from '@/core/search-engine';
import { createRecord, tombstone } from '@/core/sync/records';
import type { Annotation, Bookmark, Conversation, Note } from '@/shared/types/models';
import { anchorFor, MESSAGE_TEXT } from '../helpers';

const conv = (id: string, title: string, platform: Conversation['platform'] = 'chatgpt'): Conversation =>
  createRecord<Conversation>('conversation', `${platform}:${id}`, { platform, externalId: id, title, url: '', projectId: null, projectName: 'Thesis', lastAccessedAt: 0 }, 'd', 1);
const ann = (id: string, cid: string, needle: string, color: Annotation['color'] = 'yellow'): Annotation =>
  createRecord<Annotation>('annotation', id, { conversationId: cid, messageId: 'm', messageRole: 'assistant', color, anchor: anchorFor(MESSAGE_TEXT, needle), restoreStatus: 'anchored', restoreCheckedAt: null }, 'd', 2);
const note = (id: string, cid: string, body: string, kind: Note['kind'] = 'conversation', annotationId: string | null = null): Note =>
  createRecord<Note>('note', id, { conversationId: cid, kind, annotationId, messageId: null, body }, 'd', 3);

const corpus = () => {
  const c1 = conv('c1', 'Rust ownership');
  const c2 = conv('c2', 'Gardening tips', 'claude');
  return {
    conversations: [c1, c2],
    annotations: [ann('a1', c1.id, 'memory safety', 'green'), ann('a2', c1.id, 'garbage collector', 'pink'), tombstone('annotation', ann('a3', c1.id, 'Borrowing'), 'd', 9)],
    notes: [note('n1', c1.id, 'Remember the borrow checker rules'), note('n2', c1.id, 'safety is about invariants', 'highlight', 'a1')],
    bookmarks: [createRecord<Bookmark>('bookmark', 'b1', { conversationId: c2.id, messageId: 'm2', messageRole: 'assistant', label: 'Tomatoes', excerpt: 'Plant tomatoes after frost' }, 'd', 4)],
  };
};

describe('search engine', () => {
  it('tokenizes case-insensitively', () => expect(tokenize('  Memory  SAFETY ')).toEqual(['memory', 'safety']));

  it('finds highlights by text and by their attached note', () => {
    const r = search(corpus(), { text: 'invariants' });
    expect(r.map((x) => x.id)).toEqual(['a1']);
    expect(r[0]!.detail).toBe('safety is about invariants');
  });

  it('requires all terms and excludes tombstones', () => {
    expect(search(corpus(), { text: 'borrowing' }).map((x) => x.id)).toEqual([]);
    expect(search(corpus(), { text: 'borrow checker' }).map((x) => x.id)).toEqual(['n1']);
  });

  it('filters by color, type and platform', () => {
    expect(search(corpus(), { text: '', colors: ['pink'] }).map((x) => x.id)).toEqual(['a2']);
    expect(search(corpus(), { text: '', types: ['bookmark'] }).map((x) => x.id)).toEqual(['b1']);
    expect(search(corpus(), { text: '', platform: 'claude' }).map((x) => x.id)).toEqual(['b1']);
  });

  it('matches conversation titles', () => {
    const r = search(corpus(), { text: 'gardening', types: ['conversation'] });
    expect(r[0]).toMatchObject({ type: 'conversation', id: 'claude:c2' });
  });
});
