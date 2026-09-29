'use strict';

window.OutlineEditCommands = (function () {
  function create(options) {
    const model = options.model;
    const nodeById = id => { const o = options.getOutline(); return o && o.nodes.find(n => n.id === id); };
    function run(id, label, action, silent) {
      if (!nodeById(id)) return false;
      const write = () => {
        const o = options.getOutline(), n = nodeById(id);
        if (!n) throw Error('大纲节点在提交前已失效');
        action(o, n);
      };
      if (silent) options.mutateSilent(write, { skipRefresh: true });
      else options.mutate(label, write);
      return true;
    }
    function setText(id, key, value) {
      if (!['title', 'summary', 'note'].includes(key) || typeof value !== 'string') return false;
      return run(id, '', (_o, n) => model.setText(n, key, value), true);
    }
    const clearNote = id => run(id, '清空注释', (_o, n) => model.setText(n, 'note', ''));
    function move(id, targetId, pos) {
      if (id === targetId || !nodeById(targetId)) return false;
      return run(id, '移动大纲节点', o => model.moveOutlineNode(o, options.types, id, targetId, pos));
    }
    function moveFromUI(id, targetId, pos) {
      const n = nodeById(id), t = nodeById(targetId);
      return n && t ? move(id, targetId, model.uiPosition(options.types, n, t, pos)) : false;
    }
    const setColor = (id, color) => run(id, '设置大纲幕色', o => model.setOutlineColor(o, options.types, id, color));
    return { setText, clearNote, move, moveFromUI, setColor };
  }
  return { create };
})();
