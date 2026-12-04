# Testing

```bash
npm run lint        # ESLint
npm run typecheck   # strict TypeScript
npm test            # unit + integration (Vitest)
npm run test:e2e    # builds, then drives the real extension in Chromium
```

## Continuous integration

`.github/workflows/ci.yml` runs on pushes to `main`, on pull requests and on
manual dispatch:

* **check:** `npm ci`, lint, typecheck, unit/integration tests, build, a check
  that the extension files exist, and upload of `dist/` as an artifact.
* **e2e:** installs Playwright's Chromium and runs `npm run test:e2e`.

## Unit and integration tests (Vitest)

jsdom + `fake-indexeddb` (a spec-compliant in-memory IndexedDB), so database
tests run the real Dexie schema, transactions and indexes.

| File | Covers |
|---|---|
| `unit/records.test.ts` | revisions, local-only fields, tombstones, ancestry comparison, history merge |
| `unit/anchor.test.ts` | anchor creation, fast path, moved text, repeated text by context, **refusal on ambiguity**, deleted text, weak context, whitespace tolerance, strict locate |
| `unit/text-index.test.ts` | DOM ↔ offsets across inline elements, element-boundary ranges, clipping, skipped UI |
| `unit/chatgpt-adapter.test.ts` | URL parsing (normal, Project, custom GPT, non-conversation pages), identity, project + direct URL give one key, messages, roles, skip rules |
| `unit/adapters-other.test.ts` | Claude/Gemini identity parsing; experimental adapters never activate |
| `unit/restoration.test.ts` | restore after full re-render, orphan on edit, pending when not rendered, cross-message fallback, incremental restore, tombstones skipped |
| `unit/navigation.test.ts` | SPA navigation via pushState polling and popstate; mutation observer reports changed messages / structural changes |
| `unit/search.test.ts` | tokenising, highlight-note search, AND semantics, filters, titles |
| `integration/database.test.ts` | CRUD for highlights/notes/bookmarks, conversation identity dedupe across project + direct URLs, duplicate prevention, cascade tombstones, local-only restore status, deleting a conversation's data |
| `integration/migration.test.ts` | real v1 database upgraded to v2 (data preserved, fields backfilled, new index usable) |
| `integration/import-export.test.ts` | export metadata/checksum/scope, JSON + ZIP round trip to a second installation with identical checksum, idempotent re-import, rejection of tampered / malformed / future-version / unsafe-URL files with nothing written, tombstone propagation, local-newer kept, cross-device duplicates, missing-conversation stubs |
| `integration/conflicts.test.ts` | concurrent edit, clock skew still conflicts, edit-vs-delete, conversation metadata auto-merge, all four resolutions, manual-merge validation, convergence in both directions |
| `integration/api.test.ts` | RPC validation and structured errors; create → search → stats |

**Last run:** 13 files, **84 tests passed**, 0 failed.

## End-to-end acceptance test (Playwright + Chromium)

`tests/e2e/acceptance.test.mjs` loads the **built `dist/`** into Chromium
(headless, real extension service worker, content script, side panel page,
dashboard, downloads, file input) and serves `tests/e2e/fake-chatgpt.html` for
`https://chatgpt.com/*` through request routing. The fake page reproduces the
attributes the adapter relies on, real SPA navigation (`pushState` and async
re-render of all message nodes) and a Project URL.

| Acceptance criterion | Result |
|---|---|
| 1 Install GLYPH in Chrome | ✅ loaded unpacked in Chromium |
| 2 Open a normal conversation | ✅ |
| 3 Highlight selected text (spanning `<strong>`) | ✅ painted via CSS Highlight API; no DOM inserted into the message |
| 4 Attach a note | ✅ via toolbar → note editor |
| 5 Bookmark a message | ✅ via hover actions |
| 6 Add a conversation note | ✅ via the side panel UI |
| 7–8 Navigate away and return | ✅ SPA navigation + back; 2/2 restored, 0 orphaned |
| 9 Reload and verify | ✅ 2/2 restored |
| — Orphan safety | ✅ edited text → orphaned (not mis-attached), preserved; re-anchored from selection |
| 10 Repeat inside a Project | ✅ project id + name captured; direct URL maps to the same record |
| 11 Export all annotations | ✅ ZIP download via dashboard |
| 12 Import into another Chrome profile | ✅ second persistent profile, file input, preview, apply |
| 13 Verify data integrity | ✅ re-export checksum identical across profiles; highlights restore in profile B |
| 14 Conflicting changes on two devices | ✅ detected in preview; local data untouched |
| 15 Resolve without data loss | ✅ manual merge contains both edits; round trip back converges (identical checksums), 0 open conflicts |

**Last run:** 4 passed, 0 failed (plus 1 optional screenshot step, skipped
unless `GLYPH_SHOTS=<dir>` is set). Run twice consecutively with identical
results.

## What was NOT verified

* **The live chatgpt.com site.** It requires a logged-in account and isn't
  reachable from the development sandbox or CI. The adapter's selectors
  (`[data-message-author-role][data-message-id]`, `.markdown`,
  `.whitespace-pre-wrap`, `/c/…`, `/g/g-p-…/c/…`) reflect ChatGPT's markup as
  understood at implementation time, but **must be checked manually** on the
  real site; ChatGPT changes its DOM without notice. If anything breaks, the fix
  belongs in `src/adapters/chatgpt/selectors.ts`.
* **The real side panel surface.** Side-panel UI was tested as a page bound to
  the tab with `?tabId=`; opening it via `chrome.sidePanel.open` from the popup
  was not automated.
* **Very long conversations / real lazy loading** were exercised only through
  unit tests (pending status, structural mutation passes), not against
  ChatGPT's actual virtualisation behaviour, and not benchmarked.
* **The overlay fallback renderer** (for browsers without the Highlight API)
  is implemented but not exercised: Chromium supports the Highlight API.
* **Claude / Gemini / generic adapters** are experimental and not enabled.

## Manual test checklist (real ChatGPT)

1. Load `dist/`, open an existing conversation; select text in an assistant
   reply → toolbar → colour. Repeat in a user message and a code block.
2. Add a highlight note; hover a message → bookmark + message note.
3. Switch conversations via the sidebar, come back; reload. All restored?
4. Open a Project conversation; check the popup shows the project name.
5. Open a very long conversation and scroll; earlier highlights restore as
   messages render.
6. Edit a user message (new branch) — highlights on the old branch show as
   "Not on screen", none are mis-placed.
7. Export → import into a second Chrome profile → compare dashboards.
