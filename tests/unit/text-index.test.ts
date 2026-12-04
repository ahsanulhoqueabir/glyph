import { describe, expect, it } from 'vitest';
import { buildTextIndex, offsetsToRange, rangeToOffsets } from '@/core/anchor-engine/text-index';

function fixture(html: string): HTMLElement {
  document.body.innerHTML = `<div id="root">${html}</div>`;
  return document.getElementById('root')!;
}

describe('text index', () => {
  it('concatenates text nodes in document order and skips rejected elements', () => {
    const root = fixture('<p>Hello <strong>bold</strong> world</p><pre><div class="hdr">python<button>Copy code</button></div><code>x = 1</code></pre>');
    const idx = buildTextIndex(root, (el) => el.tagName === 'BUTTON');
    expect(idx.text).toBe('Hello bold worldpythonx = 1');
  });

  it('maps a DOM range spanning elements to offsets and back', () => {
    const root = fixture('<p>Hello <strong>bold</strong> world</p>');
    const idx = buildTextIndex(root);
    const strong = root.querySelector('strong')!.firstChild!;
    const last = root.querySelector('p')!.lastChild!;
    const range = document.createRange();
    range.setStart(strong, 1);
    range.setEnd(last, 3);
    const off = rangeToOffsets(idx, range)!;
    expect(idx.text.slice(off.start, off.end)).toBe('old wo');
    const back = offsetsToRange(idx, off.start, off.end)!;
    expect(back.toString()).toBe('old wo');
  });

  it('handles element-boundary ranges (e.g. triple-click selections)', () => {
    const root = fixture('<p>First para</p><p>Second para</p>');
    const idx = buildTextIndex(root);
    const range = document.createRange();
    range.setStart(root, 1); // before second <p>
    range.setEnd(root, 2);
    const off = rangeToOffsets(idx, range)!;
    expect(idx.text.slice(off.start, off.end)).toBe('Second para');
  });

  it('clips ranges that extend outside the root', () => {
    document.body.innerHTML = '<p id="out">outside</p><div id="root"><p>inside text</p></div>';
    const root = document.getElementById('root')!;
    const idx = buildTextIndex(root);
    const range = document.createRange();
    range.setStart(document.getElementById('out')!.firstChild!, 2);
    range.setEnd(root.querySelector('p')!.firstChild!, 6);
    const off = rangeToOffsets(idx, range)!;
    expect(idx.text.slice(off.start, off.end)).toBe('inside');
  });

  it('rejects invalid offsets', () => {
    const idx = buildTextIndex(fixture('<p>abc</p>'));
    expect(offsetsToRange(idx, 2, 2)).toBeNull();
    expect(offsetsToRange(idx, 0, 99)).toBeNull();
  });
});
