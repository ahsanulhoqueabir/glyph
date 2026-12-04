import { COLOR_LABELS } from '@/shared/constants';
import type { HighlightColor } from '@/shared/types/models';
import { HIGHLIGHT_COLORS } from '@/shared/types/models';
import { h, icon, iconButton } from './dom';
import { UI_CSS } from './styles';
// Inlined as a data URL at build time: no web_accessible_resources needed.
import brandMark from '@/shared/brand/glyph-mark-32.png?inline';

export interface Rect { left: number; top: number; right: number; bottom: number; width: number; height: number }

interface ToolbarOptions {
  mode: 'create' | 'edit';
  color?: HighlightColor;
  hasNote?: boolean;
  onColor: (c: HighlightColor) => void;
  onNote: () => void;
  onCopy?: () => void;
  onDelete?: () => void;
}

interface EditorOptions {
  title: string;
  quote?: string;
  value: string;
  placeholder: string;
  onSave: (body: string) => void | Promise<void>;
  onDelete?: () => void | Promise<void>;
}

interface PillOptions {
  bookmarked: boolean;
  hasNote: boolean;
  onBookmark: () => void;
  onNote: () => void;
}

/**
 * All of GLYPH's in-page UI lives in one closed-off shadow root attached to
 * <html>, outside the platform's React tree. Nothing is inserted into the
 * conversation DOM.
 */
export class GlyphUi {
  readonly host: HTMLElement;
  readonly shadow: ShadowRoot;
  private root: HTMLDivElement;
  private toolbar: HTMLDivElement | null = null;
  private editor: HTMLDivElement | null = null;
  private editorDirty = false;
  private pill: HTMLDivElement | null = null;
  private markers: HTMLDivElement;
  private toastEl: HTMLDivElement | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private pillHover = false;
  private brandUrl: string;

  constructor(doc: Document = document) {
    this.host = doc.createElement('glyph-root');
    this.host.setAttribute('data-glyph-ui', '');
    this.shadow = this.host.attachShadow({ mode: 'open' });
    const style = doc.createElement('style');
    style.textContent = UI_CSS;
    this.root = h('div', { class: 'root' });
    this.markers = h('div', { class: 'markers' });
    this.root.append(this.markers);
    this.shadow.append(style, this.root);
    doc.documentElement.appendChild(this.host);
    this.brandUrl = brandMark;
    this.syncTheme();
  }

  get container(): ShadowRoot { return this.shadow; }

  syncTheme(): void {
    const html = document.documentElement;
    const dark = html.classList.contains('dark') || (!html.classList.contains('light') && matchMedia('(prefers-color-scheme: dark)').matches);
    this.root.dataset.theme = dark ? 'dark' : 'light';
  }

  /** True if the event originated inside GLYPH UI. */
  owns(e: Event): boolean {
    return e.composedPath().includes(this.host);
  }

  get editorOpen(): boolean { return !!this.editor; }

  private place(el: HTMLElement, rect: Rect, prefer: 'above' | 'below' = 'above', gap = 8): void {
    el.style.left = '0px';
    el.style.top = '0px';
    el.style.visibility = 'hidden';
    this.root.append(el);
    const w = el.offsetWidth;
    const hgt = el.offsetHeight;
    const vw = innerWidth;
    const vh = innerHeight;
    let top = prefer === 'above' ? rect.top - hgt - gap : rect.bottom + gap;
    if (prefer === 'above' && top < 8) top = rect.bottom + gap;
    if (prefer === 'below' && top + hgt > vh - 8) top = rect.top - hgt - gap;
    let left = rect.left + rect.width / 2 - w / 2;
    left = Math.max(8, Math.min(left, vw - w - 8));
    top = Math.max(8, Math.min(top, vh - hgt - 8));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
    el.style.visibility = '';
  }

