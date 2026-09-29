'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'script-timeline-edit-failure-'));
app.setPath('userData', temp); app.disableHardwareAcceleration();
let win; const errors = [];
const timer = setTimeout(() => finish(1, 'EDIT FAILURE TIMEOUT'), 20000);
function finish(code, message) {
  clearTimeout(timer); if (message) (code ? console.error : console.log)(message);
  try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) {}
  const target = path.resolve(temp), base = path.resolve(os.tmpdir());
  if (target.startsWith(base + path.sep) && path.basename(target).startsWith('script-timeline-edit-failure-')) try { fs.rmSync(target, { recursive: true, force: true }); } catch (_) {}
  app.exit(code);
}
app.whenReady().then(async () => {
  try {
    win = new BrowserWindow({ show: false });
    win.webContents.on('console-message', (_e, level, message) => { if (level >= 2) errors.push(message); });
    win.webContents.on('render-process-gone', (_e, details) => errors.push(details.reason));
    win.webContents.on('did-fail-load', (_e, code, message) => errors.push(code + ':' + message));
    await win.loadFile(path.join(__dirname, '..', 'index.html'));
    const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/data-roundtrip-matrix.json'), 'utf8');
    await win.webContents.executeJavaScript(`(async () => {
      const fixture = ${JSON.stringify(fixture)}, key = 'script-timeline-workspace-v2';
      const assert = (value, message) => { if (!value) throw Error(message); };
      for (const kind of ['file', 'fileSilent', 'library', 'librarySilent', 'commit']) {
        Store.importWorkspaceJSON(fixture);
        const base = Store.activeFile().document.html;
        Store.mutate('one', file => { file.document.html = '<p>one</p>'; });
        Store.mutate('two', file => { file.document.html = '<p>two</p>'; });
        Store.undo(); Store.save();
        const before = JSON.stringify(Store.workspace()), raw = localStorage.getItem(key), file = Store.activeFile();
        let threw = false;
        const fail = () => {
          Store.activeFile().newFailureExtension = true;
          Store.activeFile().document.html = '<p>partial</p>';
          Store.activeProject().library.entries.push({ id: 'partial-entry' });
          Store.activeProject().outline.nodes.push({ id: 'partial-outline' });
          Store.activeProject().updatedAt = 'partial'; Store.workspace().meta.updatedAt = 'partial';
          throw Error('injected action failure');
        };
        try {
          if (kind === 'file') Store.mutate('failed', fail);
          if (kind === 'fileSilent') Store.mutateSilent(fail);
          if (kind === 'library') Store.mutateLib('failed', fail);
          if (kind === 'librarySilent') Store.mutateLibSilent(fail);
          if (kind === 'commit') Store.mutate('failed commit', file => { file.meta = null; });
        } catch (_) { threw = true; }
        assert(threw && before === JSON.stringify(Store.workspace()) && file === Store.activeFile() && Store.canUndo() && Store.canRedo(), 'failure changed memory/history: ' + kind);
        await new Promise(resolve => setTimeout(resolve, 500));
        assert(localStorage.getItem(key) === raw, 'pending save wrote partial edit: ' + kind);
        Store.undo(); assert(Store.activeFile().document.html === base, 'undo branch changed');
        Store.redo(); assert(Store.activeFile().document.html === '<p>one</p>', 'redo one changed');
        Store.redo(); assert(Store.activeFile().document.html === '<p>two</p>', 'redo two lost');
      }
      Store.importWorkspaceJSON(fixture);
      const same = Store.activeFile();
      Store.mutate('extension baseline', file => { file.baselineExtension = { keep: true }; });
      Store.mutate('extension change', file => { delete file.baselineExtension; file.newExtension = { added: true }; });
      Store.undo();
      assert(Store.activeFile() === same && Store.activeFile().baselineExtension.keep && !('newExtension' in Store.activeFile()), 'exact field undo');
      Store.redo();
      assert(!('baselineExtension' in Store.activeFile()) && Store.activeFile().newExtension.added, 'exact field redo');
      Store.save();
    })()`, true);
    if (errors.length) throw Error(JSON.stringify(errors));
    finish(0, 'EDIT FAILURE ENTRY TEST PASSED');
  } catch (error) { finish(1, error.stack || String(error)); }
});
