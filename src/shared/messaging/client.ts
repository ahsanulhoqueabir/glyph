import type { ApiResponse } from '@/services/api';
import type { ApiMethod, ApiParams } from '../schemas/api';
import type { ApiResults } from './results';
import { RPC_CHANNEL, RpcError, type RpcRequest } from './protocol';

/**
 * Typed RPC client used by the content script and all extension pages.
 * All data lives in the extension origin's IndexedDB, owned by the
 * background service worker.
 */
export async function api<M extends ApiMethod>(method: M, params?: ApiParams<M>): Promise<ApiResults[M]> {
  const req: RpcRequest = { channel: RPC_CHANNEL, method, params: params ?? {} };
  let res: ApiResponse | undefined;
  try {
    res = await chrome.runtime.sendMessage(req);
  } catch (e) {
    throw new RpcError('disconnected', e instanceof Error ? e.message : 'GLYPH background is unavailable');
  }
  if (!res) throw new RpcError('disconnected', 'No response from GLYPH background');
  if (!res.ok) throw RpcError.from(res.error);
  return res.result as ApiResults[M];
}
