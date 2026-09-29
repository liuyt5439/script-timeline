'use strict';
// 从真实页面验证加载保护；只使用独立临时存档。
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'script-timeline-load-safety-'));
app.setPath('userData', temp);
app.disableHardwareAcceleration();
let win;
const errors = [];
const timer = setTimeout(() => finish(1, 'LOAD SAFETY TIMEOUT'), 20000);
function finish(code, message) {
  clearTimeout(timer);
  if (message) (code ? console.error : console.log)(message);
  try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) {}
  const target = path.resolve(temp), base = path.resolve(os.tmpdir());
  if (target.startsWith(base + path.sep) && path.basename(target).startsWith('script-timeline-load-safety-')) {
    try { fs.rmSync(target, { recursive: true, force: true }); } catch (_) {}
  }
  app.exit(code);
}
app.whenReady().then(async () => {
  try {
    win = new BrowserWindow({ show: false });
    win.webContents.on('console-message', (_e, level, message) => {
      if (level >= 2 && !message.startsWith('原始存档加载失败，已启用保存保护')) errors.push(message);
    });
    win.webContents.on('render-process-gone', (_e, details) => errors.push(details.reason));
    win.webContents.on('did-fail-load', (_e, code, message) => errors.push(code + ':' + message));
    await win.loadFile(path.join(__dirname, '..', 'index.html'));
    const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/workspace-current-valid.json'), 'utf8');
    const legacy = fs.readFileSync(path.join(__dirname, 'fixtures/project-import-legacy-file.json'), 'utf8');
    const result = await win.webContents.executeJavaScript(`(async () => {
      const fixture = ${JSON.stringify(fixture)}, legacy = ${JSON.stringify(legacy)};
      const key = 'script-timeline-workspace-v2', oldKey = 'script-timeline-project-v1';
      const assert = (ok, label) => { if (!ok) throw Error(label); };
      assert(!Store.workspaceLoadFailure() && Store.save(), 'first startup');
      const activeBad = JSON.parse(fixture); activeBad.projects[0].files[0].timeline.beats = [null];
      const invalid = ['{ broken', '', 'null', '{}', '{"projects":[]}', JSON.stringify(activeBad)];
      for (const raw of invalid) {
        Store.importWorkspaceJSON(fixture);
        Store.mutate('pending save', f => { f.document.html = 'temporary'; });
        localStorage.setItem(key, raw);
        Store.load();
        assert(Store.workspaceLoadFailure() && Store.exportFailedWorkspaceText() === raw, 'raw recovery');
        assert(document.querySelector('#status-save').textContent === '保存已暂停 · 原档加载失败', 'persistent protection status');
        assert(Store.save() === false && localStorage.getItem(key) === raw, 'explicit protected');
        let rejected = false;
        try { Store.importJSON(legacy); } catch (_) { rejected = true; }
        assert(rejected && localStorage.getItem(key) === raw, 'project cannot bypass protection');
        rejected = false;
        try { Store.applyChangePackageFromText('{"type":"change-package"}'); } catch (_) { rejected = true; }
        assert(rejected && localStorage.getItem(key) === raw, 'package cannot bypass protection');
        await new Promise(resolve => setTimeout(resolve, 500));
        assert(localStorage.getItem(key) === raw, 'pending autosave protected');
      }
      const get = localStorage.getItem;
      localStorage.getItem = function (k) { if (k === key) throw Error('injected read denial'); return get.call(this, k); };
      try { Store.load(); } finally { localStorage.getItem = get; }
      assert(Store.workspaceLoadFailure() && !Store.workspaceLoadFailure().hasRawText && Store.save() === false, 'read denial');
      let unavailable = false; try { Store.exportFailedWorkspaceText(); } catch (_) { unavailable = true; }
      assert(unavailable, 'unreadable recovery must report failure');
      localStorage.removeItem(key); localStorage.setItem(oldKey, '{ broken legacy');
      Store.load();
      assert(Store.workspaceLoadFailure().source === 'legacy' && Store.exportFailedWorkspaceText() === '{ broken legacy', 'legacy failure');
      assert(Store.save() === false && localStorage.getItem(key) === null, 'legacy must not create replacement');
      localStorage.setItem(oldKey, legacy); Store.load();
      assert(!Store.workspaceLoadFailure() && Store.activeFile().blocks[0].html === '<p>旧正文</p>' && Store.save(), 'valid legacy');
      Store.importWorkspaceJSON(fixture);
      assert(!Store.workspaceLoadFailure() && Store.save(), 'valid replacement unlocks');
      assert(!document.querySelector('#status-save').textContent.includes('保存已暂停'), 'recovery clears status');
      return true;
    })()`, true);
    if (!result || errors.length) throw Error(JSON.stringify(errors));
    await win.webContents.executeJavaScript("localStorage.setItem('script-timeline-workspace-v2', '{ broken reload')");
    await win.webContents.reload();
    await new Promise(resolve => { if (!win.webContents.isLoading()) resolve(); else win.webContents.once('did-finish-load', resolve); });
    const reload = await win.webContents.executeJavaScript("!!Store.workspaceLoadFailure() && Store.save() === false && localStorage.getItem('script-timeline-workspace-v2') === '{ broken reload'");
    if (!reload || errors.length) throw Error('reload protection: ' + JSON.stringify(errors));
    finish(0, 'WORKSPACE LOAD SAFETY TEST PASSED');
  } catch (error) { finish(1, error.stack || String(error)); }
});
