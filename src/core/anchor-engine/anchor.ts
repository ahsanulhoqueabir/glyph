import { ANCHOR_CONTEXT_CHARS } from '@/shared/constants';
import type { TextAnchor } from '@/shared/types/models';
import { hashHex } from '@/shared/utils/hash';
import { commonPrefixLength, commonSuffixLength } from '@/shared/utils/text';

/** Shrink [start,end) so it does not begin or end with whitespace. */
export function trimOffsets(text: string, start: number, end: number): { start: number; end: number } | null {
  while (start < end && /\s/.test(text[start]!)) start++;
  while (end > start && /\s/.test(text[end - 1]!)) end--;
  return end > start ? { start, end } : null;
}

export function createAnchor(text: string, start: number, end: number): TextAnchor | null {
  const t = trimOffsets(text, start, end);
  if (!t) return null;
  return {
    exact: text.slice(t.start, t.end),
    prefix: text.slice(Math.max(0, t.start - ANCHOR_CONTEXT_CHARS), t.start),
    suffix: text.slice(t.end, t.end + ANCHOR_CONTEXT_CHARS),
    start: t.start,
    end: t.end,
    messageTextLength: text.length,
    messageFingerprint: hashHex(text),
  };
}

export type AnchorMatch =
  | { ok: true; start: number; end: number; method: 'exact-position' | 'context' | 'normalized-context'; confidence: number }
  | { ok: false; reason: 'not-found' | 'ambiguous' | 'low-confidence' };

interface Candidate { pos: number; ctx: number; total: number }

/** Context similarity in [0,1] of a candidate at `pos` with length `len`. */
function contextScore(text: string, pos: number, len: number, prefix: string, suffix: string): number {
  const before = text.slice(Math.max(0, pos - prefix.length), pos);
  const after = text.slice(pos + len, pos + len + suffix.length);
  const p = prefix.length ? commonSuffixLength(before, prefix) / prefix.length : pos === 0 ? 1 : 0.5;
  const s = suffix.length ? commonPrefixLength(after, suffix) / suffix.length : pos + len === text.length ? 1 : 0.5;
  return (p + s) / 2;
}

/** Minimum context similarity required, by how distinctive the exact text is. */
function minContext(exactLen: number): number {
  if (exactLen >= 40) return 0;
  if (exactLen >= 16) return 0.2;
  if (exactLen >= 6) return 0.4;
  return 0.6;
}

function findAll(text: string, needle: string, cap = 2000): number[] {
  const out: number[] = [];
  if (!needle) return out;
  for (let i = text.indexOf(needle); i !== -1 && out.length < cap; i = text.indexOf(needle, i + 1)) out.push(i);
  return out;
}

function matchIn(text: string, exact: string, prefix: string, suffix: string, expected: number, fingerprintMatches: boolean): AnchorMatch {
  const positions = findAll(text, exact);
  if (positions.length === 0) return { ok: false, reason: 'not-found' };
  const span = Math.max(1, text.length);
  const cands: Candidate[] = positions.map((pos) => {
    const ctx = contextScore(text, pos, exact.length, prefix, suffix);
    const posScore = 1 - Math.min(1, Math.abs(pos - expected) / span);
    return { pos, ctx, total: 0.85 * ctx + 0.15 * posScore };
  }).sort((a, b) => b.total - a.total);
  const best = cands[0]!;
  if (best.ctx < minContext(exact.length)) return { ok: false, reason: 'low-confidence' };
  const second = cands[1];
  if (second) {
    // Two candidates with equally good context are only distinguishable by
    // position; trust that solely when the message text is byte-identical.
    if (Math.abs(best.ctx - second.ctx) < 1e-9) {
      if (fingerprintMatches && best.pos === expected) return { ok: true, start: best.pos, end: best.pos + exact.length, method: 'exact-position', confidence: 1 };
      return { ok: false, reason: 'ambiguous' };
    }
    if (best.ctx - second.ctx < 0.1) return { ok: false, reason: 'ambiguous' };
  }
  return { ok: true, start: best.pos, end: best.pos + exact.length, method: 'context', confidence: Number(best.total.toFixed(3)) };
}

/** Whitespace-collapsed copy of `text` with a map from collapsed index to original index. */
export function normalizeWithMap(text: string): { norm: string; map: number[] } {
  let norm = '';
  const map: number[] = [];
  let inSpace = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (/\s/.test(ch)) {
      if (!inSpace) { norm += ' '; map.push(i); inSpace = true; }
    } else {
      norm += ch; map.push(i); inSpace = false;
    }
  }
  map.push(text.length);
  return { norm, map };
}

const collapse = (s: string) => s.replace(/\s+/g, ' ');

/**
 * Re-locate an anchor inside (possibly changed) message text.
 * Never guesses: ambiguity or weak context yields a failure, which the
 * caller records as "orphaned" so the annotation can be recovered manually.
 */
export function resolveAnchor(text: string, anchor: TextAnchor): AnchorMatch {
  if (!anchor.exact) return { ok: false, reason: 'not-found' };
  const fingerprintMatches = hashHex(text) === anchor.messageFingerprint;
  // Fast path: byte-identical message and offsets still point at the exact string.
  // (If the text changed at all, every candidate is scored — an offset match
  // alone could be a different copy of a repeated passage.)
  if (fingerprintMatches && text.slice(anchor.start, anchor.end) === anchor.exact) {
    return { ok: true, start: anchor.start, end: anchor.end, method: 'exact-position', confidence: 1 };
  }
  const expected = anchor.messageTextLength > 0 ? Math.round((anchor.start / anchor.messageTextLength) * text.length) : anchor.start;
  const direct = matchIn(text, anchor.exact, anchor.prefix, anchor.suffix, expected, fingerprintMatches);
  if (direct.ok || direct.reason === 'ambiguous') return direct;

  // Fallback: tolerate whitespace differences between renders.
  const { norm, map } = normalizeWithMap(text);
  const exactN = collapse(anchor.exact).trim();
  if (!exactN) return direct;
  const normExpected = map.findIndex((orig) => orig >= expected);
  const m = matchIn(norm, exactN, collapse(anchor.prefix), collapse(anchor.suffix), normExpected < 0 ? norm.length : normExpected, false);
  if (!m.ok) return direct.reason === 'not-found' ? m : direct;
  const start = map[m.start]!;
  const endIdx = map[m.end - 1]!;
  return { ok: true, start, end: endIdx + 1, method: 'normalized-context', confidence: m.confidence };
}

/**
 * Strict search used when the original message cannot be found (e.g. the
 * platform regenerated message ids). Accepts only a unique, near-perfect match.
 */
export function strictLocate(text: string, anchor: TextAnchor): { start: number; end: number } | 'ambiguous' | null {
  const positions = findAll(text, anchor.exact).filter((pos) =>
    contextScore(text, pos, anchor.exact.length, anchor.prefix, anchor.suffix) >= 0.9);
  if (positions.length === 1) return { start: positions[0]!, end: positions[0]! + anchor.exact.length };
  return positions.length > 1 ? 'ambiguous' : null;
}
