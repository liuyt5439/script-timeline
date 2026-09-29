/* ============================================================
   编辑历史栈内核
   - 只负责 undo / redo 条目的容量、转移与清空
   - 条目数据保持不透明；快照与恢复由调用者负责
   ============================================================ */
'use strict';

window.EditHistory = (function () {
  function create(maxEntries) {
    const max = Number.isInteger(maxEntries) && maxEntries > 0 ? maxEntries : 120;
    const undoEntries = [];
    const redoEntries = [];

    function record(label, data) {
      undoEntries.push({ label, data });
      if (undoEntries.length > max) undoEntries.shift();
      redoEntries.length = 0;
    }

    function undo(currentData) {
      const entry = undoEntries.pop();
      if (!entry) return null;
      redoEntries.push({ label: entry.label, data: currentData });
      return entry;
    }

    function redo(currentData) {
      const entry = redoEntries.pop();
      if (!entry) return null;
      undoEntries.push({ label: entry.label, data: currentData });
      return entry;
    }

    function clear() {
      undoEntries.length = 0;
      redoEntries.length = 0;
    }

    function checkpoint() {
      return { undo: undoEntries.slice(), redo: redoEntries.slice() };
    }

    function restoreCheckpoint(saved) {
      undoEntries.splice(0, undoEntries.length, ...saved.undo);
      redoEntries.splice(0, redoEntries.length, ...saved.redo);
    }

    const canUndo = () => undoEntries.length > 0;
    const canRedo = () => redoEntries.length > 0;

    return { record, undo, redo, clear, canUndo, canRedo, checkpoint, restoreCheckpoint };
  }

  return { create };
})();
