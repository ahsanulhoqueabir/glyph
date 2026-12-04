<p align="center"><img src="public/brand/glyph-mark.png" width="72" alt="GLYPH logo" /></p>

<h1 align="center">GLYPH</h1>
<p align="center"><b>Your personal annotation layer for AI conversations.</b><br/>Capture what matters. Keep what lasts.</p>

<p align="center">
  <a href="https://github.com/ahsanulhoqueabir/glyph/actions/workflows/ci.yml"><img src="https://github.com/ahsanulhoqueabir/glyph/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license" /></a>
</p>

GLYPH is a local-first Chrome extension for highlighting, annotating,
bookmarking and organising what matters in AI conversations. It starts with
**ChatGPT** and is built on a platform-independent core, so other assistants can
be added as adapters.

## Features

- **Highlights** in five colours from a compact floating toolbar.
- **Notes** on highlights, on whole messages, and on the conversation.
- **Bookmarks** for messages, with optional labels.
- **Automatic restoration** after reloads, in-page navigation and re-renders.
  If GLYPH can't match a highlight with confidence, it marks it *orphaned*
  (never attaching it to the wrong text) and lets you re-anchor it.
- **Side panel** for the current conversation: search, edit, jump to items.
- **Dashboard** across all conversations, grouped by platform and ChatGPT
  Project, with global search and filters.
- **Backups** as JSON or ZIP with a SHA-256 checksum; import preview, duplicate
  detection and explicit conflict resolution for moving data between computers.
- **Light and dark** themes.
- **Private by design:** data stays in your browser's IndexedDB. No servers, no
  network requests, no telemetry. One permission (`sidePanel`).

| Platform | Status |
|---|---|
| ChatGPT: normal and Project conversations | Supported |
| Claude, Gemini, generic pages | Experimental adapters, **not enabled** |

GLYPH has not been published to the Chrome Web Store yet; install it from source.

## Installation

Requirements: Node.js 20+, npm, and Chrome or another Chromium browser, version 116+.

```bash
git clone https://github.com/ahsanulhoqueabir/glyph.git
```

```bash
cd glyph && npm install && npm run build
```

Then in Chrome:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `dist/` folder.
3. Pin GLYPH from the extensions menu (optional).

## Usage

1. **Highlight:** open a ChatGPT conversation, select text inside a message and
   pick a colour from the toolbar. Choose **Note** to highlight and add a note
   in one step.
2. **Edit a highlight:** click it to change the colour, edit its note, copy the
   text or remove it.
3. **Bookmark or annotate a message:** hover a message and use the bookmark and
   note buttons beside it.
4. **Side panel:** click the GLYPH icon → **Open side panel** to see this
   conversation's highlights, notes and bookmarks, add a conversation note, and
   jump to any item.
5. **Dashboard:** browse and search everything you've captured, open a
   conversation's annotations, or delete GLYPH's data for a conversation.
6. **Move to another computer:** Dashboard → **Backup** → **Export ZIP**; on the
   other computer, **Backup** → **Choose file**, review the preview, and import.
   If both computers changed the same items, resolve them under **Conflicts**.

## Architecture overview

```mermaid
flowchart LR
  CS["Content script<br/>+ platform adapter"] -- RPC --> BG["Background service worker"]
  SP["Side panel · Popup · Dashboard"] -- RPC --> BG
  BG --> DB[("IndexedDB<br/>extension origin")]
```

- **Adapters** (`src/adapters/`) hold all platform-specific page knowledge.
- **Core engines** (`src/core/`) handle anchoring, restoration, revisions and
  conflicts, and search, independent of any platform.
- The **background worker** owns the database and serves a validated API;
  every other part of the extension goes through it.

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Repository structure

```
.github/        CI workflow, issue and pull request templates
brand/          Source artwork for the logo (icons are generated from it)
docs/           Architecture, schema, adapters, anchoring, import/export, conflicts, development, testing
public/         Static extension assets (icons, brand mark)
scripts/        Manifest generator and icon generator
src/
  adapters/     Platform adapters (ChatGPT supported; others experimental)
  background/   Service worker: API dispatch and change broadcasts
  content/      In-page controller, observers, selection, highlight rendering, toolbar UI
  core/         Platform-independent engines
  dashboard/    Dashboard app
  database/     Dexie database, schema versions, repositories
  popup/        Popup app
  services/     Domain services, API facade, import/export, migrations
  shared/       Types, schemas, constants, messaging, UI components, hooks
  sidepanel/    Side panel app
  styles/       Design tokens (light/dark)
tests/          Unit, integration and end-to-end tests, fixtures
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Database schema](docs/DATABASE_SCHEMA.md)
- [Platform adapters](docs/PLATFORM_ADAPTERS.md), including how to add Claude or Gemini
- [Anchoring and restoration](docs/ANCHORING_AND_RESTORATION.md)
- [Import / export](docs/IMPORT_EXPORT.md)
- [Conflict resolution](docs/CONFLICT_RESOLUTION.md)
- [Development](docs/DEVELOPMENT.md)
- [Testing](docs/TESTING.md)

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) for
the workflow, coding standards and pull request checklist, and follow the
[Code of Conduct](CODE_OF_CONDUCT.md). Report security issues privately as
described in [SECURITY.md](SECURITY.md). Notable changes are recorded in the
[CHANGELOG](CHANGELOG.md).

## Tech stack

Manifest V3 · TypeScript (strict) · React 18 · Tailwind CSS 4 · Vite · Dexie
(IndexedDB) · Zod · CSS Custom Highlight API · Chrome Side Panel API · JSZip ·
Vitest · Playwright · ESLint.

## License

[MIT](LICENSE)
