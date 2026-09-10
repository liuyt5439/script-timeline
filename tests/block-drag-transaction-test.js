'use strict';

// 真实入口回归：事件块横纵拖动均由仓库根 index.html 驱动。
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';

const tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'script-timeline-block-drag-'));
app.setPath('userData', tempUserData);
app.disableHardwareAcceleration();
const root = path.join(__dirname, '..');
const fixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'data-roundtrip-matrix.json'), 'utf8');
let win;
const timeout = setTimeout(() => finish(1, 'BLOCK DRAG TEST TIMEOUT'), 20000);
function cleanupTempUserData() {
  const base = path.resolve(os.tmpdir()), target = path.resolve(tempUserData);
  if (target.startsWith(base + path.sep) && path.basename(target).startsWith('script-timeline-block-drag-')) {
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
        const prop = axis(mode);

        // 1. 正常拖动提交
        reset(mode);
        const block = document.querySelector(blockSelector(mode, 'matrix-block'));
        const before = {
          raw: Store.exportWorkspaceJSON(),
          style: block.style[prop],
          snap: snap(),
          start: Store.blockById('matrix-block').start,
          end: Store.blockById('matrix-block').end,
        };
        block.dispatchEvent(ev('mousedown', mode, 100));
        document.dispatchEvent(ev('mousemove', mode, 180));
        const preview = {
          changed: block.style[prop] !== before.style,
          dragging: block.classList.contains('dragging'),
          rawUnchanged: Store.exportWorkspaceJSON() === before.raw,
          undo: Store.canUndo(),
          redo: Store.canRedo(),
          startUnchanged: Store.blockById('matrix-block').start === before.start,
        };
        document.dispatchEvent(ev('mouseup', mode, 180));
        const committed = {
          notDragging: !block.classList.contains('dragging'),
          undo: Store.canUndo(),
          redo: Store.canRedo(),
          startChanged: Store.blockById('matrix-block').start !== before.start,
          endChanged: Store.blockById('matrix-block').end !== before.end,
        };
        const commitSnap = snap();
        Store.undo();
        const undone = JSON.stringify(snap()) === JSON.stringify(before.snap) && !Store.canUndo() && Store.canRedo();
        Store.redo();
        const redone = JSON.stringify(snap()) === JSON.stringify(commitSnap) && Store.canUndo() && !Store.canRedo();

        // 2. Escape 取消
        reset(mode);
        const cancelBlock = document.querySelector(blockSelector(mode, 'matrix-block'));
        const cancelBefore = {
          raw: Store.exportWorkspaceJSON(),
          style: cancelBlock.style[prop],
          snap: snap(),
        };
        cancelBlock.dispatchEvent(ev('mousedown', mode, 100));
        document.dispatchEvent(ev('mousemove', mode, 180));
        const cancelPreviewChanged = cancelBlock.style[prop] !== cancelBefore.style;
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        const canceled = {
          previewChanged: cancelPreviewChanged,
          styleRestored: cancelBlock.style[prop] === cancelBefore.style,
          notDragging: !cancelBlock.classList.contains('dragging'),
          rawUnchanged: Store.exportWorkspaceJSON() === cancelBefore.raw,
          undo: Store.canUndo(),
          redo: Store.canRedo(),
          snapUnchanged: JSON.stringify(snap()) === JSON.stringify(cancelBefore.snap),
        };
        document.dispatchEvent(ev('mouseup', mode, 180));
        const postCancelMouseup = {
          styleRestored: cancelBlock.style[prop] === cancelBefore.style,
          rawUnchanged: Store.exportWorkspaceJSON() === cancelBefore.raw,
          undo: Store.canUndo(),
          redo: Store.canRedo(),
        };

        // 3. 回原位零历史
        reset(mode);
        const returnBlock = document.querySelector(blockSelector(mode, 'matrix-block'));
        const returnBefore = {
          raw: Store.exportWorkspaceJSON(),
          style: returnBlock.style[prop],
          snap: snap(),
        };
        returnBlock.dispatchEvent(ev('mousedown', mode, 100));
        document.dispatchEvent(ev('mousemove', mode, 180));
        document.dispatchEvent(ev('mousemove', mode, 100));
        document.dispatchEvent(ev('mouseup', mode, 100));
        const returned = {
          styleRestored: returnBlock.style[prop] === returnBefore.style,
          notDragging: !returnBlock.classList.contains('dragging'),
          rawUnchanged: Store.exportWorkspaceJSON() === returnBefore.raw,
          undo: Store.canUndo(),
          redo: Store.canRedo(),
          snapUnchanged: JSON.stringify(snap()) === JSON.stringify(returnBefore.snap),
        };

        // 4. 锚定 stretchMode 下 Escape 也恢复 anchorEl 预览样式
        reset(mode);
        const anchorBlock = document.querySelector(blockSelector(mode, 'matrix-block-2'));
        const anchorElSelector = mode === 'v' ? '.vbeat-marker[data-id="matrix-beat-2"]' : '.beat-marker[data-id="matrix-beat-2"]';
        const anchorEl = document.querySelector(anchorElSelector);
        const anchorBefore = {
          raw: Store.exportWorkspaceJSON(),
          blockStyle: anchorBlock.style[prop],
          anchorStyle: anchorEl ? anchorEl.style[prop] : null,
          snap: snap(),
        };
        anchorBlock.dispatchEvent(ev('mousedown', mode, 100));
        document.dispatchEvent(ev('mousemove', mode, 180));
        const anchorPreviewChanged = anchorEl && anchorEl.style[prop] !== anchorBefore.anchorStyle;
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        const anchorCanceled = {
          previewChanged: anchorPreviewChanged,
          anchorStyleRestored: anchorEl ? anchorEl.style[prop] === anchorBefore.anchorStyle : true,
          blockStyleRestored: anchorBlock.style[prop] === anchorBefore.blockStyle,
          rawUnchanged: Store.exportWorkspaceJSON() === anchorBefore.raw,
          undo: Store.canUndo(),
          redo: Store.canRedo(),
          snapUnchanged: JSON.stringify(snap()) === JSON.stringify(anchorBefore.snap),
        };
        document.dispatchEvent(ev('mouseup', mode, 180));
        const anchorPostMouseup = {
          anchorStyleRestored: anchorEl ? anchorEl.style[prop] === anchorBefore.anchorStyle : true,
          blockStyleRestored: anchorBlock.style[prop] === anchorBefore.blockStyle,
          rawUnchanged: Store.exportWorkspaceJSON() === anchorBefore.raw,
          undo: Store.canUndo(),
          redo: Store.canRedo(),
        };

        return {
          mode,
          preview,
          committed,
          undone,
          redone,
          canceled,
          postCancelMouseup,
          returned,
          anchorCanceled,
          anchorPostMouseup,
        };
      };

      return { h: run('h'), v: run('v') };
    })()`, true);

    const checkPass = r => {
      return (
        r.preview.changed && r.preview.dragging && r.preview.rawUnchanged && !r.preview.undo && !r.preview.redo && r.preview.startUnchanged &&
        r.committed.notDragging && r.committed.undo && !r.committed.redo && r.committed.startChanged && r.committed.endChanged &&
        r.undone && r.redone &&
        r.canceled.previewChanged && r.canceled.styleRestored && r.canceled.notDragging && r.canceled.rawUnchanged && !r.canceled.undo && !r.canceled.redo && r.canceled.snapUnchanged &&
        r.postCancelMouseup.styleRestored && r.postCancelMouseup.rawUnchanged && !r.postCancelMouseup.undo && !r.postCancelMouseup.redo &&
        r.returned.styleRestored && r.returned.notDragging && r.returned.rawUnchanged && !r.returned.undo && !r.returned.redo && r.returned.snapUnchanged &&
        r.anchorCanceled.previewChanged && r.anchorCanceled.anchorStyleRestored && r.anchorCanceled.blockStyleRestored && r.anchorCanceled.rawUnchanged && !r.anchorCanceled.undo && !r.anchorCanceled.redo && r.anchorCanceled.snapUnchanged &&
        r.anchorPostMouseup.anchorStyleRestored && r.anchorPostMouseup.blockStyleRestored && r.anchorPostMouseup.rawUnchanged && !r.anchorPostMouseup.undo && !r.anchorPostMouseup.redo
      );
    };

    const valid = ['h', 'v'].every(mode => checkPass(result[mode]));
    if (!valid || consoleErrors.length || pageErrors.length) throw new Error(JSON.stringify({ result, consoleErrors, pageErrors }, null, 2));
    finish(0, 'BLOCK DRAG TRANSACTION TEST PASSED');
  } catch (e) {
    finish(1, 'BLOCK DRAG TRANSACTION TEST FAILED: ' + (e.stack || e));
  }
});
