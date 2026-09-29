'use strict';

// 真实入口回归：事件块横纵边缘缩放均由仓库根 index.html 驱动。
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';

const tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'script-timeline-block-resize-'));
app.setPath('userData', tempUserData);
app.disableHardwareAcceleration();
const root = path.join(__dirname, '..');
const fixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'data-roundtrip-matrix.json'), 'utf8');
let win;
const timeout = setTimeout(() => finish(1, 'BLOCK RESIZE TEST TIMEOUT'), 20000);
function cleanupTempUserData() {
  const base = path.resolve(os.tmpdir()), t = path.resolve(tempUserData);
  if (t.startsWith(base + path.sep) && path.basename(t).startsWith('script-timeline-block-resize-')) {
    try { fs.rmSync(t, { recursive: true, force: true }); } catch (_) { /* best effort */ }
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
      try {
        const fixture = ${JSON.stringify(fixture)};
        const axis = mode => mode === 'v' ? 'top' : 'left';
      const sizeAxis = mode => mode === 'v' ? 'height' : 'width';
      const blockSelector = (mode, id) => (mode === 'v' ? '#tl-vtracks .block[data-id="' : '#tl-tracks .block[data-id="') + id + '"]';
      const ev = (type, mode, pos, extra) => new MouseEvent(type, Object.assign({
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: mode === 'v' ? 120 : pos,
        clientY: mode === 'v' ? pos : 120
      }, extra || {}));

      const reset = mode => {
        Store.importWorkspaceJSON(fixture);
        const b = Store.blockById('matrix-block');
        if (b) b.end = b.start + 1.2;
        Store.setLayout(mode);
        Store.setBeatMode('ripple');
        Timeline.refresh();
      };

      const snap = () => {
        const f = Store.activeFile();
        return {
          blocks: f.blocks.map(b => ({ id: b.id, start: b.start, end: b.end, lane: b.lane, yOff: b.yOff })),
          beats: Store.beats().map(b => ({ id: b.id, pos: b.pos })),
        };
      };

      const run = mode => {
        const posProp = axis(mode);
        const sizeProp = sizeAxis(mode);

        // 1. 正常右/下边缘 (end) 缩放提交
        reset(mode);
        const block = document.querySelector(blockSelector(mode, 'matrix-block'));
        const rh = block.querySelector('.b-resize.r');
        const before = {
          raw: Store.exportWorkspaceJSON(),
          pos: block.style[posProp],
          size: block.style[sizeProp],
          snap: snap(),
          start: Store.blockById('matrix-block').start,
          end: Store.blockById('matrix-block').end,
        };
        rh.dispatchEvent(ev('mousedown', mode, 150));
        document.dispatchEvent(ev('mousemove', mode, 230));
        const preview = {
          sizeChanged: block.style[sizeProp] !== before.size,
          resizing: block.classList.contains('resizing'),
          rawUnchanged: Store.exportWorkspaceJSON() === before.raw,
          undo: Store.canUndo(),
          redo: Store.canRedo(),
          endUnchanged: Store.blockById('matrix-block').end === before.end,
        };
        document.dispatchEvent(ev('mouseup', mode, 230));
        const committed = {
          notResizing: !block.classList.contains('resizing'),
          undo: Store.canUndo(),
          redo: Store.canRedo(),
          startUnchanged: Store.blockById('matrix-block').start === before.start,
          endChanged: Store.blockById('matrix-block').end !== before.end,
        };
        const commitSnap = snap();
        Store.undo();
        const undone = JSON.stringify(snap()) === JSON.stringify(before.snap) && !Store.canUndo() && Store.canRedo();
        Store.redo();
        const redone = JSON.stringify(snap()) === JSON.stringify(commitSnap) && Store.canUndo() && !Store.canRedo();

        // 2. 右/下边缘 (end) 缩放中途 Escape 取消
        reset(mode);
        const cancelBlock = document.querySelector(blockSelector(mode, 'matrix-block'));
        const cancelRh = cancelBlock.querySelector('.b-resize.r');
        const cancelBefore = {
          raw: Store.exportWorkspaceJSON(),
          pos: cancelBlock.style[posProp],
          size: cancelBlock.style[sizeProp],
          snap: snap(),
        };
        cancelRh.dispatchEvent(ev('mousedown', mode, 150));
        document.dispatchEvent(ev('mousemove', mode, 230));
        const cancelPreviewChanged = cancelBlock.style[sizeProp] !== cancelBefore.size;
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        const canceled = {
          previewChanged: cancelPreviewChanged,
          sizeRestored: cancelBlock.style[sizeProp] === cancelBefore.size,
          posRestored: cancelBlock.style[posProp] === cancelBefore.pos,
          notResizing: !cancelBlock.classList.contains('resizing'),
          rawUnchanged: Store.exportWorkspaceJSON() === cancelBefore.raw,
          undo: Store.canUndo(),
          redo: Store.canRedo(),
          snapUnchanged: JSON.stringify(snap()) === JSON.stringify(cancelBefore.snap),
        };
        document.dispatchEvent(ev('mouseup', mode, 230));
        const postCancelMouseup = {
          sizeRestored: cancelBlock.style[sizeProp] === cancelBefore.size,
          posRestored: cancelBlock.style[posProp] === cancelBefore.pos,
          rawUnchanged: Store.exportWorkspaceJSON() === cancelBefore.raw,
          undo: Store.canUndo(),
          redo: Store.canRedo(),
        };

        // 3. 左/上边缘 (start) 缩放中途 Escape 取消
        reset(mode);
        const startBlock = document.querySelector(blockSelector(mode, 'matrix-block'));
        const startLh = startBlock.querySelector('.b-resize.l');
        const startBefore = {
          raw: Store.exportWorkspaceJSON(),
          pos: startBlock.style[posProp],
          size: startBlock.style[sizeProp],
          snap: snap(),
        };
        startLh.dispatchEvent(ev('mousedown', mode, 100));
        document.dispatchEvent(ev('mousemove', mode, 60));
        const startPreviewPosChanged = startBlock.style[posProp] !== startBefore.pos;
        const startPreviewSizeChanged = startBlock.style[sizeProp] !== startBefore.size;
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        const startCanceled = {
          posChanged: startPreviewPosChanged,
          sizeChanged: startPreviewSizeChanged,
          posRestored: startBlock.style[posProp] === startBefore.pos,
          sizeRestored: startBlock.style[sizeProp] === startBefore.size,
          notResizing: !startBlock.classList.contains('resizing'),
          rawUnchanged: Store.exportWorkspaceJSON() === startBefore.raw,
          undo: Store.canUndo(),
          redo: Store.canRedo(),
          snapUnchanged: JSON.stringify(snap()) === JSON.stringify(startBefore.snap),
        };
        document.dispatchEvent(ev('mouseup', mode, 60));
        const startPostCancelMouseup = {
          posRestored: startBlock.style[posProp] === startBefore.pos,
          sizeRestored: startBlock.style[sizeProp] === startBefore.size,
          rawUnchanged: Store.exportWorkspaceJSON() === startBefore.raw,
          undo: Store.canUndo(),
          redo: Store.canRedo(),
        };

        // 4. 移回原位零历史
        reset(mode);
        const returnBlock = document.querySelector(blockSelector(mode, 'matrix-block'));
        const returnRh = returnBlock.querySelector('.b-resize.r');
        const returnBefore = {
          raw: Store.exportWorkspaceJSON(),
          pos: returnBlock.style[posProp],
          size: returnBlock.style[sizeProp],
          snap: snap(),
        };
        returnRh.dispatchEvent(ev('mousedown', mode, 150));
        document.dispatchEvent(ev('mousemove', mode, 230));
        document.dispatchEvent(ev('mousemove', mode, 150));
        document.dispatchEvent(ev('mouseup', mode, 150));
        const returned = {
          posRestored: returnBlock.style[posProp] === returnBefore.pos,
          sizeRestored: returnBlock.style[sizeProp] === returnBefore.size,
          notResizing: !returnBlock.classList.contains('resizing'),
          rawUnchanged: Store.exportWorkspaceJSON() === returnBefore.raw,
          undo: Store.canUndo(),
          redo: Store.canRedo(),
          snapUnchanged: JSON.stringify(snap()) === JSON.stringify(returnBefore.snap),
        };

        return {
          mode,
          preview,
          committed,
          undone,
          redone,
          canceled,
          postCancelMouseup,
          startCanceled,
          startPostCancelMouseup,
          returned,
        };
      };

        return { h: run('h'), v: run('v') };
      } catch (err) {
        return { error: err.stack || err.toString() };
      }
    })()`, true);

    if (result.error) throw new Error('RENDERER ERROR: ' + result.error);
    const checkPass = r => {
      return (
        r.preview.sizeChanged && r.preview.resizing && r.preview.rawUnchanged && !r.preview.undo && !r.preview.redo && r.preview.endUnchanged &&
        r.committed.notResizing && r.committed.undo && !r.committed.redo && r.committed.startUnchanged && r.committed.endChanged &&
        r.undone && r.redone &&
        r.canceled.previewChanged && r.canceled.sizeRestored && r.canceled.posRestored && r.canceled.notResizing && r.canceled.rawUnchanged && !r.canceled.undo && !r.canceled.redo && r.canceled.snapUnchanged &&
        r.postCancelMouseup.sizeRestored && r.postCancelMouseup.posRestored && r.postCancelMouseup.rawUnchanged && !r.postCancelMouseup.undo && !r.postCancelMouseup.redo &&
        r.startCanceled.posChanged && r.startCanceled.sizeChanged && r.startCanceled.posRestored && r.startCanceled.sizeRestored && r.startCanceled.notResizing && r.startCanceled.rawUnchanged && !r.startCanceled.undo && !r.startCanceled.redo && r.startCanceled.snapUnchanged &&
        r.startPostCancelMouseup.posRestored && r.startPostCancelMouseup.sizeRestored && r.startPostCancelMouseup.rawUnchanged && !r.startPostCancelMouseup.undo && !r.startPostCancelMouseup.redo &&
        r.returned.posRestored && r.returned.sizeRestored && r.returned.notResizing && r.returned.rawUnchanged && !r.returned.undo && !r.returned.redo && r.returned.snapUnchanged
      );
    };

    const valid = ['h', 'v'].every(mode => checkPass(result[mode]));
    if (!valid || consoleErrors.length || pageErrors.length) throw new Error(JSON.stringify({ result, consoleErrors, pageErrors }, null, 2));
    finish(0, 'BLOCK RESIZE TRANSACTION TEST PASSED');
  } catch (e) {
    finish(1, 'BLOCK RESIZE TRANSACTION TEST FAILED: ' + (e.stack || e));
  }
});
