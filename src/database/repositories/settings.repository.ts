import type { GlyphDB } from '../db';
import { DEFAULT_SETTINGS } from '@/shared/constants';
import type { DeviceRecord, GlyphSettings } from '@/shared/types/models';
import { uuid } from '@/shared/utils/id';

const DEVICE_ID_KEY = 'deviceId';
const SETTINGS_KEY = 'preferences';

export function defaultDeviceName(): string {
  const nav = (globalThis as { navigator?: Navigator & { userAgentData?: { platform?: string } } }).navigator;
  const platform = nav?.userAgentData?.platform || nav?.platform || 'Unknown OS';
  return `Chrome on ${platform}`;
}

/** Returns this installation's stable device id, creating it on first use. */
export async function ensureDevice(db: GlyphDB): Promise<DeviceRecord> {
  return db.transaction('rw', db.settings, db.devices, async () => {
    const existing = await db.settings.get(DEVICE_ID_KEY);
    const now = Date.now();
    if (existing && typeof existing.value === 'string') {
      const device = await db.devices.get(existing.value);
      if (device) return device;
      const rebuilt: DeviceRecord = { id: existing.value, name: defaultDeviceName(), isLocal: 1, firstSeenAt: now, lastSeenAt: now };
      await db.devices.put(rebuilt);
      return rebuilt;
    }
    const device: DeviceRecord = { id: uuid(), name: defaultDeviceName(), isLocal: 1, firstSeenAt: now, lastSeenAt: now };
    await db.settings.put({ key: DEVICE_ID_KEY, value: device.id });
    await db.devices.put(device);
    return device;
  });
}

export async function getSettings(db: GlyphDB): Promise<GlyphSettings> {
  const row = await db.settings.get(SETTINGS_KEY);
  const stored = (row?.value ?? {}) as Partial<GlyphSettings>;
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function updateSettings(db: GlyphDB, patch: Partial<GlyphSettings>): Promise<GlyphSettings> {
  return db.transaction('rw', db.settings, db.devices, async () => {
    const next = { ...(await getSettings(db)), ...patch };
    await db.settings.put({ key: SETTINGS_KEY, value: next });
    if (patch.deviceName !== undefined) {
      const id = (await db.settings.get(DEVICE_ID_KEY))?.value;
      if (typeof id === 'string') await db.devices.update(id, { name: patch.deviceName || defaultDeviceName() });
    }
    return next;
  });
}
