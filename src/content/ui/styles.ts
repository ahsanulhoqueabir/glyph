import { COLOR_SWATCHES } from '@/shared/constants';
import { HIGHLIGHT_COLORS } from '@/shared/types/models';

/** Styles scoped to GLYPH's shadow root; nothing leaks into the host page. */
export const UI_CSS = `
:host { all: initial; }
.root { position: fixed; inset: 0; pointer-events: none; z-index: 2147483600;
  font: 13px/1.4 ui-sans-serif, -apple-system, "Segoe UI", Inter, Roboto, sans-serif;
  --bg: #ffffff; --fg: #1f2329; --muted: #6b7280; --border: rgba(17,24,39,.10); --hover: rgba(17,24,39,.06);
  --shadow: 0 1px 2px rgba(17,24,39,.06), 0 8px 24px rgba(17,24,39,.10); --accent: #FF6D31; --ink: #223F56;
  color: var(--fg); }
.root[data-theme="dark"] { --bg: #23262b; --fg: #eceef1; --muted: #9aa1ab; --border: rgba(255,255,255,.10);
  --hover: rgba(255,255,255,.07); --shadow: 0 1px 2px rgba(0,0,0,.3), 0 10px 28px rgba(0,0,0,.45); }
.surface { position: fixed; pointer-events: auto; background: var(--bg); color: var(--fg); border: 1px solid var(--border);
  border-radius: 10px; box-shadow: var(--shadow); animation: glyph-in .12s ease-out; }
@keyframes glyph-in { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .surface { animation: none; } }
.hidden { display: none !important; }
.toolbar { display: flex; align-items: center; gap: 2px; padding: 4px; }
.swatch { width: 26px; height: 26px; border-radius: 7px; border: 0; background: transparent; display: grid; place-items: center; cursor: pointer; padding: 0; }
.swatch:hover, .swatch:focus-visible { background: var(--hover); outline: none; }
.swatch i { width: 14px; height: 14px; border-radius: 50%; display: block; box-shadow: inset 0 0 0 1px rgba(0,0,0,.12); }
.swatch[aria-pressed="true"] i { box-shadow: 0 0 0 2px var(--bg), 0 0 0 3.5px currentColor; }
${HIGHLIGHT_COLORS.map((c) => `.swatch[data-color="${c}"] { color: ${COLOR_SWATCHES[c]}; } .swatch[data-color="${c}"] i { background: ${COLOR_SWATCHES[c]}; }`).join('\n')}
.sep { width: 1px; height: 18px; background: var(--border); margin: 0 4px; }
.btn { height: 26px; min-width: 26px; padding: 0 6px; border: 0; border-radius: 7px; background: transparent; color: var(--fg);
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer; font: inherit; }
.btn:hover, .btn:focus-visible { background: var(--hover); outline: none; }
.btn.danger:hover { color: #dc2626; }
.btn.primary { background: var(--ink); color: #fff; padding: 0 12px; }
.root[data-theme="dark"] .btn.primary { background: #e8ecf1; color: #1b1e22; }
.btn.primary:hover { filter: brightness(1.1); }
.btn .label { font-size: 12px; }
.brand { width: 14px; height: 14px; border-radius: 3px; margin: 0 4px 0 3px; opacity: .9; }
.editor { width: 300px; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
.editor .title { font-size: 11px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); display: flex; align-items: center; gap: 6px; }
.editor .quote { font-size: 12px; color: var(--muted); border-left: 2px solid var(--border); padding-left: 8px; max-height: 3.6em; overflow: hidden; }
.editor textarea { width: 100%; box-sizing: border-box; min-height: 84px; max-height: 240px; resize: vertical; border: 1px solid var(--border);
  border-radius: 8px; padding: 8px 10px; font: inherit; color: var(--fg); background: transparent; outline: none; }
.editor textarea:focus { border-color: color-mix(in srgb, var(--ink) 55%, transparent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ink) 14%, transparent); }
.root[data-theme="dark"] .editor textarea:focus { border-color: rgba(255,255,255,.35); box-shadow: 0 0 0 3px rgba(255,255,255,.08); }
.editor .row { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
.editor .hint { font-size: 11px; color: var(--muted); }
.pill { display: flex; flex-direction: column; gap: 2px; padding: 3px; border-radius: 9px; }
.pill .btn { width: 28px; height: 28px; padding: 0; color: var(--muted); }
.pill .btn:hover { color: var(--fg); }
.pill .btn[aria-pressed="true"] { color: var(--accent); }
.dot { position: relative; }
.dot::after { content: ""; position: absolute; top: 5px; right: 5px; width: 5px; height: 5px; border-radius: 50%; background: var(--accent); }
.marker { position: fixed; width: 3px; border-radius: 2px; background: var(--accent); opacity: .85; pointer-events: none; }
.toast { left: 50%; bottom: 24px; transform: translateX(-50%); padding: 8px 12px; font-size: 12.5px; display: flex; gap: 8px; align-items: center; }
.toast.error { border-color: rgba(220,38,38,.35); }
`;
