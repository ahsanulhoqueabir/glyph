# Development

## Prerequisites

* Node.js 20+ (`.nvmrc` pins 22) and npm
* Chrome/Chromium 116+ (side panel API, CSS Custom Highlight API)
* Python 3 + Pillow — only to regenerate icons from the brand source

## Commands

| Command | What it does |
|---|---|
| `npm install` | install dependencies |
| `npm run build` | build pages + service worker, content script (IIFE), write `dist/manifest.json` |
| `npm run dev` | rebuild pages on change (re-run `npm run build:content` for content-script changes) |
| `npm run lint` | ESLint (TypeScript, React hooks, no `innerHTML` in `src/`) |
| `npm run typecheck` | strict TypeScript check |
| `npm test` | unit + integration tests (Vitest, jsdom, fake-indexeddb) |
| `npm run test:e2e` | build, then drive the real extension in Chromium (Playwright) |
| `npm run check` | lint + typecheck + tests + build |
| `npm run icons` | regenerate icons from `brand/source/glyph-logo-source.png` |

## Loading the extension

1. `npm run build`
2. Open `chrome://extensions`, enable **Developer mode**.
3. **Load unpacked** → select the `dist/` folder.
4. Open a ChatGPT conversation. Select text → the GLYPH toolbar appears.
5. Click the GLYPH toolbar icon → **Open side panel**, or pin the extension.

After code changes: rebuild, press the reload icon on the extension card, and
reload ChatGPT tabs (old content scripts detect the reload and shut down).

## Build layout

Two Vite builds (`vite.config.ts`, `vite.content.config.ts`):

* Pages + background: `dist/{popup,sidepanel,dashboard}/index.html`,
  `dist/background.js` (ES-module service worker), shared chunks in `assets/`.
* Content script: `dist/content.js`, a single IIFE with no imports (MV3 content
  scripts can't be modules). Keep it lean: no React in the content script.

`scripts/write-manifest.mjs` generates the manifest (version from
`package.json`; content-script matches = **supported** platforms only).

## Branding

The logo is kept apart from UI code: `brand/source/` (source artwork) →
`npm run icons` → `public/icons/*`, `public/brand/glyph-mark.png` (pages) and
`src/shared/brand/glyph-mark-32.png` (inlined into the content script). Replace
the source image and rerun to rebrand. UI colours are design tokens in
`src/styles/glyph.css` (pages) and `src/content/ui/styles.ts` (in-page UI).

## Conventions

See [CONTRIBUTING.md](../CONTRIBUTING.md) for the full coding standards, branch
strategy and pull request process. In short:


* Strict TypeScript (`noUncheckedIndexedAccess`), path alias `@/` → `src/`.
  TypeScript is pinned to 6.0.x because `typescript-eslint` doesn't support 7.x yet.
* Platform DOM knowledge only in `src/adapters/<platform>/`.
* All writes go through services inside Dexie transactions and are validated
  by Zod at the API boundary (`src/shared/schemas/api.ts`).
* User text is rendered only via React or `textContent`; `innerHTML` /
  `dangerouslySetInnerHTML` are used exclusively for the static icon set.
* New DB schema → new `version(n)` with an upgrade function and a migration test.
* New backup format → bump `BACKUP_SCHEMA_VERSION`, add a `MIGRATIONS` entry.

## Debugging

* Background: `chrome://extensions` → GLYPH → "service worker" → DevTools.
  `chrome.runtime.sendMessage({channel:'glyph-rpc', method:'stats.get', params:{}})`
  from any GLYPH page console calls the API.
* IndexedDB: DevTools of any GLYPH page → Application → IndexedDB → `glyph`.
* Side panel bound to a specific tab:
  `chrome-extension://<id>/sidepanel/index.html?tabId=<tabId>`.
