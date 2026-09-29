/* ============================================================
   项目面板 projects.js
   - 左侧面板：项目列表 / 文件夹·文件树 / 标签筛选
   - 新建项目、导入项目、新建文件夹 / 文件、重命名、删除
   ============================================================ */
'use strict';

window.Projects = (function () {
  const $ = U.$;
  let collapsed = new Set();   // 折叠的文件夹 id
  let tagFilter = null;        // 文件标签筛选

  /* ---------------- 整体渲染 ---------------- */
  function render() {
    const ws = Store.workspace();
    if (!ws) return;
    renderProjects(ws);
    renderContent(ws);
    renderFiles(ws);
    renderTags(ws);
  }

  function activeTabName() {
    const active = document.querySelector('.tab-btn.active');
    return active ? active.dataset.tab : null;
  }

  function openContentFile(fileId, tab) {
    if (Store.workspace().activeFileId !== fileId) Store.setActiveFile(fileId);
    App.switchTab(tab);
    renderContent(Store.workspace());
  }

  /* ---------------- 平行内容导航 ---------------- */
  function renderContent(ws) {
    const box = $('#pp-content-nav');
    if (!box) return;
    box.innerHTML = '';
    const ap = ws.projects.find(p => p.id === ws.activeProjectId);
    if (!ap) return;
    const files = ap.files.filter(f => Store.engineOf(f) === 'timeline');
    const currentTab = activeTabName();

    function appendFileGroup(title, icon, tab) {
      const group = document.createElement('div'); group.className = 'pp-content-group';
      const head = document.createElement('div'); head.className = 'pp-content-heading'; head.textContent = icon + ' ' + title; group.appendChild(head);
      files.forEach(f => {
        const item = document.createElement('div');
        item.className = 'pp-item pp-content-file' + (ws.activeFileId === f.id && currentTab === tab ? ' active' : '');
        item.dataset.view = tab; item.dataset.fileId = f.id;
        item.innerHTML = '<span class="ficon">' + icon + '</span><span class="name">' + U.escapeHtml(f.name) + '</span>';
        item.title = '打开「' + f.name + '」的' + title;
        item.addEventListener('click', () => openContentFile(f.id, tab));
        group.appendChild(item);
      });
      if (!files.length) group.appendChild(Object.assign(document.createElement('div'), { className: 'pp-empty', textContent: '没有时间轴文件' }));
      box.appendChild(group);
    }

    appendFileGroup('时间轴', '🎬', 'timeline');
    const libraryGroup = document.createElement('div'); libraryGroup.className = 'pp-content-group';
    const libraryHead = document.createElement('div'); libraryHead.className = 'pp-content-heading'; libraryHead.textContent = '📚 资料库'; libraryGroup.appendChild(libraryHead);
    const library = document.createElement('div');
    library.className = 'pp-item pp-content-library' + (currentTab === 'library' ? ' active' : '');
    library.dataset.view = 'library'; library.innerHTML = '<span class="ficon">📚</span><span class="name">项目资料库</span>';
    library.addEventListener('click', () => { App.switchTab('library'); renderContent(Store.workspace()); });
    libraryGroup.appendChild(library); box.appendChild(libraryGroup);
    appendFileGroup('文档', '📝', 'document');
  }

  /* ---------------- 项目列表 ---------------- */
  function renderProjects(ws) {
    const list = $('#pp-project-list');
    if (!list) return;
    list.innerHTML = '';
    ws.projects.forEach(p => {
      const active = p.id === ws.activeProjectId;
      const item = document.createElement('div');
      item.className = 'pp-item pp-project' + (active ? ' active' : '');
      item.innerHTML = '<span class="dot" style="background:' + (p.color || '#888') + '"></span>' +
        '<span class="name">' + U.escapeHtml(p.name) + '</span>';
      item.addEventListener('click', () => {
        if (!active) Store.setActiveFile(p.files[0].id, p.id);
      });
      item.addEventListener('dblclick', e => {
        e.stopPropagation();
        startInlineRename(item, p.name, v => Store.renameProject(p.id, v));
      });
      item.addEventListener('contextmenu', e => {
        e.preventDefault();
        e.stopPropagation();
        U.showMenu(e.clientX, e.clientY, [
          { label: '切换到此项目', action: () => Store.setActiveFile(p.files[0].id, p.id) },
          { label: '重命名', action: () => startInlineRename(item, p.name, v => Store.renameProject(p.id, v)) },
          { label: '🧩 在此项目新建谜题文件', action: () => {
            const name = prompt('谜题名称：', '谜题 · 新房间');
            if (name && name.trim()) Store.createEscapeFile(p.id, name.trim(), null);
          } },
          { sep: true },
          {
            label: '删除项目', danger: true, action: () => {
              if (ws.projects.length <= 1) { U.toast('至少保留一个项目', 'err'); return; }
              if (confirm('删除项目「' + p.name + '」将删除其下所有文件，确定？')) Store.deleteProject(p.id);
            },
          },
        ]);
      });
      list.appendChild(item);
    });
  }

  /* ---------------- 文件树 ---------------- */
  function renderFiles(ws) {
    const ap = ws.projects.find(p => p.id === ws.activeProjectId);
    const tree = $('#pp-file-tree');
    if (!tree) return;
    tree.innerHTML = '';
    if (!ap) return;

    const filesByFolder = {};
    ap.files.forEach(f => { (filesByFolder[f.folderId] = filesByFolder[f.folderId] || []).push(f); });
    const rootFolders = ap.folders.filter(fd => !fd.parent);

    const renderFile = f => {
      const el = document.createElement('div');
      const filtered = tagFilter && !(f.tags || []).includes(tagFilter);
      el.className = 'pp-item pp-file' +
        (ws.activeFileId === f.id ? ' active' : '') +
        (filtered ? ' filtered-out' : '');
      el.innerHTML = '<span class="ficon">' + (Store.engineOf(f) === 'escape' ? '🧩' : '📄') + '</span><span class="name">' + U.escapeHtml(f.name) + '</span>';
      el.addEventListener('click', () => Store.setActiveFile(f.id));
      el.addEventListener('dblclick', e => {
        e.stopPropagation();
        startInlineRename(el, f.name, v => Store.renameFile(f.id, v));
      });
      el.addEventListener('contextmenu', e => {
        e.preventDefault();
        e.stopPropagation();
        U.showMenu(e.clientX, e.clientY, [
          { label: '打开', action: () => Store.setActiveFile(f.id) },
          { label: '重命名', action: () => startInlineRename(el, f.name, v => Store.renameFile(f.id, v)) },
          { label: '编辑标签…', action: () => editFileTags(f) },
          { sep: true },
          { label: '删除文件', danger: true, action: () => { if (confirm('删除文件「' + f.name + '」？')) Store.deleteFile(f.id); } },
        ]);
      });
      return el;
    };

    rootFolders.forEach(fd => {
      const files = filesByFolder[fd.id] || [];
      const el = document.createElement('div');
      el.className = 'pp-folder';
      const isCollapsed = collapsed.has(fd.id);
      const head = document.createElement('div');
      head.className = 'pp-item pp-folder-head' + (isCollapsed ? ' collapsed' : '');
      head.innerHTML = '<span class="arrow">' + (isCollapsed ? '▶' : '▼') + '</span>' +
        '<span class="ficon">📁</span><span class="name">' + U.escapeHtml(fd.name) + '</span>';
      head.addEventListener('click', e => {
        e.stopPropagation();
        if (collapsed.has(fd.id)) collapsed.delete(fd.id); else collapsed.add(fd.id);
        renderFiles(Store.workspace());
      });
      head.addEventListener('dblclick', e => {
        e.stopPropagation();
        startInlineRename(head, fd.name, v => Store.renameFolder(Store.workspace().activeProjectId, fd.id, v));
      });
      head.addEventListener('contextmenu', e => {
        e.preventDefault();
        e.stopPropagation();
        U.showMenu(e.clientX, e.clientY, [
          { label: '在此新建文件', action: () => Store.createFile(Store.workspace().activeProjectId, '新剧本', fd.id) },
          { label: '重命名文件夹', action: () => startInlineRename(head, fd.name, v => Store.renameFolder(Store.workspace().activeProjectId, fd.id, v)) },
          { sep: true },
          {
            label: '删除文件夹', danger: true, action: () => {
              if (confirm('删除文件夹「' + fd.name + '」？其中的文件会移到根目录。')) Store.deleteFolder(Store.workspace().activeProjectId, fd.id);
            },
          },
        ]);
      });
      el.appendChild(head);
      if (!isCollapsed) {
        const body = document.createElement('div');
        body.className = 'pp-folder-body';
        files.forEach(f => body.appendChild(renderFile(f)));
        if (!files.length) body.innerHTML = '<div class="pp-empty">空文件夹</div>';
        el.appendChild(body);
      }
      tree.appendChild(el);
    });

    (filesByFolder[null] || []).forEach(f => tree.appendChild(renderFile(f)));

    const total = ap.files.length;
    if (!total) tree.innerHTML = '<div class="pp-empty">还没有文件，点上方「📄＋」新建</div>';
  }

  /* ---------------- 标签筛选 ---------------- */
  function renderTags(ws) {
    const box = $('#pp-tag-list');
    if (!box) return;
    box.innerHTML = '';
    const tags = Store.allFileTags();
    if (!tags.length) {
      box.innerHTML = '<div class="pp-empty">文件还没有标签</div>';
      return;
    }
    tags.forEach(t => {
      const el = document.createElement('div');
      el.className = 'pp-item pp-tag' + (tagFilter === t.name ? ' active' : '');
      el.innerHTML = '<span class="ficon">🏷️</span><span class="name">' + U.escapeHtml(t.name) + '</span><span class="cnt">' + t.count + '</span>';
      el.title = '点击按该标签筛选文件（再点取消）';
      el.addEventListener('click', () => {
        tagFilter = tagFilter === t.name ? null : t.name;
        renderFiles(Store.workspace());
      });
      box.appendChild(el);
    });
  }

  function editFileTags(f) {
    const v = prompt('文件标签（用逗号分隔，用于在项目面板按标签筛选文件）：', (f.tags || []).join('，'));
    if (v == null) return;
    Store.setFileTags(f.id, v.split(/[,，]/));
  }

  /* ---------------- 行内重命名 ---------------- */
  function startInlineRename(el, current, commit) {
    const nameEl = el.querySelector('.name');
    if (!nameEl) return;
    const input = document.createElement('input');
    input.className = 'pp-rename';
    input.value = current;
    nameEl.replaceWith(input);
    input.focus();
    input.select();
    let finished = false;
    const finish = ok => {
      if (finished) return;
      finished = true;
      const v = input.value.trim();
      if (ok && v && v !== current) commit(v);
      else render();
    };
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('mousedown', e => e.stopPropagation());
  }

  /* ---------------- 面板开关 ---------------- */
  function togglePanel() {
    const panel = $('#project-panel');
    panel.classList.toggle('open');
    const btn = $('#tl-toggle-project');
    if (btn) btn.classList.toggle('active', panel.classList.contains('open'));
    setTimeout(() => Timeline.refresh(), 50);
  }

  /* ---------------- 导入项目 ---------------- */
  const hiddenInput = document.createElement('input');
  hiddenInput.type = 'file';
  hiddenInput.accept = '.json,application/json';
  hiddenInput.style.display = 'none';
  document.body.appendChild(hiddenInput);

  function pickImport(wholeWorkspace) {
    hiddenInput.accept = wholeWorkspace ? '.json,application/json' : '.json,application/json';
    hiddenInput.onchange = () => {
      const f = hiddenInput.files[0];
      hiddenInput.value = '';
      if (!f) return;
      U.readFileAsText(f).then(text => {
        try {
          if (wholeWorkspace) {
            const warning = Store.workspaceLoadFailure()
              ? '原始存档加载失败，目前显示临时工作区。请先从导出菜单保全原始存档；导入有效工作区将替换原档并恢复保存，确定？'
              : '导入工作区将替换当前所有项目，确定？';
            if (!confirm(warning)) return;
            Store.importWorkspaceJSON(text);
            U.toast('工作区导入成功', 'ok');
          } else {
            Store.importJSON(text);
            U.toast('项目导入成功', 'ok');
          }
        } catch (e) {
          U.toast('导入失败：' + e.message, 'err');
        }
      });
    };
    hiddenInput.click();
  }

  // 导入「修改包」：应用本次修改并弹出总结
  function pickChangePackage() {
    hiddenInput.accept = '.json,application/json';
    hiddenInput.onchange = () => {
      const f = hiddenInput.files[0];
      hiddenInput.value = '';
      if (!f) return;
      U.readFileAsText(f).then(text => {
        try {
          const report = Store.applyChangePackageFromText(text);
          // 若修改包新增了文件，自动切换到它，让用户立刻看到
          if (report.addedFiles && report.addedFiles.length) {
            const ap = Store.activeProject();
            if (ap) Store.setActiveFile(report.addedFiles[0], ap.id);
          }
          U.toast('修改包导入完成', 'ok');
          if (window.App && App.showImportSummary) App.showImportSummary(report);
        } catch (e) {
          U.toast('修改包导入失败：' + e.message, 'err');
        }
      });
    };
    hiddenInput.click();
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    $('#pp-new-project').addEventListener('click', () => {
      const name = prompt('新项目名称：', '新项目');
      if (name && name.trim()) Store.createProject(name.trim());
    });
    $('#pp-import-project').addEventListener('click', () => pickImport(false));
    $('#pp-new-folder').addEventListener('click', () => {
      const ap = Store.activeProject();
      if (ap) Store.createFolder(ap.id, '新文件夹');
    });
    $('#pp-new-file').addEventListener('click', () => {
      const ap = Store.activeProject();
      if (ap) Store.createFile(ap.id, '新剧本', null);
    });
    $('#tl-toggle-project').addEventListener('click', togglePanel);

    Store.on('workspace', render);
    Store.on('project', render);
    render();
  }

  return { init, render, renderContent, togglePanel, pickImport, pickChangePackage };
})();
