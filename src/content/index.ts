/**
 * GLYPH content script entry. Activates only on platforms with a
 * `supported` adapter; does nothing (and stores nothing) elsewhere.
 */
import { adapterFor } from '@/adapters/registry';
import { GlyphController } from './controller';

declare global { interface Window { __glyphController?: GlyphController } }

(function boot() {
  if (window.top !== window) return;
  const adapter = adapterFor(new URL(location.href));
  if (!adapter) return;
  // A previous instance (e.g. after an extension reload) is replaced cleanly.
  window.__glyphController?.destroy();
  const controller = new GlyphController(adapter);
  window.__glyphController = controller;
  controller.start();
})();
