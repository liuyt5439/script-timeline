'use strict';

// Existing entry rules; no project lookup, DOM, history or persistence.
window.LibraryEntryEditModel = (function () {
  function setText(entry, key, value) { entry[key] = value; }
  function setField(entry, fieldId, key, value) {
    const field = entry.fields.find(f => f.id === fieldId);
    if (field) field[key] = value;
  }
  function addField(entry, id) { entry.fields.push({ id, label: '新字段', value: '' }); }
  function removeField(entry, id) { entry.fields = entry.fields.filter(f => f.id !== id); }
  function addTag(entry, tag) { if (!entry.tags.includes(tag)) entry.tags.push(tag); }
  function removeTag(entry, tag) { entry.tags = entry.tags.filter(t => t !== tag); }
  function addRef(entry, id) { if (!entry.refs.includes(id)) entry.refs.push(id); }
  function removeRef(entry, id) { entry.refs = entry.refs.filter(r => r !== id); }
  function setTemplate(entry, template, templates) {
    entry.template = templates[template] ? template : '';
    const preset = templates[entry.template] || templates[''];
    const known = new Set(Object.values(templates).flatMap(t => t.fields.map(f => f[0])));
    const keep = new Set(preset.fields.map(f => f[0]));
    entry.fields = (entry.fields || []).filter(f => !known.has(f.id) || keep.has(f.id));
    const have = new Set(entry.fields.map(f => f.id));
    preset.fields.forEach(([id, label]) => { if (!have.has(id)) entry.fields.push({ id, label, value: '' }); });
  }
  function move(entry, categoryId) { entry.categoryId = categoryId || null; }
  return { setText, setField, addField, removeField, addTag, removeTag, addRef, removeRef, setTemplate, move };
})();
