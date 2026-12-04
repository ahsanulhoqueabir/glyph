// Writes dist/manifest.json. Version comes from package.json so the
// manifest, exports and UI always agree on the GLYPH version.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

// Only platforms whose adapters are implemented AND verified are listed here.
// Claude / Gemini / generic adapters exist in source but are intentionally
// not injected until they are verified (see docs/PLATFORM_ADAPTERS.md).
const SUPPORTED_MATCHES = ['https://chatgpt.com/*', 'https://chat.openai.com/*'];

const manifest = {
  manifest_version: 3,
  name: 'GLYPH',
  short_name: 'GLYPH',
  version: pkg.version,
  description: 'Your personal annotation layer for AI conversations. Capture what matters. Keep what lasts.',
  icons: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' },
  action: {
    default_title: 'GLYPH',
    default_popup: 'popup/index.html',
    default_icon: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png' },
  },
  side_panel: { default_path: 'sidepanel/index.html' },
  background: { service_worker: 'background.js', type: 'module' },
  permissions: ['sidePanel'],
  content_scripts: [
    {
      matches: SUPPORTED_MATCHES,
      js: ['content.js'],
      run_at: 'document_idle',
      all_frames: false,
    },
  ],
  options_ui: { page: 'dashboard/index.html#/settings', open_in_tab: true },
  content_security_policy: {
    extension_pages: "script-src 'self'; object-src 'self'",
  },
  minimum_chrome_version: '116',
};

writeFileSync(resolve(root, 'dist', 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`GLYPH manifest written (v${pkg.version})`);