  // ---------------------------------------------------------------- toolbar
  showToolbar(rect: Rect, opts: ToolbarOptions): void {
    this.hideToolbar();
    this.syncTheme();
    const bar = h('div', { class: 'surface toolbar', role: 'toolbar', 'aria-label': 'GLYPH highlight toolbar', 'data-glyph-toolbar': opts.mode });
    if (this.brandUrl) bar.append(h('img', { class: 'brand', src: this.brandUrl, alt: '' }));
    for (const c of HIGHLIGHT_COLORS) {
      const b = h('button', {
        class: 'swatch', type: 'button', 'data-color': c, title: `${COLOR_LABELS[c]} highlight`, 'aria-label': `${COLOR_LABELS[c]} highlight`,
        'aria-pressed': opts.mode === 'edit' && opts.color === c ? 'true' : 'false',
      }, h('i'));
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => opts.onColor(c));
      bar.append(b);
    }
    bar.append(h('span', { class: 'sep' }));
    const note = iconButton('note', opts.hasNote ? 'Edit note' : 'Add note', { 'data-action': 'note' });
    note.append(h('span', { class: 'label' }, opts.hasNote ? 'Note' : 'Note'));
    if (opts.hasNote) note.classList.add('dot');
    note.addEventListener('click', () => opts.onNote());
    bar.append(note);
    if (opts.onCopy) {
      const copy = iconButton('copy', 'Copy text', { 'data-action': 'copy' });
      copy.addEventListener('click', () => opts.onCopy!());
      bar.append(copy);
    }
    if (opts.onDelete) {
      const del = iconButton('trash', 'Remove highlight', { 'data-action': 'delete' });
      del.classList.add('danger');
      del.addEventListener('click', () => opts.onDelete!());
      bar.append(del);
    }
    bar.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.hideToolbar(); });
    this.toolbar = bar;
    this.place(bar, rect, 'above');
  }

  moveToolbar(rect: Rect): void {
    if (this.toolbar) this.place(this.toolbar, rect, 'above');
  }

  hideToolbar(): void {
    this.toolbar?.remove();
    this.toolbar = null;
  }

  get toolbarVisible(): boolean { return !!this.toolbar; }

  // ----------------------------------------------------------------- editor
  openEditor(rect: Rect, opts: EditorOptions): void {
    this.closeEditor();
    this.hideToolbar();
    this.syncTheme();
    const ta = h('textarea', { placeholder: opts.placeholder, 'aria-label': opts.title, maxlength: 20000 }) as HTMLTextAreaElement;
    ta.value = opts.value;
    this.editorDirty = false;
    ta.addEventListener('input', () => { this.editorDirty = ta.value !== opts.value; });
    const save = h('button', { class: 'btn primary', type: 'button', 'data-action': 'save' }, 'Save');
    const cancel = h('button', { class: 'btn', type: 'button', 'data-action': 'cancel' }, 'Cancel');
    const left = h('div', { class: 'row' });
    if (opts.onDelete) {
      const del = iconButton('trash', 'Delete note', { 'data-action': 'delete-note' });
      del.classList.add('danger');
      del.addEventListener('click', async () => { await opts.onDelete!(); this.closeEditor(); });
      left.append(del);
    } else left.append(h('span', { class: 'hint' }, '⌘/Ctrl + Enter to save'));
    const box = h('div', { class: 'surface editor', role: 'dialog', 'aria-label': opts.title, 'data-glyph-editor': '' },
      h('div', { class: 'title' }, icon('note', 13), opts.title),
      opts.quote ? h('div', { class: 'quote' }, opts.quote) : null,
      ta,
      h('div', { class: 'row' }, left, h('div', { class: 'row' }, cancel, save)),
    );
    let saving = false;
    const doSave = async () => {
      if (saving) return;
      saving = true;
      try { await opts.onSave(ta.value); this.closeEditor(); } finally { saving = false; }
    };
    save.addEventListener('click', doSave);
    cancel.addEventListener('click', () => this.closeEditor());
    ta.addEventListener('keydown', (e) => {
      e.stopPropagation(); // keep the platform's shortcuts from firing while typing
      if (e.key === 'Escape') { e.preventDefault(); this.closeEditor(); }
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void doSave(); }
    });
    ta.addEventListener('keyup', (e) => e.stopPropagation());
    ta.addEventListener('keypress', (e) => e.stopPropagation());
    this.editor = box;
    this.place(box, rect, 'below');
    setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 0);
  }

  closeEditor(): void {
    this.editor?.remove();
    this.editor = null;
    this.editorDirty = false;
  }

  /** Close on outside click only when nothing was typed (never lose a draft). */
  closeEditorIfPristine(): void {
    if (this.editor && !this.editorDirty) this.closeEditor();
  }

  // ------------------------------------------------------------ message pill
  showPill(messageRect: Rect, opts: PillOptions): void {
    this.syncTheme();
    this.pill?.remove();
    const bm = iconButton(opts.bookmarked ? 'bookmarkFilled' : 'bookmark', opts.bookmarked ? 'Remove bookmark' : 'Bookmark message', {
      'aria-pressed': opts.bookmarked ? 'true' : 'false', 'data-action': 'bookmark',
    });
    bm.addEventListener('click', () => opts.onBookmark());
    const nt = iconButton('message', opts.hasNote ? 'Edit message note' : 'Add message note', { 'data-action': 'message-note' });
    if (opts.hasNote) nt.classList.add('dot');
    nt.addEventListener('click', () => opts.onNote());
    const pill = h('div', { class: 'surface pill', 'data-glyph-pill': '' }, bm, nt);
    pill.addEventListener('mouseenter', () => { this.pillHover = true; });
    pill.addEventListener('mouseleave', () => { this.pillHover = false; });
    pill.style.visibility = 'hidden';
    this.root.append(pill);
    const pw = pill.offsetWidth || 36;
    const gutter = messageRect.left - pw - 10;
    const left = gutter >= 4 ? gutter : Math.min(innerWidth - pw - 6, messageRect.right - pw - 4);
    const top = Math.max(6, Math.min(messageRect.top + 2, innerHeight - pill.offsetHeight - 6));
    pill.style.left = `${Math.round(left)}px`;
    pill.style.top = `${Math.round(top)}px`;
    pill.style.visibility = '';
    this.pill = pill;
  }

  get pillHovered(): boolean { return this.pillHover; }

  hidePill(): void {
    this.pill?.remove();
    this.pill = null;
    this.pillHover = false;
  }

  // ---------------------------------------------------- bookmark markers
  setMarkers(rects: Rect[]): void {
    const frag = document.createDocumentFragment();
    for (const r of rects) {
      if (r.bottom < 0 || r.top > innerHeight) continue;
      const m = h('div', { class: 'marker' });
      m.style.left = `${Math.max(2, r.left - 8)}px`;
      m.style.top = `${r.top}px`;
      m.style.height = `${Math.max(12, Math.min(r.height, 44))}px`;
      frag.append(m);
    }
    this.markers.replaceChildren(frag);
  }

  // ------------------------------------------------------------------ toast
  toast(message: string, kind: 'info' | 'error' = 'info'): void {
    this.toastEl?.remove();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.syncTheme();
    const t = h('div', { class: `surface toast ${kind === 'error' ? 'error' : ''}`, role: 'status' }, icon(kind === 'error' ? 'alert' : 'check', 14), message);
    this.root.append(t);
    this.toastEl = t;
    this.toastTimer = setTimeout(() => { t.remove(); if (this.toastEl === t) this.toastEl = null; }, 2600);
  }

  destroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.host.remove();
  }
}
