# Import / Export

Backups move annotations between computers and Chrome profiles. There is no
cloud sync: the user carries the file.

## Formats

* **JSON** — `glyph-backup-YYYY-MM-DD-HHmm.json` (or `glyph-backup-selected-…`)
* **ZIP** — same name with `.zip`, containing `glyph-backup.json` (canonical
  data), `manifest.json` (metadata without data) and `README.txt`.

```jsonc
{
  "format": "glyph-backup",
  "schemaVersion": 1,
  "extensionVersion": "0.1.0",
  "device": { "id": "…uuid…", "name": "Chrome on Linux" },
  "exportedAt": 1764840000000,
  "scope": { "type": "all" },            // or { "type": "selected", "conversationIds": [...] }
  "counts": { "conversations": 2, "annotations": 3, "notes": 2, "bookmarks": 2, "tombstones": 0 },
  "checksum": { "algorithm": "SHA-256", "value": "…64 hex…" },
  "data": { "conversations": [], "annotations": [], "notes": [], "bookmarks": [] }
}
```

* `checksum` = SHA-256 of canonical JSON (recursively sorted keys) of `data`.
* Records are sorted by id, so identical data yields identical bytes.
* **Tombstones are exported** so deletions propagate.
* **Local-only fields are stripped** (`lastAccessedAt`, `restoreStatus`,
  `restoreCheckedAt`).

## Import pipeline

```mermaid
flowchart LR
  F[.json / .zip] --> R[readBackupBytes<br/>size cap · unzip]
  R --> M[migrateBackup<br/>format + version gate]
  M --> V[Zod schema validation]
  V --> C[SHA-256 verify<br/>over raw data]
  C --> P[planImport<br/>classify each record]
  P --> PV[Preview UI]
  PV -- user confirms --> A[applyImport<br/>single transaction]
```

1. **Read** — ZIP or JSON detected by magic bytes; 256 MiB cap.
2. **Migrate** — rejects non-GLYPH files and files from a *newer* schema with a
   clear message; older schemas pass through `MIGRATIONS` (empty at v1).
3. **Validate** — strict Zod schemas: types, enums, lengths, conversation id
   must equal `platform:externalId`, URLs must be http(s).
4. **Verify** — checksum over the data *as written in the file*. Any edit or
   corruption is rejected before anything is written. Duplicate ids within the
   file are rejected.
5. **Plan** — each record is classified (see table). Read-only.
6. **Preview** — the dashboard shows source device, time, format, verified
   checksum and a per-type matrix of the classes below.
7. **Apply** — the plan is recomputed *inside* one read-write transaction and
   applied atomically: all or nothing.

| Class | Meaning | Action |
|---|---|---|
| `new` / `new-tombstone` | not present locally | insert (tombstones too) |
| `identical` | same content (maybe different lineage) | absorb ancestry silently |
| `update` / `delete` | imported revision descends from local | fast-forward |
| `local-newer` | local revision descends from imported | keep local |
| `duplicate` | different id, same content (e.g. same highlight made on two devices) | skip |
| `conflict` | both changed since common ancestor | create open conflict; local untouched |
| `auto-merged` | conversation metadata diverged, or both sides deleted | merge (see conflicts doc) |

Re-importing the same file is a no-op. Records that reference a conversation
absent from both the file and the local DB get a placeholder conversation so
nothing is orphaned in storage. The source device is recorded in `devices`.

## Moving to another computer

1. Dashboard → **Backup → Export ZIP** on computer A.
2. Copy the file (USB, your own cloud drive, …).
3. On computer B install GLYPH, Dashboard → **Backup → Choose file** → review
   the preview → **Import**.
4. If both computers changed the same items, resolve them under **Conflicts**.
