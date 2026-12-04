import { useRef, useState } from 'react';
import type { ImportPreview, ImportResult } from '@/services/import-export/import';
import { backupFileName } from '@/services/import-export/export';
import { buildZip, readBackupBytes } from '@/services/backup/zip';
import { useLiveQuery } from '@/shared/hooks';
import { api } from '@/shared/messaging/client';
import { Badge, Button, cx, Icon, Modal, Spinner } from '@/shared/ui/components';
import type { EntityType } from '@/shared/types/models';
import { formatRelativeTime } from '@/shared/utils/text';
import { navigate, PageHeader } from '../App';
import { downloadBytes } from '../download';

type Notify = (t: string, tone?: 'info' | 'error') => void;

const TYPES: { key: EntityType; label: string }[] = [
  { key: 'conversation', label: 'Conversations' },
  { key: 'annotation', label: 'Highlights' },
  { key: 'note', label: 'Notes' },
  { key: 'bookmark', label: 'Bookmarks' },
];

function Card({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <div className="text-[14px] font-semibold">{title}</div>
      <p className="text-[12.5px] text-muted mt-1 mb-4 leading-relaxed">{description}</p>
      {children}
    </section>
  );
}

export function BackupPage({ notify }: { notify: Notify }) {
  const conversations = useLiveQuery(() => api('conversation.list'));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [raw, setRaw] = useState<unknown>(null);
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const doExport = async (format: 'json' | 'zip', ids?: string[]) => {
    setBusy(`${format}${ids ? '-sel' : ''}`);
    try {
      const backup = await api('export.build', { conversationIds: ids });
      if (format === 'json') downloadBytes(JSON.stringify(backup, null, 2), backupFileName(backup, 'json'), 'application/json');
      else downloadBytes(await buildZip(backup), backupFileName(backup, 'zip'), 'application/zip');
      notify(`Exported ${backup.counts.annotations} highlights, ${backup.counts.notes} notes, ${backup.counts.bookmarks} bookmarks`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Export failed', 'error');
    } finally { setBusy(null); }
  };

  const onFile = async (file: File) => {
    setImportError(null); setPreview(null); setResult(null); setFileName(file.name); setBusy('preview');
    try {
      const data = await readBackupBytes(new Uint8Array(await file.arrayBuffer()));
      const p = await api('import.preview', { backup: data });
      setRaw(data); setPreview(p);
    } catch (e) {
      setImportError(e instanceof Error ? e.message : 'Could not read this file');
    } finally { setBusy(null); if (fileRef.current) fileRef.current.value = ''; }
  };

  const apply = async () => {
    setBusy('apply');
    try {
      const r = await api('import.apply', { backup: raw });
      setResult(r); setPreview(null); setRaw(null);
      notify(r.conflictsCreated ? `Imported with ${r.conflictsCreated} conflict(s) to review` : 'Import complete');
    } catch (e) {
      setImportError(e instanceof Error ? e.message : 'Import failed');
    } finally { setBusy(null); }
  };

  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="max-w-[980px]">
      <PageHeader title="Backup" subtitle="Move your annotations between computers and Chrome profiles. Files stay on your devices." />
      <div className="px-10 pb-12 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Export everything" description="A complete, portable backup including deletions, with a SHA-256 integrity checksum. ZIP adds a readable manifest.">
          <div className="flex gap-2">
            <Button variant="primary" icon="download" disabled={!!busy} onClick={() => doExport('zip')} data-testid="export-zip">{busy === 'zip' ? 'Exporting…' : 'Export ZIP'}</Button>
            <Button icon="download" disabled={!!busy} onClick={() => doExport('json')} data-testid="export-json">{busy === 'json' ? 'Exporting…' : 'Export JSON'}</Button>
          </div>
        </Card>

        <Card title="Import a backup" description="Choose a GLYPH .zip or .json file. You'll see exactly what changes before anything is written; existing data is never silently overwritten.">
          <input ref={fileRef} type="file" accept=".json,.zip,application/json,application/zip" className="hidden" data-testid="import-file"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); }} />
          <Button variant="primary" icon="upload" disabled={!!busy} onClick={() => fileRef.current?.click()}>{busy === 'preview' ? 'Reading…' : 'Choose file'}</Button>
          {importError && <div className="mt-3 text-[12.5px] text-danger flex gap-1.5" role="alert" data-testid="import-error"><Icon name="alert" size={14} className="mt-0.5 shrink-0" />{importError}</div>}
          {result && (
            <div className="mt-4 rounded-xl bg-surface-2 p-3 text-[12.5px]" data-testid="import-result">
              <div className="font-medium mb-1 flex items-center gap-1.5"><Icon name="check" size={14} className="text-success" />Import applied</div>
              <ResultLine result={result} />
              {result.conflictsCreated > 0 && <Button size="sm" className="mt-2" icon="merge" onClick={() => navigate('#/conflicts')}>Resolve {result.conflictsCreated} conflict(s)</Button>}
            </div>
          )}
        </Card>

        <div className="lg:col-span-2">
          <Card title="Export selected conversations" description="Pick conversations to share or move individually.">
            {!conversations.data ? <Spinner /> : !conversations.data.length ? <div className="text-[12.5px] text-faint">No conversations yet.</div> : (
              <>
                <div className="max-h-[280px] overflow-auto rounded-xl border border-line divide-y divide-[var(--g-border)]">
                  {conversations.data.map((c) => (
                    <label key={c.id} className="flex items-center gap-3 px-3 h-10 text-[13px] hover:bg-hover cursor-pointer">
                      <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} className="accent-[var(--g-ink)]" />
                      <span className="flex-1 truncate">{c.title || 'Untitled conversation'}</span>
                      {c.projectName && <Badge tone="accent">{c.projectName}</Badge>}
                      <span className="text-[11.5px] text-faint tabular-nums">{c.highlights + c.notes + c.bookmarks} items</span>
                    </label>
                  ))}
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <Button variant="primary" icon="download" disabled={!selected.size || !!busy} onClick={() => doExport('zip', [...selected])}>Export {selected.size || ''} as ZIP</Button>
                  <Button icon="download" disabled={!selected.size || !!busy} onClick={() => doExport('json', [...selected])}>JSON</Button>
                  {selected.size > 0 && <Button variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>}
                </div>
              </>
            )}
          </Card>
        </div>
      </div>

      <Modal open={!!preview} onClose={() => setPreview(null)} title="Import preview" wide
        footer={<><Button variant="ghost" onClick={() => setPreview(null)}>Cancel</Button><Button variant="primary" disabled={busy === 'apply'} onClick={apply} data-testid="import-apply">{busy === 'apply' ? 'Importing…' : 'Import'}</Button></>}>
        {preview && <PreviewBody preview={preview} fileName={fileName} />}
      </Modal>
    </div>
  );
}

