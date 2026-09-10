'use strict';

// 真实入口回归：横纵时间轴均由仓库根 index.html 驱动。
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';

const tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'script-timeline-beat-drag-'));
app.setPath('userData', tempUserData);
app.disableHardwareAcceleration();
const root = path.join(__dirname, '..');
const fixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'data-roundtrip-matrix.json'), 'utf8');
let win;
const timeout = setTimeout(() => finish(1, 'BEAT DRAG TEST TIMEOUT'), 20000);
function cleanupTempUserData() {
  const base = path.resolve(os.tmpdir()), target = path.resolve(tempUserData);
  if (target.startsWith(base + path.sep) && path.basename(target).startsWith('script-timeline-beat-drag-')) {
    try { fs.rmSync(target, { recursive: true, force: true }); } catch (_) { /* best effort */ }
  }
}
function finish(code, message) {
  clearTimeout(timeout);
  if (message) (code ? console.error : console.log)(message);
  try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) { /* best effort */ }
  cleanupTempUserData();
  app.exit(code);
}

app.whenReady().then(async () => {
  const consoleErrors = [], pageErrors = [];
  win = new BrowserWindow({ show: false, webPreferences: { contextIsolation: false, nodeIntegration: false } });
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 2) consoleErrors.push(message); });
  win.webContents.on('render-process-gone', (_e, details) => pageErrors.push(details.reason || 'render-process-gone'));
  win.webContents.on('did-fail-load', (_e, code, description) => pageErrors.push(code + ': ' + description));
  try {
    await win.loadFile(path.join(root, 'index.html'));
    const result = await win.webContents.executeJavaScript(`(() => {
      const fixture = ${JSON.stringify(fixture)};
      const axis = mode => mode === 'v' ? 'top' : 'left';
      const selector = (mode, id) => (mode === 'v' ? '.vbeat-marker[data-id="' : '.beat-marker[data-id="') + id + '"]';
      const ev = (type, mode, pos, extra) => new MouseEvent(type, Object.assign({ bubbles: true, cancelable: true, clientX: mode === 'v' ? 120 : pos, clientY: mode === 'v' ? pos : 120 }, extra || {}));
      // 夹具首节点是 ripple 原点（i===0 不允许移动）；追加节点后拖第二节点，覆盖正常提交事务。
      const reset = mode => { const data = JSON.parse(fixture); const beats = data.projects[0].files[0].timeline.beats; beats[1].gap = 1; beats.push({ id: 'matrix-beat-3', pos: 2, gap: null, label: '末尾' }); Store.importWorkspaceJSON(JSON.stringify(data)); Store.setLayout(mode); Store.setBeatMode('ripple'); Timeline.refresh(); };
      const semantic = () => {
        const f = Store.activeFile();
        return {
          beats: ['matrix-beat-2', 'matrix-beat-3'].map(id => { const b = Store.beatById(id); return { id, pos: b.pos, gap: b.gap }; }),
          blocks: f.blocks.map(b => ({ id: b.id, start: b.start, end: b.end, beatId: b.beatId, offset: b.offset, yOff: b.yOff })),
          links: f.links.map(l => ({ id: l.id, path: l.path, fromSide: l.fromSide, toSide: l.toSide })),
        };
      };
      const run = mode => {
        reset(mode);
        const rootMarker = document.querySelector(selector(mode, 'matrix-beat')), rootFollowing = document.querySelector(selector(mode, 'matrix-beat-2'));
        const rootGrab = rootMarker.querySelector(mode === 'v' ? '.vbeat-grabber' : '.beat-grabber');
        const rootBefore = { raw: Store.exportWorkspaceJSON(), undo: Store.canUndo(), redo: Store.canRedo(), first: rootMarker.style[axis(mode)], second: rootFollowing.style[axis(mode)] };
        rootGrab.dispatchEvent(ev('mousedown', mode, 100));
        document.dispatchEvent(ev('mousemove', mode, 180));
        document.dispatchEvent(ev('mouseup', mode, 180));
        const rootNoop = rootMarker.style[axis(mode)] === rootBefore.first && rootFollowing.style[axis(mode)] === rootBefore.second && Store.exportWorkspaceJSON() === rootBefore.raw && Store.canUndo() === rootBefore.undo && Store.canRedo() === rootBefore.redo;

        reset(mode); Store.setBeatMode('independent'); Timeline.refresh();
        const independentMarker = document.querySelector(selector(mode, 'matrix-beat-2')), independentFollowing = document.querySelector(selector(mode, 'matrix-beat-3'));
        const independentGrab = independentMarker.querySelector(mode === 'v' ? '.vbeat-grabber' : '.beat-grabber');
        const independentBefore = { raw: Store.exportWorkspaceJSON(), undo: Store.canUndo(), redo: Store.canRedo(), first: independentMarker.style[axis(mode)], second: independentFollowing.style[axis(mode)] };
        independentGrab.dispatchEvent(ev('mousedown', mode, 100));
        document.dispatchEvent(ev('mousemove', mode, 180));
        document.dispatchEvent(ev('mouseup', mode, 180));
        const independentNoop = independentMarker.style[axis(mode)] === independentBefore.first && independentFollowing.style[axis(mode)] === independentBefore.second && Store.exportWorkspaceJSON() === independentBefore.raw && Store.canUndo() === independentBefore.undo && Store.canRedo() === independentBefore.redo;

        reset(mode);
        const returnMarker = document.querySelector(selector(mode, 'matrix-beat-2')), returnFollowing = document.querySelector(selector(mode, 'matrix-beat-3'));
        const returnGrab = returnMarker.querySelector(mode === 'v' ? '.vbeat-grabber' : '.beat-grabber');
        const returnBefore = { raw: Store.exportWorkspaceJSON(), undo: Store.canUndo(), redo: Store.canRedo(), first: returnMarker.style[axis(mode)], second: returnFollowing.style[axis(mode)] };
        returnGrab.dispatchEvent(ev('mousedown', mode, 100));
        document.dispatchEvent(ev('mousemove', mode, 160));
        document.dispatchEvent(ev('mousemove', mode, 100));
        document.dispatchEvent(ev('mouseup', mode, 100));
        const returnToOriginNoop = returnMarker.style[axis(mode)] === returnBefore.first && returnFollowing.style[axis(mode)] === returnBefore.second && Store.exportWorkspaceJSON() === returnBefore.raw && Store.canUndo() === returnBefore.undo && Store.canRedo() === returnBefore.redo;

        reset(mode);
        const prop = axis(mode), first = document.querySelector(selector(mode, 'matrix-beat-2')), second = document.querySelector(selector(mode, 'matrix-beat-3'));
        const grab = first.querySelector(mode === 'v' ? '.vbeat-grabber' : '.beat-grabber');
        const before = { raw: Store.exportWorkspaceJSON(), semantic: semantic(), undo: Store.canUndo(), redo: Store.canRedo(), first: first.style[prop], second: second.style[prop], positions: [Store.beatById('matrix-beat-2').pos, Store.beatById('matrix-beat-3').pos] };
        grab.dispatchEvent(ev('mousedown', mode, 100));
        document.dispatchEvent(ev('mousemove', mode, 160));
        const preview = { changed: first.style[prop] !== before.first && second.style[prop] !== before.second, unchanged: Store.exportWorkspaceJSON() === before.raw, undo: Store.canUndo(), redo: Store.canRedo() };
        document.dispatchEvent(ev('mouseup', mode, 160));
        const committed = { first: Store.beatById('matrix-beat-2').pos, second: Store.beatById('matrix-beat-3').pos, undo: Store.canUndo(), redo: Store.canRedo() };
        const afterCommit = Store.exportWorkspaceJSON(), commitSemantic = semantic();
        Store.undo(); const undone = Store.beatById('matrix-beat-2').pos === before.positions[0] && Store.beatById('matrix-beat-3').pos === before.positions[1] && JSON.stringify(semantic()) === JSON.stringify(before.semantic) && !Store.canUndo() && Store.canRedo();
        Store.redo(); const redone = Store.beatById('matrix-beat-2').pos === committed.first && Store.beatById('matrix-beat-3').pos === committed.second && JSON.stringify(semantic()) === JSON.stringify(commitSemantic) && Store.canUndo() && !Store.canRedo();

        reset(mode);
        const cancelFirst = document.querySelector(selector(mode, 'matrix-beat-2')), cancelSecond = document.querySelector(selector(mode, 'matrix-beat-3'));
        const cancelGrab = cancelFirst.querySelector(mode === 'v' ? '.vbeat-grabber' : '.beat-grabber');
        const cancelBefore = { raw: Store.exportWorkspaceJSON(), undo: Store.canUndo(), redo: Store.canRedo(), first: cancelFirst.style[prop], second: cancelSecond.style[prop] };
        cancelGrab.dispatchEvent(ev('mousedown', mode, 100));
        document.dispatchEvent(ev('mousemove', mode, 180));
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        const canceled = cancelFirst.style[prop] === cancelBefore.first && cancelSecond.style[prop] === cancelBefore.second && document.querySelector('#tl-drag-bubble').hidden === true && Store.exportWorkspaceJSON() === cancelBefore.raw && Store.canUndo() === cancelBefore.undo && Store.canRedo() === cancelBefore.redo;
        document.dispatchEvent(ev('mouseup', mode, 180));
        const postCancelMouseup = cancelFirst.style[prop] === cancelBefore.first && Store.exportWorkspaceJSON() === cancelBefore.raw && Store.canUndo() === cancelBefore.undo && Store.canRedo() === cancelBefore.redo;
        return { mode, rootNoop, independentNoop, returnToOriginNoop, preview, committed, afterCommit, undone, redone, canceled, postCancelMouseup };
      };
      return { h: run('h'), v: run('v') };
    })()`, true);
    const valid = ['h', 'v'].every(mode => {
      const r = result[mode];
      return r.rootNoop && r.independentNoop && r.returnToOriginNoop && r.preview.changed && r.preview.unchanged && !r.preview.undo && !r.preview.redo && r.committed.undo && !r.committed.redo && r.undone && r.redone && r.canceled && r.postCancelMouseup;
    });
    if (!valid || consoleErrors.length || pageErrors.length) throw new Error(JSON.stringify({ result, consoleErrors, pageErrors }));
    finish(0, 'BEAT DRAG TRANSACTION TEST PASSED');
  } catch (e) {
    finish(1, 'BEAT DRAG TRANSACTION TEST FAILED: ' + (e.stack || e));
  }
});
