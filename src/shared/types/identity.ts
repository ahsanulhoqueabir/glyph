import type { PlatformId } from './models';

/** What an adapter extracts from the live page to identify a conversation. */
export interface ConversationIdentity {
  platform: PlatformId;
  externalId: string;
  title: string;
  url: string;
  projectId: string | null;
  projectName: string | null;
}

export function conversationKey(platform: PlatformId, externalId: string): string {
  return `${platform}:${externalId}`;
}

export function parseConversationKey(key: string): { platform: string; externalId: string } | null {
  const i = key.indexOf(':');
  if (i <= 0 || i === key.length - 1) return null;
  return { platform: key.slice(0, i), externalId: key.slice(i + 1) };
}
