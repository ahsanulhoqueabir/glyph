# GLYPH Architecture

GLYPH is a Manifest V3 Chrome extension with a **platform-independent core** and
**thin platform adapters**. Everything the user creates lives in IndexedDB in the
*extension's* origin — never in the AI site's origin, and never on a server.

## Runtime contexts

```mermaid
flowchart LR
  subgraph Page["chatgpt.com tab"]
    CS["Content script<br/>(GlyphController)"]
    AD["ChatGPT adapter"]
    UI["Shadow-DOM UI<br/>toolbar · editor · pill"]
    HL["CSS Custom Highlight API"]
    CS --> AD
    CS --> UI
    CS --> HL
  end
  subgraph Ext["Extension origin"]
    BG["Background service worker<br/>RPC dispatch + broadcasts"]
    DB[("IndexedDB (Dexie)")]
    SP["Side panel"]
    PU["Popup"]
    DA["Dashboard"]
  end
  CS -- "chrome.runtime RPC" --> BG
  SP -- RPC --> BG
  PU -- RPC --> BG
  DA -- RPC --> BG
  BG --> DB
  BG -. "data-changed events" .-> CS
  BG -. "data-changed events" .-> SP
  SP -- "tabs.sendMessage<br/>get-context · scroll-to · reanchor" --> CS
```

* **Background** (`src/background/`) owns the database and serves a typed RPC API
  (`src/services/api.ts`). Every call is validated with Zod before it reaches a
  service. After mutating calls it broadcasts a `data-changed` event.
* **Content script** (`src/content/`) runs only on platforms with a `supported`
  adapter. It resolves the conversation identity, loads that conversation's
  records (indexed query), restores anchors, paints highlights, and hosts the
  in-page UI in a shadow root attached to `<html>` — never inside the site's DOM.
* **Pages** (`src/sidepanel/`, `src/popup/`, `src/dashboard/`) are React +
  Tailwind apps that use the same RPC client.

## Source layout

```
src/
  adapters/            Platform adapters (all site-specific DOM knowledge)
    base.adapter.ts    PlatformAdapter interface + shared skip rules
    chatgpt/           Supported: selectors.ts + chatgpt.adapter.ts
    claude/ gemini/    Experimental (identity parsing only; not injected)
    generic/           Experimental whole-page adapter (not injected)
    registry.ts        adapterFor(url) — returns only `supported` adapters
  core/                Platform-independent engines (no ChatGPT imports)
    anchor-engine/     Text index (DOM ↔ offsets) + anchor create/resolve
    restoration-engine/Re-attach anchors to the live DOM via a MessageSource
    annotation-engine/ Range → anchor, note grouping, ordering helpers
    conversation-identity/
    sync/records.ts    Revisions, tombstones, ancestry comparison
    conflict-resolution/resolve.ts
    search-engine/     In-memory search + filters
  database/            Dexie DB, schema versions, repositories
  services/            Domain services, API facade, import/export, migrations, ZIP
  content/             Controller, observers, selection, renderers, shadow UI
  background/ sidepanel/ popup/ dashboard/
  shared/              Types, Zod schemas, constants, messaging, UI kit, hooks
  styles/glyph.css     Design tokens (light/dark) for Tailwind v4
```

## Key decisions

| Decision | Why |
|---|---|
| DB in extension origin, accessed via background RPC | Content scripts would otherwise write into chatgpt.com's IndexedDB (site-visible, wiped with site data). One owner = one transaction boundary. |
| Conversation primary key = `platform:externalId` | Same conversation via project URL, sidebar, or direct link maps to one record — on every device. |
| Revisions + ancestry instead of timestamps | Import can distinguish fast-forward from concurrent edits even with skewed clocks. |
| Tombstones for deletes | Deletions propagate through backups; old backups can't resurrect deleted items. |
| CSS Custom Highlight API | Paints ranges without touching the page DOM (no `<mark>` wrappers that fight React). An overlay renderer is the fallback. |
| Restore status is local-only | A highlight being orphaned on one machine is not a replicated change and never causes conflicts. |
| Experimental adapters are not injected | GLYPH never claims to support a platform it hasn't verified. |

## Data flow: creating a highlight

```mermaid
sequenceDiagram
  participant U as User
  participant C as Content script
  participant B as Background
  participant D as IndexedDB
  U->>C: select text, click colour
  C->>C: adapter.findMessageForNode → message
  C->>C: anchorFromRange(contentRoot) → TextAnchor
  C->>B: annotation.create {identity, messageId, anchor, color}
  B->>B: Zod validate
  B->>D: tx: ensureConversation + create annotation + change log
  B-->>C: {annotation}
  B--)C: data-changed (all tabs, side panel)
  C->>C: restore(message) → paint range
```

## Lifecycle and performance

* SPA navigation: Navigation API `navigatesuccess` + `popstate` + a 750 ms href
  poll (content scripts can't patch the page's `history`).
* One `MutationObserver` on `<main>`, debounced 300 ms; it reports *which
  messages* changed so restoration re-runs only for those (structural changes
  such as lazy-loaded turns trigger a full pass).
* All listeners, observers, timers and highlight registrations are released in
  `GlyphController.destroy()`; the controller also tears itself down when the
  extension is reloaded underneath it ("context invalidated").

## Privacy

No network requests, no telemetry, no analytics. The only permission is
`sidePanel`; host access comes from the content-script match list
(`chatgpt.com`, `chat.openai.com`). No `web_accessible_resources` are exposed
(the in-page brand mark is inlined), so sites cannot probe for GLYPH.
