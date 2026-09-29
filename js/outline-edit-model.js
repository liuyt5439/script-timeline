'use strict';

// Explicit outline and types. All changes belong to the supplied outline.
window.OutlineEditModel = (function () {
  const queries = (outline, types) => window.OutlineQueries.create({ getActiveProject: () => ({ outline }), types, colors: [] });
  function setText(node, key, value) { node[key] = value; }
  function uiPosition(types, node, target, pos) {
    const ti = types.findIndex(t => t.id === target.type), ni = types.findIndex(t => t.id === node.type);
    return pos === 'inside' && ti >= ni ? 'after' : pos;
  }
  // 移动节点：pos = 'before' | 'after' | 'inside'，target 为目标节点 id
  function moveOutlineNode(o, types, id, targetId, pos) {
    const q = queries(o, types);
    const n = q.nodeById(id);
    const t = q.nodeById(targetId);
    if (!o || !n || !t || n.id === t.id) return;

      const tType = types.findIndex(x => x.id === t.type);
      const nType = types.findIndex(x => x.id === n.type);
      if (pos === 'inside') {
        // 目标必须是更上层，且不能形成环
        if (tType >= nType) return;
        let anc = t;
        const seen = new Set([id]);
        while (anc) {
          if (anc.id === id) return;
          if (seen.has(anc.id)) return;
          seen.add(anc.id);
          anc = anc.parent ? q.nodeById(anc.parent) : null;
        }
        n.parent = t.id;
        n.sort = q.nextSort(t.id);
      } else {
        // before / after：与目标成为兄弟（目标类型不同则改为目标父级下）
        const parentId = (tType > nType) ? t.id : t.parent;
        const siblings = q.children(parentId);
        const sibs = siblings.filter(s => s.id !== id);
        const ti = sibs.findIndex(s => s.id === t.id);
        if (ti < 0) return;
        const at = pos === 'before' ? ti : ti + 1;
        n.parent = parentId;
        sibs.splice(at, 0, n);
        sibs.forEach((s, i) => { s.sort = i; });
      }
  }

  // 设置大纲节点颜色（含其后代清色，保证按幕着色直观）
  function setOutlineColor(o, types, id, color) {
    const q = queries(o, types);
    const n = q.nodeById(id);
    if (!o || !n) return;

      n.color = color;
      const walk = pid => q.children(pid).forEach(k => { k.color = ''; walk(k.id); });
      walk(id);
  }

  return { setText, moveOutlineNode, setOutlineColor, uiPosition };
})();
