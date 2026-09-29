/* ============================================================
   工作区激活与文件切换
   - 负责活动项目/文件查询与激活生命周期编排
   - 不负责 schema、作品规范化、持久化或项目树 CRUD
   ============================================================ */
'use strict';

window.WorkspaceNavigation = (function () {
  function create(options) {
    const state = options.state;
    const normalizeWorkspace = options.normalizeWorkspace;
    const clearTransactions = options.clearTransactions;
    const resetEditorSession = options.resetEditorSession;
    const setProject = options.setProject;
    const resetSessionBaseline = options.resetSessionBaseline;
    const getSessionProjectId = options.getSessionProjectId;
    const emit = options.emit;
    const prepareProject = options.prepareProject || (file => file);

    const workspace = () => state.workspace;

    function activeProject() {
      if (!state.workspace) return null;
      return state.workspace.projects.find(project => project.id === state.workspace.activeProjectId)
        || state.workspace.projects[0]
        || null;
    }

    const activeFile = () => state.project;
    const engineOf = file => (file && file.engine === 'escape') ? 'escape' : 'timeline';

    function prepareWorkspace(nextWorkspace) {
      const prepared = normalizeWorkspace(nextWorkspace);
      const project = prepared.projects.find(item => item.id === prepared.activeProjectId)
        || prepared.projects[0];
      const file = prepareProject(project.files.find(item => item.id === prepared.activeFileId)
        || project.files[0]);
      prepared.activeProjectId = project.id;
      prepared.activeFileId = file.id;
      const baseline = options.prepareSessionBaseline && options.prepareSessionBaseline(project);
      return { workspace: prepared, project, file, baseline };
    }

    function commitWorkspace(plan) {
      state.workspace = plan.workspace;
      clearTransactions();
      setProject(plan.file);
      resetSessionBaseline(plan.baseline);
      emit('workspace', state.workspace);
    }

    function setWorkspace(nextWorkspace) {
      commitWorkspace(prepareWorkspace(nextWorkspace));
    }

    function setActiveFile(fileId, projectId) {
      const currentWorkspace = state.workspace;
      let project = projectId
        ? currentWorkspace.projects.find(item => item.id === projectId)
        : activeProject();
      if (!project) project = currentWorkspace.projects[0];
      const file = prepareProject(project.files.find(item => item.id === fileId) || project.files[0]);
      currentWorkspace.activeProjectId = project.id;
      currentWorkspace.activeFileId = file.id;
      clearTransactions();
      resetEditorSession();
      setProject(file);
      if (getSessionProjectId() !== project.id) resetSessionBaseline();
      emit('workspace', currentWorkspace);
    }

    return {
      workspace,
      activeProject,
      activeFile,
      engineOf,
      setWorkspace,
      prepareWorkspace,
      commitWorkspace,
      setActiveFile,
    };
  }

  return { create };
})();
