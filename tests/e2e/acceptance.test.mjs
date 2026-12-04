/**
 * GLYPH end-to-end acceptance test.
 *
 * Loads the BUILT extension (dist/) into real Chromium via Playwright and
 * drives it against a fake chatgpt.com served through request routing
 * (tests/e2e/fake-chatgpt.html mirrors the DOM attributes GLYPH relies on).
 * The real ChatGPT cannot be reached/logged into from CI, so this verifies
 * GLYPH's behaviour, not ChatGPT's current markup.
 *
 * Run: npm run test:e2e
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(here, '../../dist');
const FAKE = readFileSync(join(here, 'fake-chatgpt.html'), 'utf8');
const SHOTS = process.env.GLYPH_SHOTS ?? '';
const WORK = mkdtempSync(join(tmpdir(), 'glyph-e2e-'));

const C1 = 'aaaa1111-0000-4000-8000-000000000001';
const C2 = 'bbbb2222-0000-4000-8000-000000000002'; // project conversation
const C3 = 'cccc3333-0000-4000-8000-000000000003';
const PROJECT = 'g-p-67a1b2c3d4e5f60718293a4b5c6d7e8f';

async function launch(name) {
  const ctx = await chromium.launchPersistentContext(join(WORK, name), {
    headless: true, channel: 'chromium', viewport: { width: 1280, height: 860 }, acceptDownloads: true,
    args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
  });
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const extId = new URL(sw.url()).host;
  await ctx.route('https://chatgpt.com/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.includes('.')) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: 'text/html', body: FAKE });
  });
  const ext = await ctx.newPage();
  await ext.goto(`chrome-extension://${extId}/dashboard/index.html`);
  return { ctx, extId, ext };
}

const rpc = (page, method, params = {}) => page.evaluate(async ([m, p]) => {
  const r = await chrome.runtime.sendMessage({ channel: 'glyph-rpc', method: m, params: p });
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.result;
}, [method, params]);

/** Ask the content script of the chat tab for its live context. */
async function tabCtx(dev, chat) {
  await chat.bringToFront();
  return dev.ext.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const ctx = await chrome.tabs.sendMessage(tab.id, { channel: 'glyph-tab', type: 'get-context' });
    return { tabId: tab.id, ...ctx };
  });
}

async function waitForAnchored(dev, chat, n, label) {
  let last;
  for (let i = 0; i < 40; i++) {
    last = await tabCtx(dev, chat);
    if (last.restore.anchored === n) return last;
    await chat.waitForTimeout(150);
  }
  assert.fail(`${label}: expected ${n} anchored, got ${JSON.stringify(last?.restore)}`);
}

/** Programmatic text selection (like a user drag) inside one message, then mouseup. */
async function select(chat, messageId, needle) {
  await chat.evaluate(([mid, text]) => {
    const root = document.querySelector(`[data-message-id="${mid}"]`);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const segs = []; let all = '';
    for (let n = walker.nextNode(); n; n = walker.nextNode()) { segs.push([n, all.length]); all += n.data; }
    const i = all.indexOf(text);
    if (i < 0) throw new Error('text not found: ' + text);
    const at = (pos, isEnd) => {
      for (const [n, start] of segs) if (isEnd ? pos > start && pos <= start + n.data.length : pos >= start && pos < start + n.data.length) return [n, pos - start];
      throw new Error('offset');
    };
    const r = document.createRange();
    r.setStart(...at(i, false)); r.setEnd(...at(i + text.length, true));
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    const b = r.getBoundingClientRect();
    root.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: b.right, clientY: b.bottom }));
  }, [messageId, needle]);
}

/** Count painted ranges per GLYPH highlight (CSS Custom Highlight API registry). */
const painted = (chat) => chat.evaluate(() => {
  const out = {};
  for (const c of ['yellow', 'green', 'blue', 'pink', 'purple']) out[c] = CSS.highlights.get(`glyph-${c}`)?.size ?? 0;
  return out;
});

const shot = async (page, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, `${name}.png`) }); } };

let A; let B;
let exportPath;

before(async () => { A = await launch('profile-A'); });
after(async () => { await A?.ctx.close(); await B?.ctx.close(); rmSync(WORK, { recursive: true, force: true }); });

