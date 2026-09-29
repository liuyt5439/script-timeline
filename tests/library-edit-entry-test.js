'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'script-timeline-library-edit-'));
app.setPath('userData', temp); app.disableHardwareAcceleration();
const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/data-roundtrip-matrix.json'), 'utf8');
let win;
const timer = setTimeout(() => finish(1, 'LIBRARY EDIT ENTRY TIMEOUT'), 30000);
function finish(code, message) {
  clearTimeout(timer); if (message) (code ? console.error : console.log)(message);
  try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) {}
  const base = path.resolve(os.tmpdir()), target = path.resolve(temp);
  if (target.startsWith(base + path.sep) && path.basename(target).startsWith('script-timeline-library-edit-')) try { fs.rmSync(target, { recursive: true, force: true }); } catch (_) {}
  app.exit(code);
}
async function renderer(source) {
  const key = 'script-timeline-workspace-v2', checks = [], ws = JSON.parse(source), p = ws.projects[0], f = p.files[0];
  function expect(ok, name) { if (!ok) throw Error(name); checks.push(name); }
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const entry = () => Store.libEntryById('alpha');
  const input = (selector, value, type = 'input') => { const el = document.querySelector(selector); if (!el) throw Error('missing input ' + selector); el.value = value; el.dispatchEvent(new Event(type, { bubbles: true })); };
  const chip = (selector, value) => { input(selector, value, 'noop'); document.querySelector(selector).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); };
  p.library = { libUnknown: true, categories: [{ id: 'cat-a', name: '分类A', icon: 'A', unknown: 1 }, { id: 'cat-b', name: '分类B', icon: 'B' }], entries: [
    { id: 'alpha', name: 'Alpha', categoryId: 'cat-a', template: '', status: '草稿', summary: 'LookupAlpha', html: '<p>条目正文</p>', tags: ['原标签'], refs: [], entryUnknown: { value: 9 }, fields: [{ id: 'custom', label: '自定义', value: 'FieldNeedle', fieldUnknown: 8 }] },
    { id: 'beta', name: 'Beta', categoryId: 'cat-b', template: '', status: '草稿', html: '<p>目标正文</p>', tags: [], refs: [], fields: [] },
    { id: 'gamma', name: 'Gamma', categoryId: null, template: '', status: '草稿', html: '', tags: [], refs: [], fields: [] },
  ] };
  f.anchorCenter = true; f.blocks[0].refs = ['alpha']; f.blocks[0].title = 'LookupBlock'; f.document.html = '<p>LookupDocument</p>'; f.notes[0].html = '<p>LookupNote</p>';
  const other = JSON.parse(JSON.stringify(f)); other.id = 'other-file'; other.name = '副文档'; other.links = []; other.blocks = [Object.assign({}, other.blocks[0], { id: 'other-block', title: 'CrossNeedle', refs: ['alpha'] })]; other.document.html = '<p>其他正文</p>'; other.notes = [];
  p.files.push(other);
  const escapeFile = JSON.parse(JSON.stringify(f)); escapeFile.id = 'escape-file'; escapeFile.name = '独立谜题'; escapeFile.engine = 'escape'; escapeFile.blocks = []; escapeFile.links = []; escapeFile.document.html = ''; escapeFile.notes = []; escapeFile.escape = { meta: { title: '独立谜题' }, vars: {}, menus: [] }; p.files.push(escapeFile);
  const reset = () => { Store.importWorkspaceJSON(JSON.stringify(ws)); document.querySelector('.tab-btn[data-tab="library"]').click(); document.querySelector('.lib-entry[data-id="alpha"]').click(); };
  const protectedFiles = () => { const data = JSON.parse(Store.exportWorkspaceJSON()); delete data.meta.updatedAt; data.projects.forEach(p => { delete p.updatedAt; delete p.library; p.files.forEach(f => { if (f.meta) delete f.meta.updatedAt; }); }); return JSON.stringify(data); };
  const assertSingleUndo = before => { Store.undo(); expect(!Store.canUndo() && Store.canRedo() && JSON.stringify(Store.library()) === before, 'one undo restores library'); Store.redo(); expect(Store.canUndo() && !Store.canRedo(), 'one redo restores library'); };
  reset();
  // Characterize the existing file-activation normalizer before taking the navigation baseline.
  Store.setActiveFile('other-file'); Store.setActiveFile('matrix-file'); App.switchTab('library');
  const navProjectContent = () => { const project = JSON.parse(JSON.stringify(Store.activeProject())); delete project.updatedAt; project.files.forEach(file => { if (file.meta) delete file.meta.updatedAt; }); return JSON.stringify(project); };
  const navProjectBefore = navProjectContent();
  const timelineNav = () => Array.from(document.querySelectorAll('#pp-content-nav [data-view="timeline"]'));
  const documentNav = () => Array.from(document.querySelectorAll('#pp-content-nav [data-view="document"]'));
  expect(timelineNav().length === 2 && documentNav().length === 2 && !document.querySelector('#pp-content-nav [data-file-id="escape-file"]'), 'parallel navigation lists timeline files and excludes escape');
  documentNav().find(el => el.dataset.fileId === 'other-file').click();
  expect(Store.activeFile().id === 'other-file' && document.querySelector('#tab-document').classList.contains('active'), 'document navigation activates file and document in one click');
  timelineNav().find(el => el.dataset.fileId === 'matrix-file').click();
  expect(Store.activeFile().id === 'matrix-file' && document.querySelector('#tab-timeline').classList.contains('active'), 'timeline navigation activates file and timeline in one click');
  document.querySelector('#pp-content-nav [data-view="library"]').click();
  expect(Store.activeFile().id === 'matrix-file' && document.querySelector('#tab-library').classList.contains('active'), 'project library navigation preserves active file');
  expect(navProjectContent() === navProjectBefore && !Store.canUndo(), 'parallel navigation preserves project content and history');
  reset();
  reset(); const protectedBefore = protectedFiles(), initial = entry(), field = initial.fields[0];
  input('#le-name', 'Alpha edited'); input('#le-status', '进行中', 'change'); input('#le-summary', '新摘要');
  input('.le-field-label', '字段名'); input('.le-field-value', '字段正文\n第二行');
  const body = document.querySelector('#le-body'); body.innerHTML = '<p>新正文 <b>加粗</b> <span class="lib-ref" data-ref="beta">Beta</span></p>'; body.dispatchEvent(new Event('input', { bubbles: true }));
  expect(entry() === initial && entry().fields[0] === field && !Store.canUndo() && !Store.canRedo(), 'silent inputs preserve identity and zero history');
  expect(entry().name === 'Alpha edited' && entry().status === '进行中' && entry().summary === '新摘要' && entry().fields[0].label === '字段名' && entry().fields[0].value === '字段正文\n第二行' && entry().html === body.innerHTML, 'all six silent edits preserve text');
  expect(entry().entryUnknown.value === 9 && entry().fields[0].fieldUnknown === 8 && protectedFiles() === protectedBefore, 'unknown and other domains remain exact');
  expect(document.querySelector('.lib-entry[data-id="alpha"] .le-name').textContent === 'Alpha edited', 'list title follows silent input');
  reset(); const tagBefore = JSON.stringify(Store.library()); chip('#le-tags-input', ' 新标签 '); expect(entry().tags.join(',') === '原标签,新标签', 'tag Enter uses command'); assertSingleUndo(tagBefore);
  document.querySelector('#le-tags-chips .le-chip:last-child b').click(); expect(entry().tags.join(',') === '原标签', 'tag remove uses command');
  reset(); const refBefore = JSON.stringify(Store.library()); chip('#le-refs-input', 'Beta'); expect(entry().refs.join(',') === 'beta', 'reference name resolves explicit ID'); assertSingleUndo(refBefore);
  expect(document.querySelector('#le-refs-chips').textContent.includes('Beta'), 'reference chip renders current target');
  document.querySelector('#le-refs-chips .le-chip b').click(); expect(entry().refs.length === 0, 'reference remove uses command');
  reset(); const invalidBefore = Store.exportWorkspaceJSON(); chip('#le-refs-input', 'missing'); chip('#le-refs-input', 'Alpha'); expect(Store.exportWorkspaceJSON() === invalidBefore && !Store.canUndo(), 'invalid and self reference do not commit');
  reset(); const fieldBefore = JSON.stringify(Store.library()); document.querySelector('.le-field-add').click(); const added = entry().fields[1]; expect(added.id.startsWith('fld_') && added.label === '新字段', 'field add assigns stable ID'); assertSingleUndo(fieldBefore);
  document.querySelector('.le-field:last-of-type .le-field-del').click(); expect(entry().fields.length === 1 && entry().fields[0].id === 'custom', 'field removal keeps existing field');
  reset(); const templateBefore = JSON.stringify(Store.library()); input('#le-template', 'place', 'change'); expect(entry().fields.map(f => f.id).join(',') === 'custom,geography,population,power' && entry().fields[0].fieldUnknown === 8, 'template retains custom metadata and fixed preset fields'); assertSingleUndo(templateBefore);
  reset(); const moveBefore = JSON.stringify(Store.library()); input('#le-cat', 'cat-b', 'change'); expect(entry().categoryId === 'cat-b', 'category select uses command'); assertSingleUndo(moveBefore);
  const stale = entry(); Store.undo(); Store.redo(); input('#le-name', 'Current Alpha'); input('.le-field-value', 'Current field'); expect(entry() !== stale && entry().name === 'Current Alpha' && entry().fields[0].value === 'Current field' && stale.name === 'Alpha', 'editing after undo redo targets current objects');

  reset();
  const category = id => document.querySelector('.lib-cat[data-cat="' + id + '"]').click();
  const cards = () => Array.from(document.querySelectorAll('#lib-list .lib-entry[data-id]')).map(el => el.dataset.id).join(',');
  category('__all__'); expect(cards() === 'alpha,beta,gamma', 'all category shows sorted fixed IDs'); category('cat-a'); expect(cards() === 'alpha', 'category A isolates alpha'); category('cat-b'); expect(cards() === 'beta', 'category B isolates beta'); category('__none__'); expect(cards() === 'gamma', 'uncategorized isolates gamma');
  async function search(value) { input('#lib-search', value); await pause(250); }
  await search(' FIELDNEEDLE '); expect(cards() === 'alpha', 'case insensitive trimmed field search crosses category filter'); document.querySelector('#lib-list .lib-entry[data-id="alpha"]').click(); expect(document.querySelector('#le-name').value === 'Alpha' && document.querySelector('#lib-search').value === '', 'search entry click locates editor and clears search');
  await search('Lookup'); const titles = Array.from(document.querySelectorAll('.lsg-title')).map(el => el.textContent); expect(titles.length === 4 && titles.some(t => t.startsWith('📚')) && titles.some(t => t.startsWith('🎬')) && titles.some(t => t.startsWith('📝')) && titles.some(t => t.startsWith('📌')), 'search UI shows entry block document and note groups');
  const resultCard = text => Array.from(document.querySelectorAll('#lib-list .lib-entry')).find(el => el.textContent.includes(text));
  resultCard('LookupBlock').click(); expect(Store.activeFile().id === 'matrix-file' && Store.state.selection.id === 'matrix-block' && document.querySelector('#tab-timeline').classList.contains('active'), 'block result locates timeline selection'); document.querySelector('.tab-btn[data-tab="library"]').click(); expect(document.querySelector('#le-name').value === 'Alpha', 'return to library retains editor ID');
  await search('CrossNeedle'); resultCard('CrossNeedle').click(); expect(Store.activeFile().id === 'other-file' && Store.state.selection.id === 'other-block' && Store.state.playhead === Store.blockById('other-block').start, 'cross file block result activates file and position'); document.querySelector('.tab-btn[data-tab="library"]').click(); expect(document.querySelector('#le-name').value === 'Alpha', 'cross file return preserves editor ID');
  await search('LookupDocument'); resultCard('正文 · 文档').click(); // document result includes the file name, not body text
  expect(Store.activeFile().id === 'matrix-file' && document.querySelector('#tab-document').classList.contains('active'), 'document search click locates actual document'); document.querySelector('.tab-btn[data-tab="library"]').click();
  await search('LookupNote'); resultCard('LookupNote').click(); expect(document.querySelector('#tab-notes').classList.contains('active'), 'note search click locates notes'); document.querySelector('.tab-btn[data-tab="library"]').click();
  await search('no-match-xyz'); expect(document.querySelector('#lib-list .lib-empty').textContent.includes('没有找到'), 'empty search UI');
  document.querySelector('.lib-cat[data-cat="cat-a"]').click(); document.querySelector('.lib-entry[data-id="alpha"]').click(); input('#le-name', 'Saved Alpha'); chip('#le-tags-input', '保存标签'); chip('#le-refs-input', 'beta');
  expect(Store.save() && localStorage.getItem(key) === JSON.stringify(Store.workspace()), 'library explicit save matches workspace');
  await pause(450); expect(localStorage.getItem(key) === JSON.stringify(Store.workspace()), 'library autosave matches workspace');
  return { checks: checks.length, html: entry().html, unknown: entry().entryUnknown.value };
}
app.whenReady().then(async () => {
  const consoleErrors = [], pageErrors = [];
  win = new BrowserWindow({ show: false, webPreferences: { contextIsolation: false, nodeIntegration: false } });
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 2) consoleErrors.push(message); });
  win.webContents.on('render-process-gone', (_e, d) => pageErrors.push(d.reason)); win.webContents.on('did-fail-load', (_e, c, d) => pageErrors.push(c + ': ' + d));
  try {
    await win.loadFile(path.join(__dirname, '..', 'index.html'));
    await win.webContents.executeJavaScript("window.addEventListener('error', e => console.error('PAGE_ERROR: ' + e.message)); window.addEventListener('unhandledrejection', e => console.error('PAGE_REJECTION: ' + e.reason));");
    const result = await win.webContents.executeJavaScript('(' + renderer.toString() + ')(' + JSON.stringify(fixture) + ')', true);
    const loaded = new Promise(r => win.webContents.once('did-finish-load', r)); win.reload(); await loaded;
    const reload = await win.webContents.executeJavaScript("(() => {const e = Store.libEntryById('alpha'); return e.name === 'Saved Alpha' && e.tags.includes('保存标签') && e.refs.includes('beta') && e.entryUnknown.value === 9 && e.fields[0].fieldUnknown === 8 && Store.activeFile().links[0].path[0][0] === 10 && Store.activeFile().blocks[0].yOff === 19 && !Store.canUndo();})()");
    if (!reload || consoleErrors.length || pageErrors.length) throw Error(JSON.stringify({ result, reload, consoleErrors, pageErrors }));
    finish(0, 'LIBRARY EDIT ENTRY PASSED (' + result.checks + ' assertions + reload)');
  } catch (error) { finish(1, 'LIBRARY EDIT ENTRY FAILED: ' + (error.stack || error)); }
});
