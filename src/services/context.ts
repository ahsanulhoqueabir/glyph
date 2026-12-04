import type { GlyphDB } from '@/database/db';
import { repositories, type Repositories } from '@/database/repositories/entity.repository';
import { ensureDevice } from '@/database/repositories/settings.repository';

export interface ServiceContext {
  db: GlyphDB;
  repos: Repositories;
  deviceId: string;
  now: () => number;
}

export async function createContext(db: GlyphDB, now: () => number = Date.now): Promise<ServiceContext> {
  const device = await ensureDevice(db);
  return { db, repos: repositories(db), deviceId: device.id, now };
}

export class GlyphError extends Error {
  constructor(readonly code: 'not-found' | 'invalid' | 'conflict' | 'unsupported', message: string) {
    super(message);
    this.name = 'GlyphError';
  }
}
