# Platform Adapters

All platform-specific knowledge lives in `src/adapters/<platform>/`. The core
engines (anchoring, restoration, sync, search) and the UI never import from an
adapter directly — they talk to the `PlatformAdapter` interface.

## Support status

| Adapter | Status | Injected? | Notes |
|---|---|---|---|
| ChatGPT (`chatgpt.com`, `chat.openai.com`) | **supported** | yes | Normal + Project conversations, SPA navigation, reloads |
| Claude (`claude.ai`) | experimental | no | URL → identity parsing implemented and unit-tested; message detection not implemented |
| Gemini (`gemini.google.com`) | experimental | no | URL → identity parsing implemented and unit-tested; message detection not implemented |
| Generic web page | experimental | no | Whole `<body>` as a single "message", keyed by URL |

`adapterFor(url)` returns only `supported` adapters, and the manifest's
content-script `matches` list only contains supported hosts. Both must change
for a new platform to go live.

## The interface

```ts
interface PlatformAdapter {
  id: PlatformId; displayName: string; status: 'supported' | 'experimental';
  matches(url: URL): boolean;
  getConversationIdentity(doc: Document, url: URL): ConversationIdentity | null;
  listMessages(doc: Document): MessageInfo[];          // document order
  findMessageForNode(node: Node): MessageInfo | null;  // selection endpoints, hover
  findMessageById(doc: Document, id: string): MessageInfo | null;
  shouldSkip(el: Element): boolean;                    // exclude UI chrome from anchor text
  getObserveRoot(doc: Document): Element;              // MutationObserver root
}
interface MessageInfo { id: string; element: Element; contentRoot: Element; role: 'user'|'assistant'|'unknown' }
```

### Contract details that matter

* **Message ids must be stable across reloads.** Anchors are stored against
  them. If a platform has no DOM ids, derive one deterministically (see below)
  and accept that edits/regenerations will change it — the restoration engine's
  strict cross-message fallback recovers unique passages, and everything else
  becomes `pending`/`orphaned` (never mis-attached).
* **`contentRoot` is the anchor coordinate space.** Its visible text (minus
  `shouldSkip` subtrees) must render identically on every visit. Exclude
  buttons, "Copy code" labels, hidden accessibility text, duplicated MathML…
* **Identity must not depend on titles or full URLs.** Return the platform's
  own conversation id as `externalId`. Project/folder context goes in
  `projectId` / `projectName` as metadata.
* Return `null` identity for pages that are not a saved conversation (new chat,
  settings, share links) — GLYPH stays inactive there.

## ChatGPT adapter

* `selectors.ts` holds every selector; a site change should be a one-file fix.
* Current layout: assistant messages are `[data-chatgpt-selection-message-id]`
  (content root `[data-selected-text-overlay-target]`); user messages are
  `[data-chatgpt-search-unit-key$=":user"]` (content root is the bubble's
  `.whitespace-pre-wrap`).
* Legacy layout (still accepted): `[data-message-author-role][data-message-id]`;
  content root is `.markdown` (assistant) or `.whitespace-pre-wrap` (user).
* URLs: `/c/<id>`, `/g/g-p-<project>-<slug>/c/<id>` (Projects),
  `/g/g-<gpt>-<slug>/c/<id>` (custom GPTs — not treated as projects).
* Title: the sidebar link for the conversation, else `document.title` (generic
  titles like "ChatGPT" are ignored so they never overwrite a real title).
* Skips `button`, `svg`, `.sr-only`, KaTeX's hidden `.katex-mathml`, and GLYPH's
  own UI.

## Implementing Claude or Gemini (without touching the core)

1. **Inspect the live DOM** and record selectors in `src/adapters/<p>/selectors.ts`:
   message container, role, content root, conversation scroll root.
2. **Message ids.** If the DOM exposes none, derive one, e.g.
   `turn-${index}-${hashHex(firstNChars(text))}`. Document the trade-off.
3. **Implement the interface** in `<p>.adapter.ts` (the existing experimental
   class already has identity parsing). Keep `status: 'experimental'`.
4. **Unit tests:** add a fixture mirroring real markup (see
   `tests/fixtures/chatgpt.ts`) and cover identity, `listMessages`,
   `findMessageForNode`, `shouldSkip`, and an anchor round-trip with
   `RestorationEngine` (see `tests/unit/restoration.test.ts`).
5. **E2E:** add a fake page for the platform to `tests/e2e/` (copy
   `fake-chatgpt.html`) and extend the acceptance test, then verify manually on
   the real site: highlight, reload, SPA navigation, long conversations.
6. **Go live:** set `status: 'supported'`, add the host to `SUPPORTED_MATCHES`
   in `scripts/write-manifest.mjs`, and update the support table above and the
   popup/side-panel copy ("GLYPH currently supports ChatGPT…").

No changes are needed in `src/core`, `src/services`, `src/database`, the
side panel, or the dashboard: platform names come from `platformName()` and
records are already keyed by `platform:externalId`.

```mermaid
flowchart TB
  subgraph Adapter["src/adapters/claude (you write this)"]
    S[selectors.ts] --> A[claude.adapter.ts]
  end
  A -- implements --> I[PlatformAdapter]
  I --> MS["messageSource(adapter)"]
  MS --> RE[RestorationEngine]
  I --> CTRL[GlyphController]
  CTRL --> RPC[(Background RPC + DB)]
  style Adapter stroke-dasharray: 4 4
```
