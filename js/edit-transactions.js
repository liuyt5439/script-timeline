/* ============================================================
   编辑事务协调器
   - 编排记录、执行、提交、撤销、重做与清空
   - 快照内容、恢复规则和副作用由调用者通过端口注入
   ============================================================ */
'use strict';

window.EditTransactions = (function () {
  function create(options) {
    const history = options.history;
    const capture = options.capture;
    const restore = options.restore;
    const commit = options.commit;
    const replay = options.replay;

    function guarded(action) {
      const before = capture();
      const rollbackState = options.captureRollback ? options.captureRollback(before) : before;
      const savedHistory = history.checkpoint();
      try { return action(before); }
      catch (error) {
        history.restoreCheckpoint(savedHistory);
        try {
          (options.rollback || restore)(rollbackState);
        } catch (rollbackError) {
          throw new AggregateError([error, rollbackError], '编辑失败且无法恢复原状态');
        }
        throw error;
      }
    }

    function run(label, action, commitOptions) {
      guarded(before => {
        history.record(label, before);
        action();
        commit(commitOptions);
      });
    }

    function runSilent(action, commitOptions) {
      guarded(() => {
        action();
        commit(commitOptions);
      });
    }

    function undo() {
      if (!history.canUndo()) return false;
      return guarded(before => {
        const entry = history.undo(before);
        restore(entry.data);
        replay('undo', entry.label);
        return true;
      });
    }

    function redo() {
      if (!history.canRedo()) return false;
      return guarded(before => {
        const entry = history.redo(before);
        restore(entry.data);
        replay('redo', entry.label);
        return true;
      });
    }

    const clear = () => history.clear();
    const canUndo = () => history.canUndo();
    const canRedo = () => history.canRedo();

    return { run, runSilent, undo, redo, clear, canUndo, canRedo };
  }

  return { create };
})();
