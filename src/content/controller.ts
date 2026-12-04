import { messageSource, type MessageInfo, type PlatformAdapter } from '@/adapters/base.adapter';
import { anchorFromRange, notesByAnnotation } from '@/core/annotation-engine';
import { identityKey } from '@/core/conversation-identity';
import { RestorationEngine, type RestoreOutcome } from '@/core/restoration-engine';
import type { ConversationBundle } from '@/services/query.service';
import { DEFAULT_SETTINGS } from '@/shared/constants';
import { api } from '@/shared/messaging/client';
import { EVENT_CHANNEL, RpcError, TAB_CHANNEL, type GlyphEvent, type TabContext, type TabRequest } from '@/shared/messaging/protocol';
import type { ConversationIdentity } from '@/shared/types/identity';
import type { Annotation, GlyphSettings, HighlightColor, RestoreStatus } from '@/shared/types/models';
import { debounce } from '@/shared/utils/debounce';
import { truncate } from '@/shared/utils/text';
import { CustomHighlightRenderer, OverlayRenderer, supportsHighlightApi, type HighlightRenderer } from './highlighting/renderer';
import { watchMessages } from './observers/mutations';
import { watchNavigation } from './observers/navigation';
import { currentMessageSelection, selectionSpansMessages } from './selection/selection';
import { GlyphUi, type Rect } from './ui/glyph-ui';

interface Rendered { range: Range; messageId: string }

function rectOf(r: Range | Element): Rect {
  const b = r.getBoundingClientRect();
  return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height };
}

function pointInRange(range: Range, x: number, y: number): boolean {
  for (const r of Array.from(range.getClientRects())) {
    if (x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1) return true;
  }
  return false;
}

/**
 * Per-tab orchestrator: identity → load bundle → restore → render, plus the
 * selection toolbar, message actions and side-panel requests. Holds no
 * persistent state of its own; IndexedDB (via the background) is the source
 * of truth.
 */
export class GlyphController {
  private ui!: GlyphUi;
  private renderer!: HighlightRenderer;
  private readonly engine: RestorationEngine;
  private identity: ConversationIdentity | null = null;
  private conversationId: string | null = null;
  private bundle: ConversationBundle | null = null;
  private rendered = new Map<string, Rendered>();
  private statuses = new Map<string, RestoreStatus>();
  private reported = new Map<string, RestoreStatus>();
  private settings: GlyphSettings = DEFAULT_SETTINGS;
  private disposers: Array<() => void> = [];
  private selection: { range: Range; message: MessageInfo } | null = null;
  private activeHighlight: string | null = null;
  private hoverMessage: MessageInfo | null = null;
  private hideHoverTimer: ReturnType<typeof setTimeout> | null = null;
  private focusTimer: ReturnType<typeof setTimeout> | null = null;
  private loadSeq = 0;
  private destroyed = false;
  private frame = 0;

  constructor(private readonly adapter: PlatformAdapter, private readonly doc: Document = document) {
    this.engine = new RestorationEngine(messageSource(adapter, doc));
  }

