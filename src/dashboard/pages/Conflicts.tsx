import { useState } from 'react';
import { useLiveQuery } from '@/shared/hooks';
import { api } from '@/shared/messaging/client';
import { Badge, Button, ColorDot, ColorPicker, EmptyState, Input, Spinner, Textarea } from '@/shared/ui/components';
import type { Annotation, Bookmark, ConflictRecord, ConflictResolution, HighlightColor, Note, SyncEntity } from '@/shared/types/models';
import { formatRelativeTime } from '@/shared/utils/text';
import { PageHeader } from '../App';

type Notify = (t: string, tone?: 'info' | 'error') => void;

const TYPE_LABEL = { annotation: 'Highlight', note: 'Note', bookmark: 'Bookmark', conversation: 'Conversation' } as const;

function Side({ label, rec, type, device }: { label: string; rec: SyncEntity; type: ConflictRecord['entityType']; device: string }) {
  return (
    <div className="flex-1 min-w-0 rounded-xl border border-line bg-surface-2 p-3">
      <div className="flex items-center justify-between mb-2">
        <div className="eyebrow">{label}</div>
        <div className="text-[11px] text-faint">v{rec.version} · {device} · {formatRelativeTime(rec.updatedAt)}</div>
      </div>
      {rec.deleted ? <Badge tone="warn">Deleted</Badge> : (
        <div className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">
          {type === 'note' && (rec as Note).body}
          {type === 'bookmark' && <>{(rec as Bookmark).label && <div className="font-medium">{(rec as Bookmark).label}</div>}<div className="text-muted clamp-3">{(rec as Bookmark).excerpt}</div></>}
          {type === 'annotation' && <div className="flex gap-2"><ColorDot color={(rec as Annotation).color} /><span className="clamp-3">{(rec as Annotation).anchor.exact}</span></div>}
        </div>
      )}
    </div>
  );
}

