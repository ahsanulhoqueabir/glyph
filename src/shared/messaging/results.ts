import type { SearchResult } from '@/core/search-engine';
import type { BackupFile } from '@/services/import-export/backup-format';
import type { ImportPreview, ImportResult } from '@/services/import-export/import';
import type { ConversationBundle, ConversationSummary, GlyphStats } from '@/services/query.service';
import type { Annotation, Bookmark, ConflictRecord, Conversation, DeviceRecord, GlyphSettings, Note } from '../types/models';

/** Result type of each RPC method. */
export interface ApiResults {
  'conversation.touch': Conversation | null;
  'conversation.bundle': ConversationBundle;
  'conversation.list': ConversationSummary[];
  'conversation.deleteAll': number;
  'annotation.create': { annotation: Annotation; note: Note | null };
  'annotation.setColor': Annotation;
  'annotation.reanchor': Annotation;
  'annotation.delete': void;
  'annotation.reportRestore': number;
  'note.setHighlightNote': Note | null;
  'note.setMessageNote': Note | null;
  'note.addConversationNote': Note;
  'note.update': Note | null;
  'note.delete': void;
  'bookmark.toggle': Bookmark | null;
  'bookmark.setLabel': Bookmark;
  'bookmark.delete': void;
  'search.query': SearchResult[];
  'stats.get': GlyphStats;
  'export.build': BackupFile;
  'import.preview': ImportPreview;
  'import.apply': ImportResult;
  'conflict.list': ConflictRecord[];
  'conflict.resolve': ConflictRecord;
  'settings.get': GlyphSettings;
  'settings.update': GlyphSettings;
  'device.info': { device: DeviceRecord | undefined; knownDevices: DeviceRecord[] };
}
