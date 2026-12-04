# Database Schema

GLYPH uses IndexedDB through Dexie (`src/database/db.ts`), database name `glyph`,
in the extension origin.

## Stores (schema v2)

| Store | Primary key | Indexes | Purpose |
|---|---|---|---|
| `conversations` | `id` = `platform:externalId` | platform, externalId, projectId, updatedAt, lastAccessedAt, deleted | Identity + metadata (title, URL, project) |
| `annotations` | `id` (UUID) | conversationId, `[conversationId+deleted]`, messageId, color, updatedAt, deleted | Highlights and their text anchors |
| `notes` | `id` (UUID) | conversationId, `[conversationId+deleted]`, `[conversationId+kind]`, kind, annotationId, messageId, updatedAt, deleted | Highlight, message and conversation notes |
| `bookmarks` | `id` (UUID) | conversationId, `[conversationId+deleted]`, `[conversationId+messageId]`, updatedAt, deleted | Message bookmarks |
| `conflicts` | `id` (UUID) | status, entityType, entityId, `[entityType+entityId+status]`, conversationId, detectedAt, importId | Import conflicts + resolution history |
| `devices` | `id` | lastSeenAt | This installation + devices seen in imports |
| `settings` | `key` | — | `deviceId`, `preferences` |
| `changeLogs` | `++seq` | entityType, entityId, at, action | Append-only audit trail |

GLYPH stores **only what's needed to re-find text**: the selected text, ~48
characters of context either side, offsets, and a hash of the message. Full
conversations are never stored. Bookmarks keep a short excerpt (≤ 240 chars) so
they are recognisable offline.

## Entity relationships

```mermaid
erDiagram
  CONVERSATION ||--o{ ANNOTATION : has
  CONVERSATION ||--o{ NOTE : has
  CONVERSATION ||--o{ BOOKMARK : has
  ANNOTATION ||--o| NOTE : "highlight note"
  CONFLICT }o--|| ANNOTATION : "may reference"
  CONFLICT }o--|| NOTE : "may reference"
  CONFLICT }o--|| BOOKMARK : "may reference"
```

## Replication metadata (every syncable record)

| Field | Meaning |
|---|---|
| `version` | Increments on each local content change |
| `rev` | `${version}-${contentHash}` — identifies one exact revision |
| `revHistory` | Ancestor revs, oldest first (capped at 100) |
| `createdBy` / `updatedBy` | Device ids |
| `createdAt` / `updatedAt` | Informational timestamps (not used to decide merges of user content) |
| `deleted`, `deletedAt` | Tombstone flag (`0`/`1` so it is indexable) |

`contentHash` covers replicated content only. **Local-only fields** are excluded
and never bump the version: `conversation.lastAccessedAt`,
`annotation.restoreStatus`, `annotation.restoreCheckedAt`.

Tombstones clear user text (note bodies, bookmark labels/excerpts, anchor text)
so deleted content doesn't linger, while keeping ids for propagation.

## Integrity rules

* All multi-record writes run in one Dexie `rw` transaction (e.g. creating a
  highlight + its conversation + its note; deleting a highlight + cascading its
  notes; an entire import).
* Duplicate prevention: identical live highlight (same message, offsets, text)
  is returned instead of duplicated; at most one live bookmark per message
  (re-bookmarking revives the tombstone); one message note per message (upsert).
* Browsing alone creates nothing: a conversation record is created on the first
  annotation, note or bookmark.

## Migrations

Schema versions are declared in `src/database/schema.ts` and applied in
`GlyphDB`'s constructor. Never edit a published version — add a new one:

```ts
this.version(3).stores(SCHEMA_V3).upgrade(async (tx) => {
  await tx.table('notes').toCollection().modify((n) => { /* backfill */ });
});
```

v1 → v2 adds the `[conversationId+kind]` and `[entityType+entityId+status]`
indexes and backfills `restoreStatus` / null foreign keys. This upgrade is
covered by `tests/integration/migration.test.ts`, which creates a real v1
database and opens it with the current code.
