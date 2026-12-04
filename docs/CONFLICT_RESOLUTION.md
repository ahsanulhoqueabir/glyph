# Conflict Resolution

GLYPH never silently overwrites user data, and never decides a merge of
user-authored content by comparing clocks.

## Revisions and ancestry

Every syncable record carries `version`, `rev = version-contentHash`, and
`revHistory` (ancestor revs). Comparing a local and an imported copy of the
same record (`compareRevisions`):

```mermaid
flowchart TD
  S[local L, imported I] --> A{L.rev == I.rev or<br/>same content hash?}
  A -- yes --> ID[identical]
  A -- no --> B{L.rev ∈ I.revHistory?}
  B -- yes --> FF[I descends from L → fast-forward]
  B -- no --> C{I.rev ∈ L.revHistory?}
  C -- yes --> LN[L descends from I → keep local]
  C -- no --> DV[diverged]
  DV --> T{entity type}
  T -- conversation metadata --> AM[auto-merge]
  T -- both deleted --> AM
  T -- note / highlight / bookmark --> CF[open conflict<br/>concurrent-edit or edit-vs-delete]
```

A device with a clock hours ahead still produces a conflict, not a silent win
(covered by `tests/integration/conflicts.test.ts`).

## What is detected

| Situation | Result |
|---|---|
| New record | inserted |
| Identical record | no-op |
| Updated on one side only | fast-forward (or kept, if local is newer) |
| Deleted on one side only | tombstone fast-forwards |
| Edited on both sides | `concurrent-edit` conflict |
| Edited on one side, deleted on the other | `edit-vs-delete` conflict |
| Conversation missing | placeholder conversation created |
| Conversation title/URL changed on both sides | auto-merged (newer metadata wins; not user-authored, logged) |

## Resolutions

Conflicts appear under **Dashboard → Conflicts** with both versions side by
side (device, version, time).

| Choice | Effect |
|---|---|
| **Keep local** | local content kept |
| **Use imported** | imported content (including a deletion) applied |
| **Keep both** | local kept; imported version saved as a new record (for edit-vs-delete, the live side survives) |
| **Merge manually** | user edits the result: note body (pre-filled with both), bookmark label, or highlight colour + which side's text anchor |

Every resolution writes a **new revision whose history contains both sides'
revisions**. Consequences:

* Re-importing the same backup reports `local-newer` — the conflict never
  returns.
* Exporting from the resolving device and importing on the other device is a
  plain fast-forward — devices converge (verified end-to-end: both devices end
  with identical data checksums).

Manual merge input is validated per entity type (e.g. a note merge may only set
`body`). Resolved conflicts stay in the store with `resolution` and
`resolvedAt` as history, and every step is appended to `changeLogs`. If several
open conflicts exist for the same record from older imports, resolving one also
closes any whose imported revision is now an ancestor.
