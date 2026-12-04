import type { GlyphSettings, HighlightColor } from '../types/models';

declare const __GLYPH_VERSION__: string;
export const GLYPH_VERSION: string = typeof __GLYPH_VERSION__ !== 'undefined' ? __GLYPH_VERSION__ : '0.0.0';

export const PRODUCT_NAME = 'GLYPH';
export const PRODUCT_TAGLINE = 'Capture what matters. Keep what lasts.';
export const DB_NAME = 'glyph';

export const BACKUP_FORMAT = 'glyph-backup';
export const BACKUP_SCHEMA_VERSION = 1;

export const ANCHOR_CONTEXT_CHARS = 48;
export const EXCERPT_MAX_CHARS = 240;
export const NOTE_MAX_CHARS = 20_000;
export const REV_HISTORY_LIMIT = 100;

export const COLOR_LABELS: Record<HighlightColor, string> = {
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  pink: 'Pink',
  purple: 'Purple',
};

/** Highlight fills used in the page (semi-transparent, readable in light & dark). */
export const COLOR_FILLS: Record<HighlightColor, string> = {
  yellow: 'rgba(250, 204, 21, 0.38)',
  green: 'rgba(74, 222, 128, 0.32)',
  blue: 'rgba(96, 165, 250, 0.34)',
  pink: 'rgba(244, 114, 182, 0.32)',
  purple: 'rgba(167, 139, 250, 0.36)',
};

/** Solid swatches for UI chips. */
export const COLOR_SWATCHES: Record<HighlightColor, string> = {
  yellow: '#EAB308',
  green: '#22C55E',
  blue: '#3B82F6',
  pink: '#EC4899',
  purple: '#8B5CF6',
};

export const DEFAULT_SETTINGS: GlyphSettings = {
  theme: 'system',
  defaultColor: 'yellow',
  showMessageActions: true,
  deviceName: '',
};
