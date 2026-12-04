import type { ConversationIdentity } from '@/shared/types/identity';
import { conversationKey } from '@/shared/types/identity';

/** Primary key for a conversation; stable across URLs, titles and projects. */
export function identityKey(identity: ConversationIdentity): string {
  return conversationKey(identity.platform, identity.externalId);
}

/** Two identities refer to the same conversation iff platform + external id match. */
export function sameConversation(a: ConversationIdentity | null, b: ConversationIdentity | null): boolean {
  if (!a || !b) return a === b;
  return a.platform === b.platform && a.externalId === b.externalId;
}
