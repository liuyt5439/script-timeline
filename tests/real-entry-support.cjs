'use strict';
// Loads the production entry in an isolated profile. Never reads user workspaces.
module.exports = function run(name, renderer, reloadCheck, extraFixture = null) {
  const { app, BrowserWindow } = require('electron');
  const fs = require('fs'), path = require('path'), os = require('os');
  process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';
  const prefix = 'script-timeline-' + name + '-', temp = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  app.setPath('userData', temp); app.disableHardwareAcceleration();
  let win;
  const timer = setTimeout(() => finish(1, name + ' TIMEOUT'), 45000);
  function finish(code, message) {
    clearTimeout(timer); (code ? console.error : console.log)(message);
    try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) {}
    const target = path.resolve(temp), base = path.resolve(os.tmpdir());
    if (target.startsWith(base + path.sep) && path.basename(target).startsWith(prefix)) try { fs.rmSync(target, { recursive: true, force: true }); } catch (_) {}
    app.exit(code);
  }
  app.whenReady().then(async () => {
    const errors = [];
    win = new BrowserWindow({ show: false, width: 1400, height: 1000, webPreferences: { contextIsolation: false, nodeIntegration: false } });
    win.webContents.on('console-message', (_e, level, message) => { if (level >= 2) errors.push(message); });
    win.webContents.on('render-process-gone', (_e, d) => errors.push(d.reason));
    win.webContents.on('did-fail-load', (_e, c, d) => errors.push(c + ': ' + d));
    try {
      await win.loadFile(path.join(__dirname, '..', 'index.html'));
      await win.webContents.executeJavaScript("window.addEventListener('error', e => console.error('PAGE_ERROR: ' + e.message)); window.addEventListener('unhandledrejection', e => console.error('PAGE_REJECTION: ' + e.reason));");
      const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/data-roundtrip-matrix.json'), 'utf8');
      const result = await win.webContents.executeJavaScript('(' + renderer.toString() + ')(' + JSON.stringify(fixture) + ',' + JSON.stringify(extraFixture) + ')', true);
      if (reloadCheck) {
        const loaded = new Promise(r => win.webContents.once('did-finish-load', r)); win.reload(); await loaded;
        const ok = await win.webContents.executeJavaScript('(' + reloadCheck.toString() + ')(' + JSON.stringify(result) + ')', true);
        if (!ok) throw Error('reload verification failed');
      }
      if (errors.length) throw Error(JSON.stringify(errors));
      finish(0, name + ' PASSED: ' + JSON.stringify({ count: result.count, cases: result.cases }));
    } catch (e) { finish(1, name + ' FAILED: ' + (e.stack || e) + '\n' + JSON.stringify(errors)); }
  });
};
