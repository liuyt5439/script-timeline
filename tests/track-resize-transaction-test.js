'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'script-timeline-track-resize-'));
app.setPath('userData', temp); app.disableHardwareAcceleration();
let win; const errors = [];
const timer = setTimeout(() => finish(1, 'TRACK RESIZE TIMEOUT'), 20000);
function finish(code, message) {
  clearTimeout(timer); if (message) (code ? console.error : console.log)(message);
  try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) {}
  const target = path.resolve(temp), base = path.resolve(os.tmpdir());
  if (target.startsWith(base + path.sep) && path.basename(target).startsWith('script-timeline-track-resize-')) try { fs.rmSync(target, { recursive: true, force: true }); } catch (_) {}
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
      const fixture = ${JSON.stringify(fixture)}, storageKey = 'script-timeline-workspace-v2';
      const assert = (value, message) => { if (!value) throw Error(message); };
      for (const mode of ['h', 'v']) {
        const key = mode === 'h' ? 'laneH' : 'laneW', dimension = mode === 'h' ? 'height' : 'width';
        const selector = mode === 'h' ? '#tl-sidebar .track-row' : '#tl-vheader .tv-header-col';
        const handleSelector = mode === 'h' ? '.track-resize-h' : '.track-resize-v';
        const event = (name, position) => new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, clientX: mode === 'v' ? position : 100, clientY: mode === 'h' ? position : 100 });
        const reset = () => { Store.importWorkspaceJSON(fixture); Store.setLayout(mode); Timeline.refresh(); };
        const begin = () => document.querySelector(selector + ' ' + handleSelector).dispatchEvent(event('mousedown', 100));
        reset(); const nonLeftBaseline = JSON.stringify(Store.workspace());
        document.querySelector(selector + ' ' + handleSelector).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 2, clientX: 100, clientY: 100 }));
        document.dispatchEvent(event('mousemove', 120)); document.dispatchEvent(event('mouseup', 120));
        assert(JSON.stringify(Store.workspace()) === nonLeftBaseline && !Store.canUndo(), 'non-left button resized track');
        reset(); const track = Store.tracks()[0], original = track[key];
        const before = JSON.stringify(Store.workspace()), raw = localStorage.getItem(storageKey);
        const size = document.querySelector(selector).style[dimension], positions = JSON.stringify(Tracks.getPosMap());
        begin(); assert(!Store.canUndo(), 'mousedown created history: ' + mode);
        document.dispatchEvent(event('mousemove', 120));
        assert(JSON.stringify(Store.workspace()) === before && !Store.canUndo() && localStorage.getItem(storageKey) === raw, 'preview wrote data: ' + mode);
        assert(document.querySelector(selector).style[dimension] !== size && JSON.stringify(Tracks.getPosMap()) !== positions, 'preview failed geometry: ' + mode);
        await new Promise(resolve => setTimeout(resolve, 500));
        assert(localStorage.getItem(storageKey) === raw, 'autosave captured preview');
        document.dispatchEvent(event('mouseup', 120));
        assert(Store.trackOf(track.id)[key] === original + 20 && Store.canUndo(), 'commit failed');
        Store.undo(); assert(Store.trackOf(track.id)[key] === original && !Store.canUndo(), 'not one history entry');
        Store.redo(); assert(Store.trackOf(track.id)[key] === original + 20, 'redo failed');
        for (const cancel of ['escape', 'blur']) {
          reset(); const baseline = JSON.stringify(Store.workspace()), oldSize = document.querySelector(selector).style[dimension];
          begin(); document.dispatchEvent(event('mousemove', 120));
          if (cancel === 'escape') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          else window.dispatchEvent(new Event('blur'));
          document.dispatchEvent(event('mousemove', 130)); document.dispatchEvent(event('mouseup', 130));
          assert(JSON.stringify(Store.workspace()) === baseline && !Store.canUndo() && document.querySelector(selector).style[dimension] === oldSize, 'cancel leaked: ' + mode + cancel);
        }
        for (const returned of [false, true]) {
          reset(); const baseline = JSON.stringify(Store.workspace()); begin();
          if (returned) { document.dispatchEvent(event('mousemove', 120)); document.dispatchEvent(event('mousemove', 100)); }
          document.dispatchEvent(event('mouseup', 100));
          assert(JSON.stringify(Store.workspace()) === baseline && !Store.canUndo(), 'zero intent created history');
        }
        reset(); begin(); document.dispatchEvent(event('mousemove', 120));
        Store.setLayout(mode === 'h' ? 'v' : 'h');
        const afterSwitch = JSON.stringify(Store.workspace());
        document.dispatchEvent(event('mouseup', 120));
        assert(JSON.stringify(Store.workspace()) === afterSwitch && !Store.canUndo(), 'layout switch leaked commit');
        reset(); begin(); document.dispatchEvent(event('mousemove', 120));
        Store.setActiveFile(Store.activeFile().id);
        const afterFile = JSON.stringify(Store.workspace());
        document.dispatchEvent(event('mouseup', 120));
        assert(JSON.stringify(Store.workspace()) === afterFile && !Store.canUndo(), 'file switch leaked commit');
      }
    })()`, true);
    if (errors.length) throw Error(JSON.stringify(errors));
    finish(0, 'TRACK RESIZE TRANSACTION TEST PASSED');
  } catch (error) { finish(1, error.stack || String(error)); }
});
