'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const sandbox = { window: {}, localStorage: { getItem: () => null, setItem: () => {} } };
sandbox.window.localStorage = sandbox.localStorage;
let sequence = 0;
sandbox.U = { uid: p => p + '_' + ++sequence, isNum: n => typeof n === 'number' && Number.isFinite(n), clamp: (n, a, b) => Math.min(b, Math.max(a, n)), stripHtml: String, debounce: fn => fn, toast: () => {} };
vm.createContext(sandbox);
const load = name => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8'), sandbox);
for (const name of ['library-entry-edit-model', 'library-entry-edit-commands', 'edit-history', 'edit-transactions']) load(name);
const { LibraryEntryEditModel: model, LibraryEntryEditCommands: factory, EditHistory, EditTransactions } = sandbox.window;
const clone = o => JSON.parse(JSON.stringify(o));
const createEntry = () => ({ id: 'entry', name: '名称', template: 'character', categoryId: 'cat', status: '草稿', summary: '摘要', html: '<p>正文 <span data-ref="target">引用</span></p>', tags: ['原标签'], refs: ['old-ref'], unknown: { keep: [1, 2] }, updatedAt: 'entry-time', fields: [{ id: 'appearance', label: '外貌自定义名', value: '旧值', extension: 8 }, { id: 'custom', label: '自定义', value: '保留', extension: 9 }] });
const templates = { '': { fields: [] }, character: { fields: [['appearance', '外貌']] }, place: { fields: [['geography', '地理'], ['population', '人口'], ['power', '势力']] } };
let groups = 0;
function test(name, fn) { fn(); groups++; console.log('PASS', name); }
function setup() {
  let library = { entries: [createEntry(), { id: 'target', name: '关联目标', fields: [], tags: [], refs: [] }], categories: [{ id: 'cat' }], extension: true };
  const history = EditHistory.create(120), calls = [], feedback = [];
  let failedCommit = false, id = 0;
  const restore = before => { library = clone(before); };
  const tx = EditTransactions.create({ history, capture: () => clone(library), restore, commit: () => { if (failedCommit) throw Error('injected commit failure'); }, replay: () => {} });
  const commands = factory.create({ model, templates, getLibrary: () => library, uid: prefix => prefix + ++id, feedback: (...args) => feedback.push(args), mutate: (label, action) => { calls.push(['history', label]); tx.run(label, action); }, mutateSilent: (action, options) => { calls.push(['silent', options]); tx.runSilent(action, options); } });
  return { commands, tx, history, calls, feedback, get library() { return library; }, fail: () => { failedCommit = true; } };
}
test('text and fields are exact silent edits without history', () => {
  const s = setup(), e = s.library.entries[0], custom = e.fields[1], unknown = e.unknown;
  for (const [key, value] of [['name', ' 新名称 '], ['status', '进行中'], ['summary', '新摘要'], ['html', '<p><b>新正文</b> &amp; 引用</p>']]) { assert.equal(s.commands.setText('entry', key, value), true); assert.equal(e[key], value); }
  s.commands.setField('entry', 'custom', 'label', '改名'); s.commands.setField('entry', 'custom', 'value', ' 逐字保真\n');
  assert.strictEqual(e.fields[1], custom); assert.strictEqual(e.unknown, unknown); assert.equal(custom.extension, 9); assert.equal(custom.value, ' 逐字保真\n'); assert.equal(e.updatedAt, 'entry-time');
  assert.equal(s.history.canUndo(), false); assert.equal(s.calls.length, 6); for (const call of s.calls) { assert.equal(call[0], 'silent'); assert.equal(call[1].skipRefresh, true); }
});
test('fields tags refs template and movement each commit once', () => {
  const actions = [c => c.addField('entry'), c => c.removeField('entry', 'custom'), c => c.addTag('entry', '标签'), c => c.removeTag('entry', '原标签'), c => c.addRef('entry', '关联目标'), c => c.removeRef('entry', 'old-ref'), c => c.setTemplate('entry', 'place'), c => c.move('entry', 'cat-new')];
  for (const action of actions) { const s = setup(), before = clone(s.library); assert.equal(action(s.commands), true); assert.equal(s.calls.length, 1); assert.equal(s.calls[0][0], 'history'); const after = clone(s.library); s.tx.undo(); assert.deepStrictEqual(s.library, before); assert.equal(s.history.canUndo(), false); s.tx.redo(); assert.deepStrictEqual(s.library, after); }
});
test('template preserves custom identities and metadata, removes only obsolete presets', () => {
  const e = createEntry(), custom = e.fields[1], before = clone(e);
  model.setTemplate(e, 'place', templates); assert.strictEqual(e.fields[0], custom);
  assert.deepStrictEqual(clone(e.fields), [{ id: 'custom', label: '自定义', value: '保留', extension: 9 }, { id: 'geography', label: '地理', value: '' }, { id: 'population', label: '人口', value: '' }, { id: 'power', label: '势力', value: '' }]);
  for (const key of ['id', 'html', 'tags', 'refs', 'unknown', 'updatedAt']) assert.deepStrictEqual(e[key], before[key]);
  model.setTemplate(e, 'unknown-template', templates); assert.equal(e.template, ''); assert.deepStrictEqual(clone(e.fields), [before.fields[1]]);
});
test('invalid IDs keys and field IDs do not commit or consume UID', () => {
  const s = setup(), before = JSON.stringify(s.library);
  const invalid = [c => c.setText('missing', 'name', 'x'), c => c.setText('entry', 'unknown', 'x'), c => c.setText('entry', 'name', 9), c => c.setField('entry', 'missing', 'value', 'x'), c => c.setField('entry', 'custom', 'id', 'x'), c => c.addField('missing'), c => c.removeField('entry', 'missing'), c => c.addTag('missing', 't'), c => c.addRef('missing', 'target'), c => c.setTemplate('missing', 'place'), c => c.move('missing', null)];
  for (const action of invalid) assert.equal(action(s.commands), false);
  assert.equal(s.calls.length, 0); assert.equal(JSON.stringify(s.library), before); s.commands.addField('entry'); assert.equal(s.library.entries[0].fields[2].id, 'fld1');
});
test('reference matching and feedback retain first name or ID match; no self reference', () => {
  const s = setup(); assert.equal(s.commands.addRef('entry', 'missing'), false); assert.equal(s.commands.addRef('entry', 'entry'), false); assert.equal(s.calls.length, 0); assert.equal(s.feedback.length, 2);
  s.commands.addRef('entry', 'target'); s.commands.addRef('entry', '关联目标'); assert.deepStrictEqual(clone(s.library.entries[0].refs), ['old-ref', 'target']); assert.equal(s.calls.length, 2, 'legacy duplicate reference history policy');
  s.commands.addTag('entry', '原标签'); assert.deepStrictEqual(clone(s.library.entries[0].tags), ['原标签']); assert.equal(s.calls.length, 3, 'legacy duplicate tag history policy');
});
test('undo redo then editing resolves the current entry and field', () => {
  const s = setup(), stale = s.library.entries[0]; s.commands.addTag('entry', 'added'); s.tx.undo(); s.tx.redo();
  const current = s.library.entries[0]; assert.notStrictEqual(current, stale); s.commands.setText('entry', 'name', '当前条目'); s.commands.setField('entry', 'custom', 'value', '当前字段'); assert.equal(current.name, '当前条目'); assert.equal(current.fields[1].value, '当前字段'); assert.equal(stale.name, '名称'); assert.equal(stale.fields[1].value, '保留');
});
test('history and silent commit failures restore complete data and redo branch', () => {
  for (const action of [c => c.addTag('entry', 'new'), c => c.setText('entry', 'html', '<p>changed</p>')]) { const s = setup(), before = clone(s.library); s.history.record('redo', before); s.history.undo(before); s.fail(); assert.throws(() => action(s.commands), /injected commit failure/); assert.deepStrictEqual(s.library, before); assert.equal(s.history.canUndo(), false); assert.equal(s.history.canRedo(), true); }
});
test('execution failure restores partial field changes', () => {
  const s = setup(), before = clone(s.library);
  const brokenModel = Object.assign({}, model, { addTag: e => { e.tags.push('partial'); e.unknown.keep.push(9); throw Error('execution failure'); } });
  const c = factory.create({ model: brokenModel, getLibrary: () => s.library, mutate: (label, action) => s.tx.run(label, action) });
  assert.throws(() => c.addTag('entry', 'x'), /execution failure/); assert.deepStrictEqual(s.library, before); assert.equal(s.history.canUndo(), false);
});

