import type { PlatformAdapter } from './base.adapter';
import { ChatGptAdapter } from './chatgpt/chatgpt.adapter';
import { ClaudeAdapter } from './claude/claude.adapter';
import { GeminiAdapter } from './gemini/gemini.adapter';
import { GenericAdapter } from './generic/generic.adapter';

/** All adapters, most specific first. */
export const ALL_ADAPTERS: PlatformAdapter[] = [new ChatGptAdapter(), new ClaudeAdapter(), new GeminiAdapter(), new GenericAdapter()];

/**
 * Pick the adapter for a URL. Only `supported` adapters are returned unless
 * `includeExperimental` is set — GLYPH never activates on a platform whose
 * adapter has not been verified.
 */
export function adapterFor(url: URL, includeExperimental = false): PlatformAdapter | null {
  for (const a of ALL_ADAPTERS) {
    if (a.status !== 'supported' && !includeExperimental) continue;
    if (a.matches(url)) return a;
  }
  return null;
}
