/* ============================================================
   工作区保存协调
   - 负责普通自动保存与显式保存的写入、事件和失败反馈
   - 不负责序列化、导入原子写入、备份或作品规范化
   ============================================================ */
'use strict';

window.WorkspaceSaveCoordinator = (function () {
  function create(options) {
    const repository = options.repository;
    const getWorkspace = options.getWorkspace;
    const emit = options.emit;
    const toast = options.toast;
    const logError = options.logError;
    const delay = options.delay == null ? 400 : options.delay;

    function persist(logFailure) {
      const protection = options.getSaveBlockReason && options.getSaveBlockReason();
      if (protection) {
        if (!logFailure) toast(protection, 'err');
        return false;
      }
      try {
        repository.saveWorkspace(getWorkspace());
        emit('saved');
        return true;
      } catch (error) {
        if (logFailure) logError('保存失败', error);
        toast('保存失败：' + error.message, 'err');
        return false;
      }
    }

    const scheduleSave = options.debounce(() => {
      persist(true);
    }, delay);

    function save() {
      return persist(false);
    }

    return { scheduleSave, save };
  }

  return { create };
})();
