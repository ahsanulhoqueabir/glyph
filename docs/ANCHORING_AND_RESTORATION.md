# Anchoring and Restoration

Goal: re-find the exact text a user highlighted after reloads, navigation,
re-renders and minor content changes — and **never attach a highlight to the
wrong text**.

## The anchor text space

`buildTextIndex(contentRoot, skip)` (`src/core/anchor-engine/text-index.ts`)
walks the message's text nodes in document order, skipping subtrees the adapter
rejects (buttons, hidden MathML, GLYPH UI). The concatenated string is the
coordinate space; each text node is a segment `[start, end)`. Ranges are
converted to offsets (`rangeToOffsets`, including element-boundary selections
such as triple-click) and back (`offsetsToRange`).

## What an anchor stores

```ts
interface TextAnchor {
  exact: string;               // selected text (whitespace-trimmed)
  prefix: string; suffix: string; // up to 48 chars of context each side
  start: number; end: number;  // offsets in the message's anchor text
  messageTextLength: number;   // to scale the expected position if text grew/shrank
  messageFingerprint: string;  // hash of the whole message's anchor text
}
```
Plus, on the annotation: `messageId` (platform message identity).

## Resolution algorithm (`resolveAnchor`)

```mermaid
flowchart TD
  A[message text + anchor] --> B{fingerprint matches<br/>and text[start:end] == exact?}
  B -- yes --> OK1[anchored · exact-position]
  B -- no --> C[find all occurrences of exact]
  C --> D{any?}
  D -- no --> N[whitespace-normalised retry] --> N2{match?}
  N2 -- yes --> OK3[anchored · normalized-context]
  N2 -- no --> F1[not-found → orphaned]
  D -- yes --> E[score each: 0.85·context + 0.15·position]
  E --> G{best context ≥ threshold<br/>for this text length?}
  G -- no --> F2[low-confidence → orphaned]
  G -- yes --> H{runner-up with equal context?}
  H -- yes --> I{text byte-identical and<br/>best is at stored offset?}
  I -- yes --> OK1
  I -- no --> F3[ambiguous → orphaned]
  H -- "no (margin ≥ 0.1)" --> OK2[anchored · context]
```

* **Context score** = average of (common suffix of the text before the
  candidate vs. stored `prefix`) and (common prefix after vs. `suffix`).
* **Thresholds** scale with how distinctive the text is: ≥ 40 chars needs no
  context; ≥ 16 needs 0.2; ≥ 6 needs 0.4; shorter needs 0.6.
* **Position is only a tie-breaker** when the message is byte-identical. If the
  text changed and two copies have identical context, GLYPH refuses to guess.
  (This rule exists because a unit test caught an early version accepting an
  offset match against the wrong copy of a repeated passage.)

## Restoration engine

`RestorationEngine.restore(annotations, { messageIds?, crossMessageFallback? })`
(`src/core/restoration-engine/index.ts`) returns per-annotation outcomes:

| Outcome | When | UI |
|---|---|---|
| `anchored` | resolved | painted |
| `orphaned` | message present, text not safely found | badge + **Re-anchor** in side panel; record kept |
| `pending` | message not rendered (lazy-loaded, other branch, still streaming) | "Not on screen" |

If a message id is missing entirely (e.g. regenerated ids), a **strict
cross-message fallback** accepts only a unique match whose context scores
≥ 0.9 across all rendered messages.

## In the page

* **Rendering:** `CSS.highlights` with one `Highlight` per colour
  (`::highlight(glyph-yellow)` …), a dotted underline for highlights with notes,
  and a temporary focus highlight for "show in conversation". No DOM nodes are
  inserted into the conversation. Without the Highlight API, an overlay of
  pointer-transparent rectangles in GLYPH's shadow root is used instead.
* **Incremental restore:** the mutation observer reports changed message ids
  (debounced 300 ms) and only those are re-resolved; added/removed message
  containers trigger a full pass with the cross-message fallback.
* **Clicking a highlight** is detected geometrically (range client rects), since
  painted highlights aren't elements.
* **Status reporting:** outcomes are persisted as local-only fields (debounced),
  so the dashboard can show orphan counts without creating sync conflicts.

## Manual recovery

When a highlight is orphaned, select the intended passage in the conversation
and press **Re-anchor to selection** in the side panel. The annotation keeps its
id, colour and notes; only `messageId` + `anchor` change (a normal revision).