  // ------------------------------------------------------------- lifecycle
  start(): void {
    this.ui = new GlyphUi(this.doc);
    this.renderer = supportsHighlightApi() ? new CustomHighlightRenderer(this.doc) : new OverlayRenderer(this.ui.container);
    void this.call(() => api('settings.get')).then((s) => { if (s) this.settings = s; });

    this.disposers.push(watchNavigation(() => void this.handleLocation()));
    this.disposers.push(watchMessages(this.adapter, this.doc, (changed, structural) => {
      if (!this.bundle) return;
      if (structural) this.restoreAll();
      else if (changed.size) this.restore({ messageIds: changed });
    }));

    const on = <K extends keyof DocumentEventMap>(type: K, fn: (e: DocumentEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      this.doc.addEventListener(type, fn as EventListener, opts);
      this.disposers.push(() => this.doc.removeEventListener(type, fn as EventListener, opts));
    };
    on('mousedown', (e) => this.onMouseDown(e), { capture: true });
    on('mouseup', (e) => this.onMouseUp(e));
    on('keyup', (e) => { if (e.shiftKey || e.key === 'Shift') setTimeout(() => this.evaluateSelection(), 0); });
    on('click', (e) => this.onClick(e));
    on('mousemove', (e) => this.onMouseMove(e), { passive: true });
    on('scroll', () => this.onViewportChange(), { capture: true, passive: true });
    const onResize = () => this.onViewportChange();
    window.addEventListener('resize', onResize, { passive: true });
    this.disposers.push(() => window.removeEventListener('resize', onResize));

    const onMessage = (msg: unknown, _sender: chrome.runtime.MessageSender, sendResponse: (r: unknown) => void) => {
      if (!msg || typeof msg !== 'object') return false;
      const m = msg as GlyphEvent | TabRequest;
      if (m.channel === EVENT_CHANNEL && m.type === 'data-changed') {
        if (m.conversationIds === 'all' || (this.conversationId && m.conversationIds.includes(this.conversationId))) this.reload();
        return false;
      }
      if (m.channel === TAB_CHANNEL) {
        void this.handleTabRequest(m).then(sendResponse, (e) => sendResponse({ ok: false, error: String(e?.message ?? e) }));
        return true;
      }
      return false;
    };
    chrome.runtime.onMessage.addListener(onMessage);
    this.disposers.push(() => chrome.runtime.onMessage.removeListener(onMessage));

    void this.handleLocation();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const d of this.disposers.splice(0)) { try { d(); } catch { /* ignore */ } }
    this.reload.cancel();
    this.flushReport.cancel();
    this.pushContext.cancel();
    if (this.hideHoverTimer) clearTimeout(this.hideHoverTimer);
    if (this.focusTimer) clearTimeout(this.focusTimer);
    cancelAnimationFrame(this.frame);
    this.renderer?.destroy();
    this.ui?.destroy();
    this.rendered.clear();
  }

