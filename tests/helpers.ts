import { GlyphDB } from '@/database/db';
import { createContext, type ServiceContext } from '@/services/context';
import type { ConversationIdentity } from '@/shared/types/identity';
import { createAnchor } from '@/core/anchor-engine/anchor';

let counter = 0;

/** A fresh, isolated "installation" (own DB + device id) with a controllable clock. */
export async function makeDevice(label = 'device'): Promise<ServiceContext & { tick: (ms?: number) => void; close: () => void }> {
  const db = new GlyphDB(`glyph-test-${label}-${++counter}-${Math.random().toString(36).slice(2)}`);
  let t = 1_700_000_000_000 + counter * 1000;
  const ctx = await createContext(db, () => t);
  return Object.assign(ctx, { tick: (ms = 1000) => { t += ms; }, close: () => db.close() });
}

export function identity(overrides: Partial<ConversationIdentity> = {}): ConversationIdentity {
  return {
    platform: 'chatgpt',
    externalId: '6751f0aa-1234-8000-9abc-0123456789ab',
    title: 'Rust ownership deep dive',
    url: 'https://chatgpt.com/c/6751f0aa-1234-8000-9abc-0123456789ab',
    projectId: null,
    projectName: null,
    ...overrides,
  };
}

export const MESSAGE_TEXT = 'Ownership is Rust\'s most unique feature. It enables memory safety without a garbage collector. Borrowing lets you reference data without taking ownership.';

export function anchorFor(text: string, needle: string, from = 0) {
  const start = text.indexOf(needle, from);
  if (start < 0) throw new Error(`needle not found: ${needle}`);
  const a = createAnchor(text, start, start + needle.length);
  if (!a) throw new Error('anchor failed');
  return a;
}
