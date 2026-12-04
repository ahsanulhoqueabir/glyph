<p align="center"><img src="public/brand/glyph-mark.png" width="72" alt="GLYPH" /></p>

<h1 align="center">GLYPH</h1>
<p align="center"><b>Your personal annotation layer for AI conversations.</b><br/>Capture what matters. Keep what lasts.</p>

GLYPH is a local-first Chrome extension for highlighting, annotating,
bookmarking and organising what matters in AI conversations. It starts with
**ChatGPT** and is built on a platform-independent core so other assistants can
be added as adapters.

## Features

* **Highlights** in five colours from a compact floating toolbar.
* **Notes** on highlights, on whole messages, and on the conversation.
* **Bookmarks** for messages, with optional labels.
* **Automatic restoration** after reloads, SPA navigation and re-renders, using
  contextual text anchoring; uncertain matches become *orphaned* (never
  mis-attached) and can be re-anchored manually.
* **Side panel** for the current conversation: search, edit, jump to items.
* **Dashboard** across all conversations: grouped by platform and ChatGPT
  Project, global search and filters (type, colour, platform).
* **Backups** as JSON or ZIP with schema version, device id, record counts and a
  SHA-256 checksum; import preview, duplicate detection, and explicit conflict
  resolution (keep local / use imported / keep both / merge manually).
* **Light and dark** themes.
* **Private by design:** IndexedDB only, no servers, no network requests, no
  telemetry. One permission (`sidePanel`).

| Platform | Status |
|---|---|
| ChatGPT — normal and Project conversations | Supported |
| Claude, Gemini, generic pages | Experimental adapters, **not enabled** |

## Install (from source)

```bash
npm install
```

```bash
npm run build
```

Then in Chrome: `chrome://extensions` → enable **Developer mode** → **Load
unpacked** → choose `dist/`. Open a ChatGPT conversation and select some text.

## Documentation

* [Architecture](docs/ARCHITECTURE.md)
* [Database schema](docs/DATABASE_SCHEMA.md)
* [Platform adapters](docs/PLATFORM_ADAPTERS.md) — including how to add Claude/Gemini
* [Anchoring and restoration](docs/ANCHORING_AND_RESTORATION.md)
* [Import / export](docs/IMPORT_EXPORT.md)
* [Conflict resolution](docs/CONFLICT_RESOLUTION.md)
* [Development](docs/DEVELOPMENT.md)
* [Testing](docs/TESTING.md)

## Tech

Manifest V3 · TypeScript (strict) · React 18 · Tailwind CSS 4 · Vite · Dexie
(IndexedDB) · Zod · CSS Custom Highlight API · Chrome Side Panel API · JSZip.