  /** Run an API call; tear down quietly if the extension was reloaded underneath us. */
  private async call<T>(fn: () => Promise<T>, errorToast = false): Promise<T | null> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof RpcError && e.code === 'disconnected' && /context invalidated/i.test(e.message)) {
        this.destroy();
        return null;
      }
      if (errorToast && !this.destroyed) this.ui.toast(e instanceof Error ? e.message : 'Something went wrong', 'error');
      return null;
    }
  }

  // ------------------------------------------------------- identity / data
  private async handleLocation(): Promise<void> {
    const identity = this.adapter.getConversationIdentity(this.doc, new URL(location.href));
    const id = identity ? identityKey(identity) : null;
    this.identity = identity;
    if (id !== this.conversationId) {
      this.conversationId = id;
      this.bundle = null;
      this.rendered.clear();
      this.statuses.clear();
      this.reported.clear();
      this.renderer.render([]);
      this.renderer.focus(null);
      this.ui.hideToolbar();
      this.ui.closeEditor();
      this.ui.hidePill();
      this.ui.setMarkers([]);
      if (id && identity) {
        await this.loadBundle();
        void this.call(() => api('conversation.touch', { identity }));
        // Titles often render after the URL changes; refresh identity metadata once more.
        setTimeout(() => {
          if (this.conversationId !== id || this.destroyed) return;
          const fresh = this.adapter.getConversationIdentity(this.doc, new URL(location.href));
          if (fresh && identityKey(fresh) === id) { this.identity = fresh; void this.call(() => api('conversation.touch', { identity: fresh })); }
        }, 4000);
      }
    }
    this.pushContext();
  }

  private async loadBundle(): Promise<void> {
    const id = this.conversationId;
    if (!id) return;
    const seq = ++this.loadSeq;
    const bundle = await this.call(() => api('conversation.bundle', { conversationId: id }));
    if (!bundle || seq !== this.loadSeq || id !== this.conversationId) return;
    this.bundle = bundle;
    const live = new Set(bundle.annotations.map((a) => a.id));
    for (const k of [...this.rendered.keys()]) if (!live.has(k)) this.rendered.delete(k);
    for (const k of [...this.statuses.keys()]) if (!live.has(k)) this.statuses.delete(k);
    this.restoreAll();
  }

  private reload = debounce(() => void this.loadBundle(), 120);

  // ------------------------------------------------------------ restoration
  private restoreAll(): void {
    this.restore({ crossMessageFallback: true });
  }

  private restore(opts: { messageIds?: Set<string>; crossMessageFallback?: boolean }): void {
    if (!this.bundle) return;
    const outcomes = this.engine.restore(this.bundle.annotations, opts);
    this.apply(outcomes);
  }

  private apply(outcomes: RestoreOutcome[]): void {
    for (const o of outcomes) {
      this.statuses.set(o.id, o.status);
      if (o.status === 'anchored') this.rendered.set(o.id, { range: o.range, messageId: o.messageId });
      else this.rendered.delete(o.id);
    }
    this.render();
    this.flushReport();
    this.pushContext();
  }

  private render(): void {
    if (!this.bundle) return;
    const notes = notesByAnnotation(this.bundle.notes);
    const byId = new Map(this.bundle.annotations.map((a) => [a.id, a]));
    const entries = [];
    for (const [id, r] of this.rendered) {
      const a = byId.get(id);
      if (a) entries.push({ id, range: r.range, color: a.color, hasNote: notes.has(id) });
    }
    this.renderer.render(entries);
    this.updateMarkers();
  }

  /** Persist anchored/orphaned outcomes (debounced, only changes). */
  private flushReport = debounce(() => {
    const updates: { id: string; status: RestoreStatus }[] = [];
    for (const [id, status] of this.statuses) {
      if (status === 'pending') continue;
      const known = this.reported.get(id) ?? this.bundle?.annotations.find((a) => a.id === id)?.restoreStatus;
      if (known !== status) updates.push({ id, status });
      this.reported.set(id, status);
    }
    if (updates.length) void this.call(() => api('annotation.reportRestore', { updates }));
  }, 1500);

  private context(): TabContext {
    let anchored = 0, orphaned = 0, pending = 0;
    const statuses: Record<string, RestoreStatus> = {};
    for (const a of this.bundle?.annotations ?? []) {
      const s = this.statuses.get(a.id) ?? 'pending';
      statuses[a.id] = s;
      if (s === 'anchored') anchored++; else if (s === 'orphaned') orphaned++; else pending++;
    }
    return {
      supported: true,
      platform: this.adapter.id,
      platformName: this.adapter.displayName,
      identity: this.identity,
      conversationId: this.conversationId,
      restore: { anchored, orphaned, pending },
      statuses,
    };
  }

  private pushContext = debounce(() => {
    const event: GlyphEvent = { channel: EVENT_CHANNEL, type: 'context-changed', context: this.context() };
    try { chrome.runtime.sendMessage(event).catch(() => undefined); } catch { this.destroy(); }
  }, 250);

  // ------------------------------------------------------------- selection
  private onMouseDown(e: MouseEvent): void {
    if (this.ui.owns(e)) return;
    this.ui.hideToolbar();
    this.ui.closeEditorIfPristine();
    this.selection = null;
    this.activeHighlight = null;
  }

  private onMouseUp(e: MouseEvent): void {
    if (this.ui.owns(e)) return;
    setTimeout(() => this.evaluateSelection(), 0);
  }

  private evaluateSelection(): void {
    if (this.destroyed || this.ui.editorOpen || !this.identity) return;
    const sel = currentMessageSelection(this.adapter, this.doc);
    if (!sel) {
      if (selectionSpansMessages(this.adapter, this.doc)) this.ui.toast('GLYPH highlights stay within a single message');
      return;
    }
    this.selection = sel;
    this.activeHighlight = null;
    this.ui.showToolbar(rectOf(sel.range), {
      mode: 'create',
      onColor: (c) => void this.createFromSelection(c, false),
      onNote: () => void this.createFromSelection(this.settings.defaultColor, true),
    });
  }

  private async createFromSelection(color: HighlightColor, openNote: boolean): Promise<void> {
    const sel = this.selection;
    const identity = this.identity;
    if (!sel || !identity) return;
    const anchor = anchorFromRange(sel.message.contentRoot, sel.range, (el) => this.adapter.shouldSkip(el));
    if (!anchor) { this.ui.toast('Could not anchor this selection', 'error'); return; }
    const rect = rectOf(sel.range);
    this.ui.hideToolbar();
    const res = await this.call(() => api('annotation.create', {
      identity, messageId: sel.message.id, messageRole: sel.message.role, color, anchor,
    }), true);
    if (!res) return;
    this.doc.getSelection()?.removeAllRanges();
    this.selection = null;
    this.upsertLocal(res.annotation);
    this.restore({ messageIds: new Set([res.annotation.messageId]) });
    if (openNote) this.openHighlightNote(res.annotation.id, rect);
  }

  private upsertLocal(a: Annotation): void {
    if (!this.bundle) this.bundle = { conversation: null, annotations: [], notes: [], bookmarks: [] };
    const i = this.bundle.annotations.findIndex((x) => x.id === a.id);
    if (i >= 0) this.bundle.annotations[i] = a; else this.bundle.annotations.push(a);
  }

  // ------------------------------------------------- existing highlights
  /** Topmost (most recent) highlight under a viewport point, using range geometry. */
  private hitTest(x: number, y: number): string | null {
    const created = new Map(this.bundle?.annotations.map((a) => [a.id, a.createdAt]) ?? []);
    let best: string | null = null;
    for (const [id, r] of this.rendered) {
      if (!pointInRange(r.range, x, y)) continue;
      if (!best || (created.get(id) ?? 0) > (created.get(best) ?? 0)) best = id;
    }
    return best;
  }

  private onClick(e: MouseEvent): void {
    if (this.ui.owns(e) || !this.bundle) return;
    const sel = this.doc.getSelection();
    if (sel && !sel.isCollapsed) return;
    const id = this.hitTest(e.clientX, e.clientY);
    if (!id) return;
    this.showHighlightToolbar(id);
  }

  private showHighlightToolbar(id: string): void {
    const a = this.bundle?.annotations.find((x) => x.id === id);
    const r = this.rendered.get(id);
    if (!a || !r) return;
    this.activeHighlight = id;
    const hasNote = notesByAnnotation(this.bundle!.notes).has(id);
    this.ui.showToolbar(rectOf(r.range), {
      mode: 'edit',
      color: a.color,
      hasNote,
      onColor: async (c) => {
        const updated = await this.call(() => api('annotation.setColor', { id, color: c }), true);
        if (updated) { this.upsertLocal(updated); this.render(); this.showHighlightToolbar(id); }
      },
      onNote: () => this.openHighlightNote(id, rectOf(r.range)),
      onCopy: async () => {
        try { await navigator.clipboard.writeText(a.anchor.exact); this.ui.toast('Copied'); } catch { this.ui.toast('Clipboard unavailable', 'error'); }
        this.ui.hideToolbar();
      },
      onDelete: async () => {
        this.ui.hideToolbar();
        const ok = await this.call(() => api('annotation.delete', { id }).then(() => true), true);
        if (ok && this.bundle) {
          this.bundle.annotations = this.bundle.annotations.filter((x) => x.id !== id);
          this.rendered.delete(id);
          this.statuses.delete(id);
          this.render();
          this.pushContext();
        }
      },
    });
  }

  private openHighlightNote(id: string, rect: Rect): void {
    const a = this.bundle?.annotations.find((x) => x.id === id);
    if (!a) return;
    const existing = notesByAnnotation(this.bundle!.notes).get(id);
    this.ui.openEditor(rect, {
      title: existing ? 'Edit highlight note' : 'Highlight note',
      quote: truncate(a.anchor.exact, 160),
      value: existing?.body ?? '',
      placeholder: 'Why does this matter?',
      onSave: async (body) => { await this.call(() => api('note.setHighlightNote', { annotationId: id, body }), true); this.reload(); },
      onDelete: existing ? async () => { await this.call(() => api('note.delete', { id: existing.id }), true); this.reload(); } : undefined,
    });
  }

  // -------------------------------------------------------- message actions
  private onMouseMove(e: MouseEvent): void {
    if (!this.identity || !this.settings.showMessageActions || this.ui.owns(e)) return;
    const target = e.target as Node | null;
    const msg = target ? this.adapter.findMessageForNode(target) : null;
    if (msg) {
      if (this.hideHoverTimer) { clearTimeout(this.hideHoverTimer); this.hideHoverTimer = null; }
      if (msg.id !== this.hoverMessage?.id) { this.hoverMessage = msg; this.showPill(); }
    } else if (this.hoverMessage && !this.hideHoverTimer) {
      this.hideHoverTimer = setTimeout(() => {
        this.hideHoverTimer = null;
        if (this.ui.pillHovered) return;
        this.hoverMessage = null;
        this.ui.hidePill();
      }, 450);
    }
  }

  private showPill(): void {
    const msg = this.hoverMessage;
    if (!msg || !msg.element.isConnected) { this.ui.hidePill(); return; }
    const bookmarked = !!this.bundle?.bookmarks.some((b) => b.messageId === msg.id);
    const hasNote = !!this.bundle?.notes.some((n) => n.kind === 'message' && n.messageId === msg.id);
    this.ui.showPill(rectOf(msg.element), {
      bookmarked,
      hasNote,
      onBookmark: () => void this.toggleBookmark(msg),
      onNote: () => this.openMessageNote(msg),
    });
  }

  private async toggleBookmark(msg: MessageInfo): Promise<void> {
    const identity = this.identity;
    if (!identity) return;
    const excerpt = (msg.contentRoot.textContent ?? '').slice(0, 600);
    // Wrap so a legitimate `null` ("removed") is distinguishable from a failed call.
    const res = await this.call(() => api('bookmark.toggle', { identity, messageId: msg.id, messageRole: msg.role, excerpt }).then((b) => ({ b })), true);
    if (!res || this.destroyed) return;
    this.ui.toast(res.b ? 'Message bookmarked' : 'Bookmark removed');
    await this.loadBundle();
    if (this.hoverMessage?.id === msg.id) this.showPill();
  }

  private openMessageNote(msg: MessageInfo): void {
    const identity = this.identity;
    if (!identity) return;
    const existing = this.bundle?.notes.find((n) => n.kind === 'message' && n.messageId === msg.id);
    const r = rectOf(msg.element);
    this.ui.hidePill();
    this.ui.openEditor({ ...r, top: r.top, bottom: Math.min(r.bottom, r.top + 40), height: Math.min(r.height, 40) }, {
      title: existing ? 'Edit message note' : 'Message note',
      quote: truncate(msg.contentRoot.textContent ?? '', 140),
      value: existing?.body ?? '',
      placeholder: 'Add a note to this whole message…',
      onSave: async (body) => { await this.call(() => api('note.setMessageNote', { identity, messageId: msg.id, body }), true); this.reload(); },
      onDelete: existing ? async () => { await this.call(() => api('note.delete', { id: existing.id }), true); this.reload(); } : undefined,
    });
  }

  private updateMarkers(): void {
    if (!this.bundle) { this.ui.setMarkers([]); return; }
    const rects: Rect[] = [];
    for (const b of this.bundle.bookmarks) {
      const m = this.adapter.findMessageById(this.doc, b.messageId);
      if (m) rects.push(rectOf(m.element));
    }
    this.ui.setMarkers(rects);
  }

  private onViewportChange(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      if (this.destroyed) return;
      this.renderer.reposition();
      this.updateMarkers();
      if (this.ui.toolbarVisible) {
        const range = this.selection?.range ?? (this.activeHighlight ? this.rendered.get(this.activeHighlight)?.range : undefined);
        if (range) this.ui.moveToolbar(rectOf(range)); else this.ui.hideToolbar();
      }
      if (this.hoverMessage) this.showPill();
    });
  }

  // ---------------------------------------------------- side panel requests
  private async handleTabRequest(req: TabRequest): Promise<unknown> {
    switch (req.type) {
      case 'get-context':
        return this.context();
      case 'scroll-to': {
        if (req.annotationId) {
          const r = this.rendered.get(req.annotationId);
          if (!r) return { ok: false, reason: this.statuses.get(req.annotationId) === 'orphaned' ? 'orphaned' : 'not-visible' };
          (r.range.startContainer.parentElement ?? this.doc.body).scrollIntoView({ block: 'center', behavior: 'smooth' });
          this.renderer.focus(r.range);
          if (this.focusTimer) clearTimeout(this.focusTimer);
          this.focusTimer = setTimeout(() => this.renderer.focus(null), 1800);
          return { ok: true };
        }
        if (req.messageId) {
          const m = this.adapter.findMessageById(this.doc, req.messageId);
          if (!m) return { ok: false, reason: 'not-visible' };
          m.element.scrollIntoView({ block: 'start', behavior: 'smooth' });
          return { ok: true };
        }
        return { ok: false, reason: 'invalid' };
      }
      case 'reanchor': {
        const sel = currentMessageSelection(this.adapter, this.doc);
        if (!sel) return { ok: false, reason: 'Select the text in the conversation first (within one message).' };
        const anchor = anchorFromRange(sel.message.contentRoot, sel.range, (el) => this.adapter.shouldSkip(el));
        if (!anchor) return { ok: false, reason: 'Could not anchor this selection.' };
        const updated = await this.call(() => api('annotation.reanchor', { id: req.annotationId, messageId: sel.message.id, anchor }), true);
        if (!updated) return { ok: false, reason: 'Re-anchoring failed.' };
        this.doc.getSelection()?.removeAllRanges();
        this.upsertLocal(updated);
        this.restore({ messageIds: new Set([updated.messageId]) });
        return { ok: true };
      }
    }
  }
}
