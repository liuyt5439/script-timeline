/* ============================================================
   大纲层级只读查询
   - 负责活动项目大纲的层级、类型、颜色继承和排序派生
   - 不创建、移动、着色、删除或持久化节点
   ============================================================ */
'use strict';

window.OutlineQueries = (function () {
  function create(options) {
    const getActiveProject = options.getActiveProject;
    const types = options.types;
    const colors = options.colors;

    function outline() {
      const project = getActiveProject();
      return project ? project.outline : null;
    }

    function nodeById(id) {
      const current = outline();
      return current && current.nodes.find(node => node.id === id) || null;
    }

    function children(parentId) {
      const current = outline();
      if (!current) return [];
      return current.nodes
        .filter(node => (node.parent || null) === (parentId || null))
        .sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.id.localeCompare(b.id));
    }

    function top() {
      return children(null);
    }

    function typeById(id) {
      return types.find(type => type.id === id) || types[2];
    }

    function childTypes(typeId) {
      const index = types.findIndex(type => type.id === typeId);
      if (index < 0) return ['chapter'];
      return [types[Math.min(index + 1, types.length - 1)].id];
    }

    function effectiveColor(node) {
      let current = node;
      const seen = new Set();
      while (current) {
        if (seen.has(current.id)) break;
        seen.add(current.id);
        if (current.color) return current.color;
        current = current.parent ? nodeById(current.parent) : null;
      }
      return colors[0];
    }

    function nextSort(parentId) {
      const items = children(parentId);
      return items.length ? Math.max(...items.map(item => item.sort || 0)) + 1 : 0;
    }

    return {
      outline,
      nodeById,
      children,
      top,
      typeById,
      childTypes,
      effectiveColor,
      nextSort,
    };
  }

  return { create };
})();
