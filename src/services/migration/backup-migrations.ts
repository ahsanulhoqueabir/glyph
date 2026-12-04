import { BACKUP_FORMAT, BACKUP_SCHEMA_VERSION } from '@/shared/constants';

/**
 * Backup-file migrations: `MIGRATIONS[n]` upgrades a schemaVersion-n file to
 * n+1. Schema v1 is the first published format, so the table is empty today;
 * when the format changes, add an entry here and bump BACKUP_SCHEMA_VERSION.
 */
type Migration = (file: Record<string, unknown>) => Record<string, unknown>;
const MIGRATIONS: Record<number, Migration> = {};

export class BackupFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupFormatError';
  }
}

export function migrateBackup(raw: unknown): { file: Record<string, unknown>; fromVersion: number } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new BackupFormatError('Not a GLYPH backup: expected a JSON object.');
  const file = raw as Record<string, unknown>;
  if (file.format !== BACKUP_FORMAT) throw new BackupFormatError('Not a GLYPH backup: missing "glyph-backup" format marker.');
  const fromVersion = file.schemaVersion;
  if (typeof fromVersion !== 'number' || !Number.isInteger(fromVersion) || fromVersion < 1) {
    throw new BackupFormatError('Backup has an invalid schemaVersion.');
  }
  if (fromVersion > BACKUP_SCHEMA_VERSION) {
    throw new BackupFormatError(`This backup was made by a newer GLYPH (schema v${fromVersion}). Update GLYPH to import it.`);
  }
  let current = file;
  for (let v = fromVersion; v < BACKUP_SCHEMA_VERSION; v++) {
    const m = MIGRATIONS[v];
    if (!m) throw new BackupFormatError(`No migration available from backup schema v${v}.`);
    current = { ...m(current), schemaVersion: v + 1 };
  }
  return { file: current, fromVersion };
}
