'use strict';

// Resolve current objects by ID on every call; preserve existing edit policies.
window.LibraryEntryEditCommands = (function () {
  function create(options) {
    const model = options.model;
    const entryById = id => { const lib = options.getLibrary(); return lib && lib.entries.find(e => e.id === id); };
    function run(id, label, action, silent) {
      if (!entryById(id)) return false;
      const write = () => {
        const entry = entryById(id);
        if (!entry) throw new Error('资料条目在提交前已失效');
        action(entry);
      };
      if (silent) options.mutateSilent(write, { skipRefresh: true });
      else options.mutate(label, write);
      return true;
    }
    function setText(id, key, value) {
      if (!['name', 'status', 'summary', 'html'].includes(key) || typeof value !== 'string') return false;
      return run(id, '', entry => model.setText(entry, key, value), true);
    }
    function setField(id, fieldId, key, value) {
      const entry = entryById(id);
      if (!entry || !entry.fields.some(f => f.id === fieldId) || !['label', 'value'].includes(key) || typeof value !== 'string') return false;
      return run(id, '', entry => model.setField(entry, fieldId, key, value), true);
    }
    const addField = id => run(id, '添加字段', entry => model.addField(entry, options.uid('fld')));
    function removeField(id, fieldId) {
      const entry = entryById(id);
      if (!entry || !entry.fields.some(f => f.id === fieldId)) return false;
      return run(id, '删除字段', entry => model.removeField(entry, fieldId));
    }
    const addTag = (id, tag) => typeof tag === 'string' && run(id, '添加标签', entry => model.addTag(entry, tag));
    const removeTag = (id, tag) => typeof tag === 'string' && run(id, '移除标签', entry => model.removeTag(entry, tag));
    function addRef(id, nameOrId) {
      const lib = options.getLibrary(), entry = entryById(id);
      if (!entry || !lib || typeof nameOrId !== 'string') return false;
      const target = lib.entries.find(e => e.name === nameOrId || e.id === nameOrId);
      if (!target) { options.feedback('资料库中找不到「' + nameOrId + '」', 'err'); return false; }
      if (target.id === id) { options.feedback('不能引用自己', 'err'); return false; }
      return run(id, '添加关联', entry => model.addRef(entry, target.id));
    }
    const removeRef = (id, targetId) => typeof targetId === 'string' && run(id, '移除关联', entry => model.removeRef(entry, targetId));
    const setTemplate = (id, template) => run(id, '切换条目模板', entry => model.setTemplate(entry, template, options.templates));
    const move = (id, categoryId) => run(id, '移动条目', entry => model.move(entry, categoryId));
    return { setText, setField, addField, removeField, addTag, removeTag, addRef, removeRef, setTemplate, move };
  }
  return { create };
})();
