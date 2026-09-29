/* ============================================================
   工作区 Repository
   - 负责持久化工作区 JSON 的解析、序列化、读取与写入
   - 不负责 schema 校验、规范化、迁移、事务或错误提示
   ============================================================ */
'use strict';

window.WorkspaceRepository = (function () {
  function create(persistence) {
    if (!persistence) throw new Error('WorkspacePersistence is required');

    function parseStoredText(text) {
      return text ? JSON.parse(text) : null;
    }

    function readWorkspace(onRead) {
      const text = persistence.readWorkspaceText();
      if (onRead) onRead(text);
      return parseStoredText(text);
    }

    function readLegacyProject(onRead) {
      const text = persistence.readLegacyProjectText();
      if (onRead) onRead(text);
      return parseStoredText(text);
    }

    function serializeWorkspace(workspace) {
      return JSON.stringify(workspace);
    }

    function saveWorkspace(workspace) {
      persistence.writeWorkspaceText(serializeWorkspace(workspace));
    }

    function writeSerializedWorkspace(text) {
      persistence.writeWorkspaceText(text);
    }

    return {
      readWorkspace,
      readLegacyProject,
      serializeWorkspace,
      saveWorkspace,
      writeSerializedWorkspace,
    };
  }

  return { create };
})();
