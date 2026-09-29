/* ============================================================
   工作区持久化介质适配器
   - 只负责稳定存储键与原始文本读写
   - 不解析 JSON，不规范化数据，不决定事务或错误提示
   ============================================================ */
'use strict';

window.WorkspacePersistence = (function (storage) {
  const WORKSPACE_KEY = 'script-timeline-workspace-v2';
  const LEGACY_PROJECT_KEY = 'script-timeline-project-v1';

  function readWorkspaceText() {
    return storage.getItem(WORKSPACE_KEY);
  }

  function readLegacyProjectText() {
    return storage.getItem(LEGACY_PROJECT_KEY);
  }

  function writeWorkspaceText(text) {
    storage.setItem(WORKSPACE_KEY, text);
  }

  return {
    WORKSPACE_KEY,
    LEGACY_PROJECT_KEY,
    readWorkspaceText,
    readLegacyProjectText,
    writeWorkspaceText,
  };
})(window.localStorage);