function ResultLine({ result }: { result: ImportResult }) {
  const sum = (k: keyof ImportResult['applied']['note']) => TYPES.reduce((s, t) => s + result.applied[t.key][k], 0);
  return (
    <div className="text-muted leading-relaxed">
      {sum('new') + sum('new-tombstone')} added · {sum('update')} updated · {sum('delete')} deletions applied · {sum('identical')} unchanged ·
      {' '}{sum('local-newer')} kept (local newer) · {sum('duplicate')} duplicates skipped · {result.conflictsCreated} conflicts
      {result.stubsCreated > 0 && ` · ${result.stubsCreated} missing conversation(s) recreated`}
    </div>
  );
}

function PreviewBody({ preview, fileName }: { preview: ImportPreview; fileName: string }) {
  const cols: { key: keyof ImportPreview['byType']['note']; label: string; tone?: string }[] = [
    { key: 'new', label: 'New' }, { key: 'update', label: 'Updated' }, { key: 'delete', label: 'Deleted' },
    { key: 'identical', label: 'Unchanged' }, { key: 'local-newer', label: 'Local newer' }, { key: 'duplicate', label: 'Duplicate' },
    { key: 'conflict', label: 'Conflicts', tone: 'text-accent' },
  ];
  return (
    <div className="flex flex-col gap-4 text-[13px]" data-testid="import-preview">
      <div className="grid grid-cols-[110px_1fr] gap-x-6 gap-y-1.5 text-[12.5px]">
        <div className="text-muted">File</div><div className="truncate">{fileName}</div>
        <div className="text-muted">From device</div><div>{preview.source.deviceName || preview.source.deviceId.slice(0, 8)} {preview.sameDevice && <Badge>this device</Badge>}</div>
        <div className="text-muted">Exported</div><div>{new Date(preview.source.exportedAt).toLocaleString()} ({formatRelativeTime(preview.source.exportedAt)})</div>
        <div className="text-muted">Format</div><div>Schema v{preview.source.schemaVersion} · GLYPH {preview.source.extensionVersion} · {preview.source.scope.type === 'all' ? 'full backup' : `${preview.source.scope.conversationIds.length} selected conversation(s)`}</div>
        <div className="text-muted">Integrity</div><div className="text-success inline-flex items-center gap-1"><Icon name="check" size={13} />Checksum verified</div>
      </div>
      <table className="w-full text-[12.5px] tabular-nums">
        <thead><tr className="text-faint text-left"><th className="font-medium py-1.5" />{cols.map((c) => <th key={c.key} className="font-medium py-1.5 text-right">{c.label}</th>)}</tr></thead>
        <tbody>
          {TYPES.map((t) => {
            const row = preview.byType[t.key];
            return (
              <tr key={t.key} className="border-t border-line">
                <td className="py-2">{t.label}</td>
                {cols.map((c) => {
                  const v = c.key === 'new' ? row.new + row['new-tombstone'] : c.key === 'identical' ? row.identical + row['auto-merged'] : row[c.key];
                  return <td key={c.key} className={cx('py-2 text-right', v ? (c.tone ?? 'text-fg') : 'text-faint')}>{v}</td>;
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {preview.conflicts.length > 0 && (
        <div className="rounded-xl border border-[color-mix(in_srgb,var(--g-accent)_30%,transparent)] bg-[color-mix(in_srgb,var(--g-accent)_6%,transparent)] p-3 text-[12.5px] leading-relaxed">
          <div className="font-medium mb-0.5">{preview.conflicts.length} record(s) were changed on both devices.</div>
          Your local versions stay untouched. After importing, you'll choose for each: keep local, use imported, keep both, or merge manually.
        </div>
      )}
      {preview.missingConversations.length > 0 && (
        <div className="text-[12.5px] text-muted">{preview.missingConversations.length} referenced conversation(s) are not in this backup or on this device; GLYPH will recreate placeholders so nothing is lost.</div>
      )}
    </div>
  );
}
