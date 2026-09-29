/* ============================================================
   作品编辑快照端口
   - 捕获当前文件、项目资料库与大纲的深拷贝
   - 按调用者注入的规范化规则恢复并保持文件对象身份
   ============================================================ */
'use strict';

window.EditSnapshots = (function () {
  function create(options) {
    const normalizeFile = options.normalizeFile;
    const normalizeLibrary = options.normalizeLibrary;
    const normalizeOutline = options.normalizeOutline;
    const now = options.now || (() => new Date().toISOString());

    function clone(value) {
      return JSON.parse(JSON.stringify(value));
    }

    function capture(file, project) {
      return clone({
        file,
        lib: project ? project.library : null,
        outline: project ? project.outline : null,
      });
    }

    function replaceFields(target, prepared) {
      Object.keys(target).forEach(key => {
        if (!Object.prototype.hasOwnProperty.call(prepared, key)) delete target[key];
      });
      Object.keys(prepared).forEach(key => {
        Object.defineProperty(target, key, { value: prepared[key], writable: true, enumerable: true, configurable: true });
      });
    }

    function restore(file, project, snapshot) {
      if (!snapshot) return false;
      // 所有可失败计算先作用于副本，既不污染历史快照，也不部分覆盖作品。
      const preparedFile = snapshot.file ? normalizeFile(clone(snapshot.file)) : null;
      const preparedLibrary = project && snapshot.lib ? normalizeLibrary(clone(snapshot.lib)) : null;
      const preparedOutline = project && snapshot.outline ? normalizeOutline(clone(snapshot.outline)) : null;
      const timestamp = file && (preparedFile ? preparedFile.meta : file.meta) ? now() : null;
      if (preparedFile) replaceFields(file, preparedFile);
      if (preparedLibrary) project.library = preparedLibrary;
      if (preparedOutline) project.outline = preparedOutline;
      if (file && file.meta) file.meta.updatedAt = timestamp;
      return true;
    }

    function restoreExact(file, project, snapshot) {
      if (!snapshot) return false;
      const prepared = clone(snapshot);
      if (prepared.file) replaceFields(file, prepared.file);
      if (project && Object.prototype.hasOwnProperty.call(prepared, 'lib')) project.library = prepared.lib;
      if (project && Object.prototype.hasOwnProperty.call(prepared, 'outline')) project.outline = prepared.outline;
      return true;
    }

    return { capture, restore, restoreExact };
  }

  return { create };
})();
