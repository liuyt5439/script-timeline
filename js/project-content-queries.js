/* ============================================================
   项目内容只读索引
   - 负责文件标签、资料库定位与跨文件内容检索
   - 不修改作品、引用、分类或检索结果
   ============================================================ */
'use strict';

window.ProjectContentQueries = (function () {
  function create(options) {
    const getActiveProject = options.getActiveProject;
    const stripHtml = options.stripHtml;

    function library() {
      const project = getActiveProject();
      return project ? project.library : null;
    }

    function categoryById(id) {
      const current = library();
      return current && current.categories.find(category => category.id === id) || null;
    }

    function entryById(id) {
      const current = library();
      return current && current.entries.find(entry => entry.id === id) || null;
    }

    function entryCategory(entry) {
      if (!entry || !entry.categoryId) return { id: null, name: '未分类', icon: '🗂️' };
      return categoryById(entry.categoryId) || { id: null, name: '未分类', icon: '🗂️' };
    }

    function allFileTags() {
      const project = getActiveProject();
      if (!project) return [];
      const counts = {};
      project.files.forEach(file => (file.tags || []).forEach(tag => {
        const name = tag.trim();
        if (name) counts[name] = (counts[name] || 0) + 1;
      }));
      return Object.keys(counts)
        .sort((a, b) => counts[b] - counts[a] || a.localeCompare(b, 'zh'))
        .map(name => ({ name, count: counts[name] }));
    }

    function emptySearchResults() {
      return { entries: [], blocks: [], documents: [], notes: [], escapes: [] };
    }

    function searchProject(query) {
      const normalizedQuery = (query || '').trim().toLowerCase();
      const results = emptySearchResults();
      const project = getActiveProject();
      if (!normalizedQuery || !project) return results;

      const hit = (...values) => values.some(value => String(value == null ? '' : value).toLowerCase().includes(normalizedQuery));

      (project.library.entries || []).forEach(entry => {
        if (hit(
          entry.name,
          entry.summary,
          (entry.tags || []).join(' '),
          (entry.fields || []).map(field => field.label + ' ' + field.value).join(' '),
          stripHtml(entry.html)
        )) {
          results.entries.push(entry);
        }
      });

      project.files.forEach(file => {
        (file.blocks || []).forEach(block => {
          if (hit(block.title, stripHtml(block.html), (block.tags || []).join(' '), block.note || '')) {
            results.blocks.push({ file, block });
          }
        });
        if (file.document && hit(stripHtml(file.document.html))) results.documents.push({ file });
        if (file.escape && hit(file.name, file.escape.meta.title, file.escape.meta.room, JSON.stringify(file.escape))) {
          results.escapes.push({ file });
        }
        (file.notes || []).forEach(note => {
          if (hit(stripHtml(note.html))) results.notes.push({ file, note });
        });
      });
      return results;
    }

    return {
      allFileTags,
      library,
      categoryById,
      entryById,
      entryCategory,
      searchProject,
    };
  }

  return { create };
})();
