import { COLOR_FILLS } from '@/shared/constants';
import type { HighlightColor } from '@/shared/types/models';
import { HIGHLIGHT_COLORS } from '@/shared/types/models';

export interface RenderEntry { id: string; range: Range; color: HighlightColor; hasNote: boolean }

export interface HighlightRenderer {
  readonly kind: 'custom-highlight-api' | 'overlay';
  render(entries: RenderEntry[]): void;
  focus(range: Range | null): void;
  /** Recompute geometry (overlay mode only). */
  reposition(): void;
  destroy(): void;
}

const NOTE_KEY = 'glyph-has-note';
const FOCUS_KEY = 'glyph-focus';

interface HighlightRegistry { set(k: string, v: unknown): void; delete(k: string): boolean }
interface HighlightCtor { new (...ranges: Range[]): { priority: number } }

export function supportsHighlightApi(win: Window = window): boolean {
  const w = win as unknown as { CSS?: { highlights?: unknown }; Highlight?: unknown };
  return !!w.CSS?.highlights && typeof w.Highlight === 'function';
}

/**
 * Non-destructive rendering via the CSS Custom Highlight API: the page DOM
 * is never modified; ranges are painted by the browser.
 */
export class CustomHighlightRenderer implements HighlightRenderer {
  readonly kind = 'custom-highlight-api' as const;
  private style: HTMLStyleElement;
  private registry: HighlightRegistry;
  private Ctor: HighlightCtor;

  constructor(private readonly doc: Document) {
    const w = doc.defaultView as unknown as { CSS: { highlights: HighlightRegistry }; Highlight: HighlightCtor };
    this.registry = w.CSS.highlights;
    this.Ctor = w.Highlight;
    this.style = doc.createElement('style');
    this.style.setAttribute('data-glyph-ui', '');
    this.style.textContent = [
      ...HIGHLIGHT_COLORS.map((c) => `::highlight(glyph-${c}) { background-color: ${COLOR_FILLS[c]}; }`),
      `::highlight(${NOTE_KEY}) { text-decoration: underline dotted rgba(120,120,120,.9); text-underline-offset: 3px; text-decoration-thickness: 1.5px; }`,
      `::highlight(${FOCUS_KEY}) { background-color: rgba(255, 109, 51, 0.35); }`,
    ].join('\n');
    (doc.head ?? doc.documentElement).appendChild(this.style);
  }

  render(entries: RenderEntry[]): void {
    for (const color of HIGHLIGHT_COLORS) {
      const ranges = entries.filter((e) => e.color === color).map((e) => e.range);
      if (ranges.length) this.registry.set(`glyph-${color}`, new this.Ctor(...ranges));
      else this.registry.delete(`glyph-${color}`);
    }
    const noted = entries.filter((e) => e.hasNote).map((e) => e.range);
    if (noted.length) this.registry.set(NOTE_KEY, new this.Ctor(...noted));
    else this.registry.delete(NOTE_KEY);
  }

  focus(range: Range | null): void {
    if (!range) { this.registry.delete(FOCUS_KEY); return; }
    const h = new this.Ctor(range);
    h.priority = 10;
    this.registry.set(FOCUS_KEY, h);
  }

  reposition(): void { /* browser-painted; nothing to do */ }

  destroy(): void {
    for (const c of HIGHLIGHT_COLORS) this.registry.delete(`glyph-${c}`);
    this.registry.delete(NOTE_KEY);
    this.registry.delete(FOCUS_KEY);
    this.style.remove();
  }
}

/**
 * Fallback for browsers without the Highlight API: absolutely-positioned,
 * pointer-transparent rectangles in GLYPH's own overlay layer. Still never
 * modifies the page's DOM.
 */
export class OverlayRenderer implements HighlightRenderer {
  readonly kind = 'overlay' as const;
  private layer: HTMLDivElement;
  private entries: RenderEntry[] = [];
  private focused: Range | null = null;

  constructor(container: ShadowRoot | HTMLElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'glyph-overlay-layer';
    this.layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483000;';
    container.appendChild(this.layer);
  }

  render(entries: RenderEntry[]): void { this.entries = entries; this.reposition(); }
  focus(range: Range | null): void { this.focused = range; this.reposition(); }

  reposition(): void {
    const frag = document.createDocumentFragment();
    const draw = (range: Range, fill: string, underline: boolean) => {
      for (const r of Array.from(range.getClientRects())) {
        if (r.width < 1 || r.bottom < 0 || r.top > innerHeight) continue;
        const d = document.createElement('div');
        d.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;background:${fill};border-radius:2px;mix-blend-mode:multiply;${underline ? 'border-bottom:1.5px dotted rgba(120,120,120,.9);' : ''}`;
        frag.appendChild(d);
      }
    };
    for (const e of this.entries) draw(e.range, COLOR_FILLS[e.color], e.hasNote);
    if (this.focused) draw(this.focused, 'rgba(255,109,51,.35)', false);
    this.layer.replaceChildren(frag);
  }

  destroy(): void { this.layer.remove(); this.entries = []; }
}
