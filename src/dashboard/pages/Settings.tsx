import { useEffect, useState } from 'react';
import { useLiveQuery } from '@/shared/hooks';
import { api } from '@/shared/messaging/client';
import { Badge, ColorPicker, cx, Input, Spinner } from '@/shared/ui/components';
import { GLYPH_VERSION, PRODUCT_TAGLINE } from '@/shared/constants';
import type { GlyphSettings, ThemePreference } from '@/shared/types/models';
import { formatRelativeTime } from '@/shared/utils/text';
import { PageHeader } from '../App';

type Notify = (t: string, tone?: 'info' | 'error') => void;

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-4 border-t border-line first:border-t-0">
      <div><div className="text-[13px] font-medium">{label}</div>{hint && <div className="text-[12px] text-muted mt-0.5">{hint}</div>}</div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SettingsPage({ notify }: { notify: Notify }) {
  const settings = useLiveQuery(() => api('settings.get'));
  const device = useLiveQuery(() => api('device.info'));
  const [name, setName] = useState('');
  useEffect(() => { if (device.data?.device) setName(settings.data?.deviceName || device.data.device.name); }, [device.data, settings.data]);
  const update = async (patch: Partial<GlyphSettings>) => {
    try { await api('settings.update', patch); } catch (e) { notify(e instanceof Error ? e.message : 'Could not save', 'error'); }
  };
  const s = settings.data;
  if (!s) return <div className="p-10"><Spinner /></div>;
  return (
    <div className="max-w-[760px]">
      <PageHeader title="Settings" />
      <div className="px-10 pb-12 flex flex-col gap-5">
        <section className="rounded-2xl border border-line bg-surface px-5">
          <Row label="Appearance" hint="Applies to the side panel, popup and dashboard.">
            <div className="flex p-0.5 rounded-lg bg-surface-2 border border-line">
              {(['system', 'light', 'dark'] as ThemePreference[]).map((t) => (
                <button key={t} type="button" onClick={() => update({ theme: t })} className={cx('h-7 px-3 rounded-md text-[12.5px] capitalize', s.theme === t ? 'bg-surface shadow-soft text-fg' : 'text-muted')}>{t}</button>
              ))}
            </div>
          </Row>
          <Row label="Default highlight color" hint="Used when adding a note straight from the toolbar."><ColorPicker value={s.defaultColor} onChange={(c) => update({ defaultColor: c })} /></Row>
          <Row label="Message actions" hint="Show bookmark and note buttons when hovering a message.">
            <input type="checkbox" className="size-4 accent-[var(--g-ink)]" checked={s.showMessageActions} onChange={(e) => update({ showMessageActions: e.target.checked })} aria-label="Show message actions" />
          </Row>
        </section>

        <section className="rounded-2xl border border-line bg-surface px-5">
          <Row label="Device name" hint="Shown in backups and conflict details on other computers.">
            <div className="flex gap-2 w-[260px]"><Input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => update({ deviceName: name.trim() })} maxLength={100} /></div>
          </Row>
          <Row label="Device ID" hint="Stable identifier for this GLYPH installation."><code className="text-[11.5px] text-muted">{device.data?.device?.id}</code></Row>
          {device.data && device.data.knownDevices.length > 1 && (
            <div className="py-4 border-t border-line">
              <div className="text-[13px] font-medium mb-2">Known devices</div>
              {device.data.knownDevices.map((d) => (
                <div key={d.id} className="flex items-center gap-2 text-[12.5px] h-7">
                  <span>{d.name}</span>{d.isLocal ? <Badge>this device</Badge> : null}
                  <span className="ml-auto text-faint">last backup {formatRelativeTime(d.lastSeenAt)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-line bg-surface p-5 text-[12.5px] text-muted leading-relaxed">
          <div className="text-[13px] font-medium text-fg mb-1">Privacy</div>
          GLYPH is local-first. Highlights, notes and bookmarks are stored in this browser's IndexedDB only. GLYPH has no servers,
          makes no network requests, and collects no telemetry or analytics. Data leaves this device only when you export a backup file yourself.
          <div className="mt-3 text-faint">GLYPH v{GLYPH_VERSION} — {PRODUCT_TAGLINE}</div>
        </section>
      </div>
    </div>
  );
}