test('1–9: highlight, note, bookmark, conversation note, SPA navigation and reload restoration', async () => {
  const chat = await A.ctx.newPage();
  await chat.goto(`https://chatgpt.com/c/${C1}`);
  await chat.waitForSelector('glyph-root', { state: 'attached' });

  // 3. Highlight selected text (spans a <strong>).
  await select(chat, 'aaaa-a1', 'enables memory safety without');
  const toolbar = chat.locator('[data-glyph-toolbar="create"]');
  await toolbar.waitFor();
  await shot(chat, '01-toolbar');
  await toolbar.locator('[data-color="yellow"]').click();
  await waitForAnchored(A, chat, 1, 'after create');
  assert.equal((await painted(chat)).yellow, 1, 'highlight painted via CSS Custom Highlight API');
  assert.equal(await chat.evaluate(() => getSelection().isCollapsed), true);

  // Page DOM untouched: no wrapper elements were inserted into the message.
  assert.equal(await chat.locator('[data-message-id="aaaa-a1"] mark, [data-message-id="aaaa-a1"] [data-glyph-ui]').count(), 0);

  // 4. Attach a note via the floating toolbar of a second highlight.
  await select(chat, 'aaaa-a2', 'reference data without taking ownership');
  await toolbar.waitFor();
  await toolbar.locator('[data-action="note"]').click();
  const editor = chat.locator('[data-glyph-editor]');
  await editor.locator('textarea').fill('Borrowing = temporary access, owner keeps responsibility.');
  await shot(chat, '02-note-editor');
  await editor.locator('[data-action="save"]').click();
  await waitForAnchored(A, chat, 2, 'after note highlight');

  // Click an existing highlight → edit toolbar → recolor to green.
  const box = await chat.evaluate(() => {
    const p = document.querySelector('[data-message-id="aaaa-a1"] strong');
    const b = p.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  await chat.mouse.click(box.x, box.y);
  const editBar = chat.locator('[data-glyph-toolbar="edit"]');
  await editBar.waitFor();
  await editBar.locator('[data-color="green"]').click();
  await chat.waitForFunction(() => (CSS.highlights.get('glyph-green')?.size ?? 0) === 1);

  // 5. Bookmark a message via the hover actions.
  await chat.hover('[data-message-id="aaaa-a2"] p');
  await chat.locator('[data-glyph-pill] [data-action="bookmark"]').click();
  await chat.waitForFunction(() => true);
  let bundle;
  for (let i = 0; i < 20; i++) { bundle = await rpc(A.ext, 'conversation.bundle', { conversationId: `chatgpt:${C1}` }); if (bundle.bookmarks.length) break; await chat.waitForTimeout(100); }
  assert.equal(bundle.bookmarks.length, 1);
  assert.equal(bundle.bookmarks[0].messageId, 'aaaa-a2');
  assert.equal(bundle.annotations.length, 2);
  assert.deepEqual(bundle.annotations.map((a) => a.color).sort(), ['green', 'yellow']);
  assert.equal(bundle.notes.filter((n) => n.kind === 'highlight').length, 1);
  assert.equal(bundle.conversation.title, 'Rust ownership deep dive');

  // Side panel (bound to the chat tab) lists the current conversation.
  const { tabId } = await tabCtx(A, chat);
  const panel = await A.ctx.newPage();
  await panel.setViewportSize({ width: 400, height: 860 });
  await panel.goto(`chrome-extension://${A.extId}/sidepanel/index.html?tabId=${tabId}`);
  await panel.getByTestId('panel-title').filter({ hasText: 'Rust ownership deep dive' }).waitFor();
  assert.equal(await panel.getByTestId('highlight-item').count(), 2);
  await shot(panel, '03-sidepanel');

  // 6. Add a conversation note through the side panel UI.
  await panel.getByRole('tab', { name: /Notes/ }).click();
  await panel.getByTestId('add-conversation-note').click();
  await panel.locator('textarea').fill('Overall: ownership + borrowing = memory safety without GC.');
  await panel.getByRole('button', { name: 'Add note' }).click();
  await panel.getByText('Overall: ownership + borrowing').waitFor();
  await shot(panel, '04-sidepanel-notes');

  // 7–8. Navigate away (SPA) and return; annotations restore automatically.
  await chat.bringToFront();
  await chat.click(`nav a[href="/c/${C3}"]`);
  await chat.waitForFunction((id) => location.pathname.endsWith(id), C3);
  const away = await waitForAnchored(A, chat, 0, 'other conversation');
  assert.equal(away.conversationId, `chatgpt:${C3}`);
  assert.deepEqual(await painted(chat), { yellow: 0, green: 0, blue: 0, pink: 0, purple: 0 });
  await chat.goBack();
  const back = await waitForAnchored(A, chat, 2, 'after back navigation');
  assert.equal(back.conversationId, `chatgpt:${C1}`);
  assert.equal(back.restore.orphaned, 0);

  // 9. Full reload restores again.
  await chat.reload();
  await chat.waitForSelector('glyph-root', { state: 'attached' });
  await waitForAnchored(A, chat, 2, 'after reload');
  const p = await painted(chat);
  assert.equal(p.green + p.yellow, 2);
  await shot(chat, '05-restored');

  // Orphan safety: if the highlighted text is edited away, the highlight is NOT
  // attached elsewhere — it becomes orphaned and is preserved for recovery.
  await chat.evaluate(() => window.__fake.edit('aaaa-a2', '<div class="markdown prose"><p>Borrowing was rewritten entirely here.</p></div>'));
  let ctxNow;
  for (let i = 0; i < 30; i++) { ctxNow = await tabCtx(A, chat); if (ctxNow.restore.orphaned === 1) break; await chat.waitForTimeout(150); }
  assert.deepEqual([ctxNow.restore.anchored, ctxNow.restore.orphaned], [1, 1]);
  const stored = await rpc(A.ext, 'conversation.bundle', { conversationId: `chatgpt:${C1}` });
  assert.equal(stored.annotations.length, 2, 'orphaned highlight is preserved');

  // Manual recovery: select replacement text, then Re-anchor.
  const orphan = stored.annotations.find((a) => a.messageId === 'aaaa-a2');
  await select(chat, 'aaaa-a2', 'rewritten entirely');
  const re = await A.ext.evaluate(async ([tid, id]) => chrome.tabs.sendMessage(tid, { channel: 'glyph-tab', type: 'reanchor', annotationId: id }), [tabId, orphan.id]);
  assert.equal(re.ok, true);
  await waitForAnchored(A, chat, 2, 'after re-anchor');
  await panel.close();
});

test('10: works inside a ChatGPT Project conversation', async () => {
  const chat = await A.ctx.newPage();
  await chat.goto(`https://chatgpt.com/g/${PROJECT}-thesis/c/${C2}`);
  await chat.waitForSelector('glyph-root', { state: 'attached' });
  await select(chat, 'bbbb-a1', 'convergence proofs');
  await chat.locator('[data-glyph-toolbar="create"] [data-color="purple"]').click();
  const ctx = await waitForAnchored(A, chat, 1, 'project highlight');
  assert.equal(ctx.identity.projectId, PROJECT);
  assert.equal(ctx.identity.projectName, 'Thesis research');
  await chat.hover('[data-message-id="bbbb-a1"] p');
  await chat.locator('[data-glyph-pill] [data-action="bookmark"]').click();
  await chat.waitForTimeout(300);

  // Same conversation via a direct /c/ URL maps to the same record (no duplicates).
  await chat.goto(`https://chatgpt.com/c/${C2}`);
  await waitForAnchored(A, chat, 1, 'project conv via direct url');
  await chat.reload();
  await waitForAnchored(A, chat, 1, 'project conv after reload');
  const list = await rpc(A.ext, 'conversation.list');
  const proj = list.filter((c) => c.id === `chatgpt:${C2}`);
  assert.equal(proj.length, 1);
  assert.equal(proj[0].projectId, PROJECT);
  assert.equal(proj[0].projectName, 'Thesis research');
  await chat.close();
});

test('11–13: export everything, import into another Chrome profile, verify integrity', async () => {
  const dash = A.ext;
  await dash.goto(`chrome-extension://${A.extId}/dashboard/index.html#/`);
  await dash.getByTestId('conversation-card').first().waitFor();
  await shot(dash, '06-dashboard');
  await dash.getByPlaceholder('Search highlights, notes, bookmarks and titles').fill('temporary access');
  await dash.getByTestId('search-results').getByText('rewritten entirely').waitFor(); // re-anchored text, found via its note
  await shot(dash, '07-search');

  await dash.goto(`chrome-extension://${A.extId}/dashboard/index.html#/backup`);
  const [download] = await Promise.all([dash.waitForEvent('download'), dash.getByTestId('export-zip').click()]);
  assert.match(download.suggestedFilename(), /^glyph-backup-\d{4}-\d{2}-\d{2}-\d{4}\.zip$/);
  exportPath = join(WORK, download.suggestedFilename());
  await download.saveAs(exportPath);
  const original = await rpc(dash, 'export.build', {});

  B = await launch('profile-B');
  await B.ext.goto(`chrome-extension://${B.extId}/dashboard/index.html#/backup`);
  await B.ext.getByTestId('import-file').setInputFiles(exportPath);
  const preview = B.ext.getByTestId('import-preview');
  await preview.waitFor();
  await preview.getByText('Checksum verified').waitFor();
  await shot(B.ext, '08-import-preview');
  await B.ext.getByTestId('import-apply').click();
  await B.ext.getByTestId('import-result').waitFor();

  const copy = await rpc(B.ext, 'export.build', {});
  assert.notEqual(copy.device.id, original.device.id, 'distinct installations');
  assert.equal(copy.checksum.value, original.checksum.value, 'replicated data is byte-identical');
  assert.deepEqual(copy.counts, original.counts);

  // Profile B restores the same highlights on the same conversation.
  const chat = await B.ctx.newPage();
  await chat.goto(`https://chatgpt.com/c/${C1}`);
  // One highlight was re-anchored in profile A to text that only existed in A's
  // edited page; on B's original page it must be orphaned, never mis-attached.
  const restored = await waitForAnchored(B, chat, 1, 'restored in profile B');
  assert.equal(restored.restore.orphaned, 1);
  await chat.close();
});

test('14–15: conflicting edits on two devices are detected and resolved without data loss', async () => {
  const noteOf = async (dev) => (await rpc(dev.ext, 'conversation.bundle', { conversationId: `chatgpt:${C1}` })).notes.find((n) => n.kind === 'conversation');
  const shared = await noteOf(A);
  assert.equal(shared.id, (await noteOf(B)).id);
  await rpc(A.ext, 'note.update', { id: shared.id, body: 'Edited on device A: add lifetimes section.' });
  await rpc(B.ext, 'note.update', { id: shared.id, body: 'Edited on device B: link to the Rust book.' });

  await A.ext.goto(`chrome-extension://${A.extId}/dashboard/index.html#/backup`);
  const [dl] = await Promise.all([A.ext.waitForEvent('download'), A.ext.getByTestId('export-json').click()]);
  const path2 = join(WORK, 'second-' + dl.suggestedFilename());
  await dl.saveAs(path2);

  await B.ext.goto(`chrome-extension://${B.extId}/dashboard/index.html#/backup`);
  await B.ext.getByTestId('import-file').setInputFiles(path2);
  await B.ext.getByTestId('import-preview').getByText('changed on both devices').waitFor();
  await B.ext.getByTestId('import-apply').click();
  await B.ext.getByTestId('import-result').waitFor();
  assert.equal((await noteOf(B)).body, 'Edited on device B: link to the Rust book.', 'local data untouched by import');

  await B.ext.goto(`chrome-extension://${B.extId}/dashboard/index.html#/conflicts`);
  const card = B.ext.getByTestId('conflict-card');
  await card.waitFor();
  assert.equal(await card.count(), 1);
  await shot(B.ext, '09-conflict');
  await card.getByTestId('merge-manual').click();
  const merged = await B.ext.getByTestId('merge-body').inputValue();
  assert.ok(merged.includes('device A') && merged.includes('device B'), 'manual merge pre-fills both versions');
  await B.ext.getByTestId('merge-save').click();
  await B.ext.getByText('No conflicts').waitFor();

  const resolved = await noteOf(B);
  assert.ok(resolved.body.includes('add lifetimes section') && resolved.body.includes('link to the Rust book'));

  // Round-trip back to A: fast-forward, no new conflicts, both devices converge.
  const back = await rpc(B.ext, 'export.build', {});
  const prev = await rpc(A.ext, 'import.preview', { backup: back });
  assert.equal(prev.conflicts.length, 0);
  await rpc(A.ext, 'import.apply', { backup: back });
  assert.equal((await noteOf(A)).body, resolved.body);
  const finalA = await rpc(A.ext, 'export.build', {});
  const finalB = await rpc(B.ext, 'export.build', {});
  assert.equal(finalA.checksum.value, finalB.checksum.value, 'devices converged');
  assert.equal((await rpc(A.ext, 'stats.get')).openConflicts, 0);
});

test('visual snapshots (only with GLYPH_SHOTS)', { skip: !SHOTS }, async () => {
  const chat = await A.ctx.newPage();
  await chat.goto(`https://chatgpt.com/c/${C1}`);
  await waitForAnchored(A, chat, 1, 'snapshot page');
  await select(chat, 'aaaa-a1', 'Each value has exactly one owner');
  await chat.locator('[data-glyph-toolbar="create"]').waitFor();
  await shot(chat, '10-toolbar-final');
  const { tabId } = await tabCtx(A, chat);
  await rpc(A.ext, 'settings.update', { theme: 'dark' });
  const panel = await A.ctx.newPage();
  await panel.setViewportSize({ width: 400, height: 760 });
  await panel.goto(`chrome-extension://${A.extId}/sidepanel/index.html?tabId=${tabId}`);
  await panel.getByTestId('highlight-item').first().waitFor();
  await panel.waitForTimeout(200);
  await shot(panel, '11-sidepanel-dark');
  await A.ext.goto(`chrome-extension://${A.extId}/dashboard/index.html#/conversation/${encodeURIComponent('chatgpt:' + C1)}`);
  await A.ext.getByTestId('highlight-item').first().waitFor();
  await shot(A.ext, '12-conversation-dark');
  await rpc(A.ext, 'settings.update', { theme: 'light' });
  const popup = await A.ctx.newPage();
  await popup.setViewportSize({ width: 320, height: 420 });
  await popup.goto(`chrome-extension://${A.extId}/popup/index.html`);
  await popup.getByTestId('popup-status').waitFor();
  await popup.waitForTimeout(200);
  await shot(popup, '13-popup');
});

test('current chatgpt.com layout: highlight user and assistant text, restore after reload', async () => {
  const id = 'dddd4444-0000-4000-8000-000000000004';
  const userMsg = (turn, text) => `<div data-chatgpt-search-unit-key="${turn}:0:user" data-chatgpt-search-message-ids="${turn}"><div data-user-message-bubble="true"><div class="text-size-chat" style="white-space:pre-wrap"><span class="whitespace-pre-wrap">${text}</span></div></div></div>`;
  const reply = (mid, text) => `<div data-chatgpt-search-unit-key="${mid}:4:assistant"><div data-response-body="${mid}"><div data-chatgpt-selection-message-id="${mid}"><div data-selected-text-overlay-target=""><p>${text}</p></div></div></div></div>`;
  const body = `<!doctype html><title>New layout</title><main style="padding:80px">${userMsg('turn-d1', 'Why do leaves change colour in autumn?')}${reply('reply-d1', 'Chlorophyll breaks down and reveals other pigments.')}</main>`;
  const chat = await A.ctx.newPage();
  await chat.route(`https://chatgpt.com/c/${id}`, (route) => route.fulfill({ contentType: 'text/html', body }));
  await chat.goto(`https://chatgpt.com/c/${id}`);
  await chat.waitForSelector('glyph-root', { state: 'attached' });

  const pick = (selector, color) => chat.evaluate((sel) => {
    const el = document.querySelector(sel);
    const r = document.createRange(); r.selectNodeContents(el);
    getSelection().removeAllRanges(); getSelection().addRange(r);
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  }, selector).then(() => chat.locator(`[data-glyph-toolbar="create"] [data-color="${color}"]`).click());

  await pick('[data-chatgpt-selection-message-id] p', 'yellow');
  await waitForAnchored(A, chat, 1, 'assistant highlight');
  await pick('[data-user-message-bubble] span', 'blue');
  await waitForAnchored(A, chat, 2, 'user highlight');
  await chat.reload();
  await waitForAnchored(A, chat, 2, 'after reload');
  const p = await painted(chat);
  assert.deepEqual([p.yellow, p.blue], [1, 1]);
  await chat.close();
});

