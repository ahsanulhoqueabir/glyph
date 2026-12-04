import type { ApiErrorShape } from '@/services/api';
import type { ConversationIdentity } from '../types/identity';

export const RPC_CHANNEL = 'glyph-rpc';
export const EVENT_CHANNEL = 'glyph-event';
export const TAB_CHANNEL = 'glyph-tab';

export interface RpcRequest { channel: typeof RPC_CHANNEL; method: string; params: unknown }

export type GlyphEvent =
  | { channel: typeof EVENT_CHANNEL; type: 'data-changed'; conversationIds: string[] | 'all' }
  | { channel: typeof EVENT_CHANNEL; type: 'context-changed'; tabId?: number; context: TabContext };

/** Requests from extension pages to the content script of a tab. */
export type TabRequest =
  | { channel: typeof TAB_CHANNEL; type: 'get-context' }
  | { channel: typeof TAB_CHANNEL; type: 'scroll-to'; annotationId?: string; messageId?: string }
  | { channel: typeof TAB_CHANNEL; type: 'reanchor'; annotationId: string };

export interface TabContext {
  supported: boolean;
  platform: string | null;
  platformName: string | null;
  identity: ConversationIdentity | null;
  conversationId: string | null;
  restore: { anchored: number; orphaned: number; pending: number };
  /** Live restoration status per annotation id. */
  statuses: Record<string, 'anchored' | 'orphaned' | 'pending'>;
}

export class RpcError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'RpcError';
  }
  static from(e: ApiErrorShape): RpcError {
    return new RpcError(e.code, e.message);
  }
}
