'use strict';

// 真实入口回归：分组色带横纵拖动均由仓库根 index.html 驱动。
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';
const tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'script-timeline-group-drag-'));
app.setPath('userData', tempUserData);
app.disableHardwareAcceleration();
const fixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'data-roundtrip-matrix.json'), 'utf8');
let win;
const timeout = setTimeout(() => finish(1, 'BEAT GROUP DRAG TEST TIMEOUT'), 20000);
function cleanup() { const b = path.resolve(os.tmpdir()), t = path.resolve(tempUserData); if (t.startsWith(b + path.sep) && path.basename(t).startsWith('script-timeline-group-drag-')) { try { fs.rmSync(t, { recursive: true, force: true }); } catch (_) {} } }
function finish(code, msg) { clearTimeout(timeout); if (msg) (code ? console.error : console.log)(msg); try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) {} cleanup(); app.exit(code); }

app.whenReady().then(async () => {
  const consoleErrors = [], pageErrors = [];
  win = new BrowserWindow({ show: false, webPreferences: { contextIsolation: false, nodeIntegration: false } });
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 2) consoleErrors.push(message); });
  win.webContents.on('render-process-gone', (_e, details) => pageErrors.push(details.reason || 'render-process-gone'));
  win.webContents.on('did-fail-load', (_e, code, description) => pageErrors.push(code + ': ' + description));
  try {
    await win.loadFile(path.join(__dirname, '..', 'index.html'));
    const result = await win.webContents.executeJavaScript(`(() => {
      const fixture = ${JSON.stringify(fixture)}, axis = mode => mode === 'v' ? 'top' : 'left';
      const ev = (type, mode, pos) => new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: mode === 'v' ? 120 : pos, clientY: mode === 'v' ? pos : 120 });
      const prepare = mode => { const d = JSON.parse(fixture), f = d.projects[0].files[0], bs = f.timeline.beats; bs[0].gap = 1; bs[1].gap = 1; bs[1].groupId = 'drag-group'; bs.push({ id: 'matrix-beat-3', pos: 2, gap: 1, label: '组尾', groupId: 'drag-group' }, { id: 'matrix-beat-4', pos: 3, gap: null, label: '组外' }); f.timeline.beatGroups = [{ id: 'drag-group', name: '拖动组', color: '#4f8cff', locked: false }]; Store.importWorkspaceJSON(JSON.stringify(d)); Store.setLayout(mode); Store.setBeatMode('ripple'); Timeline.refresh(); };
      const bandSelector = mode => mode === 'v' ? '.vbeat-group-band' : '.beat-group-band';
      const snap = () => { const f = Store.activeFile(); return { beats: Store.beats().map(b => ({ id: b.id, pos: b.pos, gap: b.gap })), blocks: f.blocks.map(b => ({ id: b.id, start: b.start, end: b.end, beatId: b.beatId, offset: b.offset, yOff: b.yOff })) }; };
      const run = mode => {
        prepare(mode); const prop = axis(mode), band = document.querySelector(bandSelector(mode)), before = { raw: Store.exportWorkspaceJSON(), semantic: snap(), style: band.style[prop], opacity: band.style.opacity };
        band.dispatchEvent(ev('mousedown', mode, 100)); document.dispatchEvent(ev('mousemove', mode, 160));
        const preview = band.style[prop] !== before.style && Store.exportWorkspaceJSON() === before.raw && !Store.canUndo() && !Store.canRedo();
        document.dispatchEvent(ev('mouseup', mode, 160)); const commit = snap(), committed = Store.canUndo() && !Store.canRedo() && commit.beats[1].pos > before.semantic.beats[1].pos && commit.beats[2].pos > before.semantic.beats[2].pos && commit.beats[3].pos > before.semantic.beats[3].pos;
        Store.undo(); const undone = JSON.stringify(snap()) === JSON.stringify(before.semantic) && !Store.canUndo() && Store.canRedo();
        Store.redo(); const redone = JSON.stringify(snap()) === JSON.stringify(commit) && Store.canUndo() && !Store.canRedo();

        prepare(mode); const cancelBand = document.querySelector(bandSelector(mode)), cancelBefore = { raw: Store.exportWorkspaceJSON(), style: cancelBand.style[prop], opacity: cancelBand.style.opacity, undo: Store.canUndo(), redo: Store.canRedo() };
        cancelBand.dispatchEvent(ev('mousedown', mode, 100)); document.dispatchEvent(ev('mousemove', mode, 180)); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        const canceled = cancelBand.style[prop] === cancelBefore.style && cancelBand.style.opacity === cancelBefore.opacity && Store.exportWorkspaceJSON() === cancelBefore.raw && !Store.canUndo() && !Store.canRedo();
        document.dispatchEvent(ev('mouseup', mode, 180)); const cancelMouseup = Store.exportWorkspaceJSON() === cancelBefore.raw && !Store.canUndo() && !Store.canRedo();

        prepare(mode); const returnBand = document.querySelector(bandSelector(mode)), returnBefore = { raw: Store.exportWorkspaceJSON(), style: returnBand.style[prop], opacity: returnBand.style.opacity };
        returnBand.dispatchEvent(ev('mousedown', mode, 100)); document.dispatchEvent(ev('mousemove', mode, 160)); document.dispatchEvent(ev('mousemove', mode, 100)); document.dispatchEvent(ev('mouseup', mode, 100));
        const returned = returnBand.style[prop] === returnBefore.style && returnBand.style.opacity === returnBefore.opacity && Store.exportWorkspaceJSON() === returnBefore.raw && !Store.canUndo() && !Store.canRedo();

        prepare(mode); Store.setBeatGroupLock('drag-group', true); Timeline.refresh(); const lockedBand = document.querySelector(bandSelector(mode)), lockedBefore = { raw: Store.exportWorkspaceJSON(), style: lockedBand.style[prop] };
        lockedBand.dispatchEvent(ev('mousedown', mode, 100)); document.dispatchEvent(ev('mousemove', mode, 180)); document.dispatchEvent(ev('mouseup', mode, 180));
        const locked = lockedBand.style[prop] === lockedBefore.style && Store.exportWorkspaceJSON() === lockedBefore.raw && !Store.canUndo() && !Store.canRedo();
        return { mode, preview, committed, undone, redone, canceled, cancelMouseup, returned, locked };
      };
      return { h: run('h'), v: run('v') };
    })()`, true);
    const valid = ['h', 'v'].every(mode => Object.values(result[mode]).filter(v => typeof v === 'boolean').every(Boolean));
    if (!valid || consoleErrors.length || pageErrors.length) throw new Error(JSON.stringify({ result, consoleErrors, pageErrors }));
    finish(0, 'BEAT GROUP DRAG TRANSACTION TEST PASSED');
  } catch (e) { finish(1, 'BEAT GROUP DRAG TRANSACTION TEST FAILED: ' + (e.stack || e)); }
});