// Fixed template/move expectations through the public compatibility APIs.
for (const name of ['workspace-persistence', 'workspace-repository', 'edit-snapshots', 'event-bus', 'editor-session', 'timeline-queries', 'workspace-navigation', 'outline-queries', 'workspace-save-coordinator', 'project-content-queries', 'timeline-edit-model', 'timeline-edit-commands']) load(name);
for (const name of ['block-edit-model', 'block-edit-commands']) load(name);
for (const name of ['track-edit-model', 'track-edit-commands']) load(name);
for (const name of ['outline-edit-model', 'outline-edit-commands']) load(name);
const storePath = process.argv.includes('--before') ? path.join(__dirname, '..', '.maintenance-backups/2026-09-17/R020/js/store.js') : path.join(__dirname, '..', 'js/store.js');
vm.runInContext(fs.readFileSync(storePath, 'utf8'), sandbox);
test('old Store template and move return contracts agree with fixed expectations', () => {
  const store = sandbox.window.Store; store.init(); store.library().entries = [createEntry()]; const e = store.libEntryById('entry'), custom = e.fields[1];
  assert.strictEqual(store.setLibEntryTemplate('entry', 'place'), undefined); assert.strictEqual(e.fields[0], custom); assert.deepStrictEqual(clone(e.fields.map(f => f.id)), ['custom', 'geography', 'population', 'power']);
  assert.strictEqual(store.moveLibEntry('entry', 'cat-new'), undefined); assert.equal(e.categoryId, 'cat-new'); store.moveLibEntry('entry', ''); assert.equal(e.categoryId, null);
  const before = JSON.stringify(store.workspace()); store.setLibEntryTemplate('missing', 'place'); store.moveLibEntry('missing', 'cat'); assert.equal(JSON.stringify(store.workspace()), before);
});
console.log('LIBRARY ENTRY EDIT CONTRACTS PASSED (' + groups + ' groups)');
