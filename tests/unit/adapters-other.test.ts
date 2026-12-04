import { describe, expect, it } from 'vitest';
import { parseClaudePath } from '@/adapters/claude/claude.adapter';
import { parseGeminiPath } from '@/adapters/gemini/gemini.adapter';
import { adapterFor } from '@/adapters/registry';
import { canonicalPageKey } from '@/adapters/generic/generic.adapter';

describe('experimental adapters', () => {
  it('parse Claude and Gemini conversation URLs', () => {
    expect(parseClaudePath('/chat/0f8fad5b-d9cb-469f-a165-70867728950e')?.conversationId).toBe('0f8fad5b-d9cb-469f-a165-70867728950e');
    expect(parseClaudePath('/new')).toBeNull();
    expect(parseGeminiPath('/app/8a7c2f9d1e3b')?.conversationId).toBe('8a7c2f9d1e3b');
    expect(parseGeminiPath('/u/1/app/8a7c2f9d1e3b')?.conversationId).toBe('8a7c2f9d1e3b');
    expect(parseGeminiPath('/app')).toBeNull();
  });

  it('are never activated unless explicitly requested', () => {
    expect(adapterFor(new URL('https://chatgpt.com/c/abc'))?.id).toBe('chatgpt');
    expect(adapterFor(new URL('https://claude.ai/chat/0f8fad5b-d9cb-469f-a165-70867728950e'))).toBeNull();
    expect(adapterFor(new URL('https://gemini.google.com/app/8a7c2f9d1e3b'))).toBeNull();
    expect(adapterFor(new URL('https://example.com/'))).toBeNull();
    expect(adapterFor(new URL('https://claude.ai/chat/x'), true)?.id).toBe('claude');
  });

  it('generic adapter keys pages by canonical URL (hash fragment ignored)', () => {
    expect(canonicalPageKey(new URL('https://ex.com/a?b=1#x'))).toBe(canonicalPageKey(new URL('https://ex.com/a?b=1#y')));
  });
});