function ManualMerge({ c, onDone, notify }: { c: ConflictRecord; onDone: () => void; notify: Notify }) {
  const l = c.local as SyncEntity & Partial<Note & Bookmark & Annotation>;
  const i = c.imported as SyncEntity & Partial<Note & Bookmark & Annotation>;
  const [body, setBody] = useState(() => [l.deleted ? '' : l.body, i.deleted ? '' : i.body].filter((s) => s && s.trim()).filter((s, idx, arr) => arr.indexOf(s) === idx).join('\n\n— merged —\n\n'));
  const [label, setLabel] = useState(() => [l.label, i.label].filter(Boolean).filter((s, idx, arr) => arr.indexOf(s) === idx).join(' / '));
  const [color, setColor] = useState<HighlightColor>((l.deleted ? i.color : l.color) ?? 'yellow');
  const [anchorFrom, setAnchorFrom] = useState<'local' | 'imported'>(l.deleted ? 'imported' : 'local');
  const submit = async () => {
    let manual: Record<string, unknown>;
    if (c.entityType === 'note') manual = { body };
    else if (c.entityType === 'bookmark') manual = { label };
    else {
      const src = (anchorFrom === 'local' ? c.local : c.imported) as Annotation;
      manual = { color, messageId: src.messageId, anchor: src.anchor };
    }
    try { await api('conflict.resolve', { id: c.id, resolution: 'merge-manual', manual }); notify('Merged'); onDone(); }
    catch (e) { notify(e instanceof Error ? e.message : 'Merge failed', 'error'); }
  };
  return (
    <div className="mt-3 rounded-xl border border-line p-3 flex flex-col gap-2.5">
      <div className="eyebrow">Manual merge</div>
      {c.entityType === 'note' && <Textarea rows={6} value={body} onChange={(e) => setBody(e.target.value)} data-testid="merge-body" />}
      {c.entityType === 'bookmark' && <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Bookmark label" />}
      {c.entityType === 'annotation' && (
        <div className="flex flex-col gap-2 text-[12.5px]">
          <div className="flex items-center gap-3"><span className="text-muted w-20">Color</span><ColorPicker value={color} onChange={setColor} /></div>
          <div className="flex items-center gap-3"><span className="text-muted w-20">Text from</span>
            <label className="inline-flex items-center gap-1.5"><input type="radio" checked={anchorFrom === 'local'} disabled={!!c.local.deleted} onChange={() => setAnchorFrom('local')} />Local</label>
            <label className="inline-flex items-center gap-1.5"><input type="radio" checked={anchorFrom === 'imported'} disabled={!!c.imported.deleted} onChange={() => setAnchorFrom('imported')} />Imported</label>
          </div>
        </div>
      )}
      <div className="flex justify-end gap-1.5"><Button size="sm" variant="ghost" onClick={onDone}>Cancel</Button><Button size="sm" variant="primary" onClick={submit} data-testid="merge-save">Save merge</Button></div>
    </div>
  );
}

function ConflictCard({ c, notify, devices }: { c: ConflictRecord; notify: Notify; devices: Map<string, string> }) {
  const [merging, setMerging] = useState(false);
  const [busy, setBusy] = useState(false);
  const resolve = async (resolution: ConflictResolution) => {
    setBusy(true);
    try { await api('conflict.resolve', { id: c.id, resolution }); notify('Conflict resolved'); }
    catch (e) { notify(e instanceof Error ? e.message : 'Could not resolve', 'error'); }
    finally { setBusy(false); }
  };
  const dev = (id: string) => devices.get(id) ?? id.slice(0, 8);
  return (
    <div className="rounded-2xl border border-line bg-surface p-4" data-testid="conflict-card">
      <div className="flex items-center gap-2 mb-3">
        <Badge>{TYPE_LABEL[c.entityType]}</Badge>
        <Badge tone={c.kind === 'edit-vs-delete' ? 'warn' : 'accent'}>{c.kind === 'edit-vs-delete' ? 'Edited on one device, deleted on the other' : 'Edited on both devices'}</Badge>
        <span className="ml-auto text-[11.5px] text-faint">Detected {formatRelativeTime(c.detectedAt)}</span>
      </div>
      <div className="flex gap-3">
        <Side label="On this device" rec={c.local} type={c.entityType} device={dev(c.local.updatedBy)} />
        <Side label="Imported" rec={c.imported} type={c.entityType} device={dev(c.imported.updatedBy)} />
      </div>
      {merging ? <ManualMerge c={c} notify={notify} onDone={() => setMerging(false)} /> : (
        <div className="flex flex-wrap gap-2 mt-3">
          <Button size="sm" disabled={busy} onClick={() => resolve('keep-local')} data-testid="keep-local">Keep local</Button>
          <Button size="sm" disabled={busy} onClick={() => resolve('use-imported')} data-testid="use-imported">Use imported</Button>
          <Button size="sm" disabled={busy} onClick={() => resolve('keep-both')} data-testid="keep-both">Keep both</Button>
          <Button size="sm" disabled={busy} icon="merge" onClick={() => setMerging(true)} data-testid="merge-manual">Merge manually</Button>
        </div>
      )}
    </div>
  );
}

export function ConflictsPage({ notify }: { notify: Notify }) {
  const open = useLiveQuery(() => api('conflict.list', { status: 'open' }));
  const resolved = useLiveQuery(() => api('conflict.list', { status: 'resolved' }));
  const devices = useLiveQuery(() => api('device.info'));
  const names = new Map((devices.data?.knownDevices ?? []).map((d) => [d.id, d.isLocal ? `${d.name} (this device)` : d.name]));
  const [showHistory, setShowHistory] = useState(false);
  return (
    <div className="max-w-[980px]">
      <PageHeader title="Conflicts" subtitle="Records changed independently on two devices. Nothing is overwritten until you decide." />
      <div className="px-10 pb-12 flex flex-col gap-3">
        {!open.data ? <Spinner /> : open.data.length === 0 ? (
          <EmptyState icon="check" title="No conflicts">When an import contains changes that clash with yours, they'll wait here for your decision.</EmptyState>
        ) : open.data.map((c) => <ConflictCard key={c.id} c={c} notify={notify} devices={names} />)}
        {!!resolved.data?.length && (
          <div className="mt-6">
            <Button variant="ghost" size="sm" onClick={() => setShowHistory((v) => !v)}>{showHistory ? 'Hide' : 'Show'} resolved history ({resolved.data.length})</Button>
            {showHistory && (
              <div className="mt-2 rounded-xl border border-line divide-y divide-[var(--g-border)] bg-surface">
                {resolved.data.map((c) => (
                  <div key={c.id} className="px-4 h-10 flex items-center gap-3 text-[12.5px]">
                    <Badge>{TYPE_LABEL[c.entityType]}</Badge>
                    <span className="text-muted">{c.resolution?.replace('-', ' ')}</span>
                    <span className="ml-auto text-faint">{c.resolvedAt ? formatRelativeTime(c.resolvedAt) : ''}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
