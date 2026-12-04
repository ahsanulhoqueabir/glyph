import JSZip from 'jszip';
import { PRODUCT_NAME } from '@/shared/constants';
import type { BackupFile } from '../import-export/backup-format';

export const ZIP_ENTRY = 'glyph-backup.json';
const MAX_JSON_BYTES = 256 * 1024 * 1024;

/** ZIP package: the backup JSON plus a human-readable manifest and README. */
export async function buildZip(backup: BackupFile): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(ZIP_ENTRY, JSON.stringify(backup));
  const { data: _data, ...meta } = backup;
  zip.file('manifest.json', JSON.stringify(meta, null, 2));
  zip.file('README.txt', [
    `${PRODUCT_NAME} backup`,
    '',
    `Exported: ${new Date(backup.exportedAt).toISOString()}`,
    `From device: ${backup.device.name || backup.device.id}`,
    `Records: ${backup.counts.conversations} conversations, ${backup.counts.annotations} highlights, ${backup.counts.notes} notes, ${backup.counts.bookmarks} bookmarks`,
    `Integrity: SHA-256 ${backup.checksum.value}`,
    '',
    'Import this file from the GLYPH dashboard (Backup → Import). Your data never leaves your devices unless you move this file yourself.',
  ].join('\n'));
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

function isZip(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/** Read a .json or .zip backup into a plain object (validation happens in the importer). */
export async function readBackupBytes(bytes: Uint8Array): Promise<unknown> {
  let text: string;
  if (isZip(bytes)) {
    const zip = await JSZip.loadAsync(bytes);
    const entry = zip.file(ZIP_ENTRY);
    if (!entry) throw new Error(`ZIP does not contain ${ZIP_ENTRY}`);
    const size = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
    if (typeof size === 'number' && size > MAX_JSON_BYTES) throw new Error('Backup is too large to import');
    text = await entry.async('string');
  } else {
    if (bytes.length > MAX_JSON_BYTES) throw new Error('Backup is too large to import');
    text = new TextDecoder().decode(bytes);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('File is not valid JSON');
  }
}
