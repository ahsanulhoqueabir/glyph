import { describe, expect, it } from 'vitest';
import { createAnchor, normalizeWithMap, resolveAnchor, strictLocate, trimOffsets } from '@/core/anchor-engine/anchor';
import { anchorFor, MESSAGE_TEXT } from '../helpers';

describe('anchor creation', () => {
  it('captures exact text, context and fingerprint', () => {
    const a = anchorFor(MESSAGE_TEXT, 'memory safety');
    expect(a.exact).toBe('memory safety');
    expect(MESSAGE_TEXT.endsWith(a.suffix) || MESSAGE_TEXT.includes(a.suffix)).toBe(true);
    expect(a.prefix.endsWith('It enables ')).toBe(true);
    expect(a.messageTextLength).toBe(MESSAGE_TEXT.length);
    expect(a.messageFingerprint).toMatch(/^[0-9a-f]+$/);
  });

  it('trims surrounding whitespace and rejects blank selections', () => {
    expect(trimOffsets('  abc  ', 0, 7)).toEqual({ start: 2, end: 5 });
    expect(createAnchor('   ', 0, 3)).toBeNull();
  });
});

describe('anchor resolution', () => {
  it('fast-paths unchanged text', () => {
    const a = anchorFor(MESSAGE_TEXT, 'garbage collector');
    const m = resolveAnchor(MESSAGE_TEXT, a);
    expect(m).toMatchObject({ ok: true, method: 'exact-position', start: a.start, end: a.end });
  });

  it('finds text that moved because content was inserted before it', () => {
    const a = anchorFor(MESSAGE_TEXT, 'garbage collector');
    const changed = 'Intro paragraph added later. ' + MESSAGE_TEXT;
    const m = resolveAnchor(changed, a);
    expect(m.ok).toBe(true);
    if (m.ok) expect(changed.slice(m.start, m.end)).toBe('garbage collector');
  });

  it('disambiguates repeated text by context', () => {
    const text = 'The cat sat on the mat. Later, the dog sat on the porch. Finally the bird sat on the wire.';
    const a = anchorFor(text, 'sat on the', text.indexOf('dog'));
    const shifted = 'Preface. ' + text;
    const m = resolveAnchor(shifted, a);
    expect(m.ok).toBe(true);
    if (m.ok) {
      expect(shifted.slice(m.start, m.end)).toBe('sat on the');
      expect(shifted.slice(m.start - 4, m.start)).toBe('dog ');
    }
  });

  it('refuses to guess between identical candidates when the message changed', () => {
    const X = 'Same sentence here. ';
    const a = anchorFor(X + X, 'Same sentence', X.length); // second copy
    // A copy is inserted: copies 2 and 3 now have identical context.
    const m = resolveAnchor(X + X + X, a);
    expect(m).toEqual({ ok: false, reason: 'ambiguous' });
  });

  it('uses position for identical candidates only when the text is byte-identical', () => {
    const X = 'Same sentence here. ';
    const a = anchorFor(X + X + X, 'Same sentence', X.length * 2);
    const m = resolveAnchor(X + X + X, a);
    expect(m).toMatchObject({ ok: true, start: X.length * 2 });
  });

  it('marks deleted text as not found (→ orphaned)', () => {
    const a = anchorFor(MESSAGE_TEXT, 'garbage collector');
    const m = resolveAnchor(MESSAGE_TEXT.replace('garbage collector', 'GC runtime'), a);
    expect(m).toEqual({ ok: false, reason: 'not-found' });
  });

  it('rejects a short match whose context no longer agrees', () => {
    const a = anchorFor('alpha beta gamma delta epsilon', 'beta');
    const m = resolveAnchor('completely different words here and beta elsewhere entirely', a);
    expect(m.ok).toBe(false);
  });

  it('tolerates whitespace differences between renders', () => {
    const text = 'First line of code\n    indented line here\nlast line';
    const a = anchorFor(text, 'indented line here');
    const rerendered = 'First line of code\n\tindented   line here\nlast line';
    const m = resolveAnchor(rerendered, a);
    expect(m.ok).toBe(true);
    if (m.ok) expect(rerendered.slice(m.start, m.end).replace(/\s+/g, ' ')).toBe('indented line here');
  });

  it('maps normalized offsets back to the original string', () => {
    const { norm, map } = normalizeWithMap('a  b\n\nc');
    expect(norm).toBe('a b c');
    expect(map[2]).toBe(3);
  });

  it('strictLocate accepts only a unique near-perfect match', () => {
    const a = anchorFor(MESSAGE_TEXT, 'Borrowing lets you');
    expect(strictLocate(MESSAGE_TEXT, a)).toEqual({ start: a.start, end: a.end });
    expect(strictLocate('Borrowing lets you', a)).toBeNull();
  });
});
