'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const box = { window: {}, localStorage: { getItem: () => null, setItem: () => {} }, U: { isNum: Number.isFinite, clamp: (x, a, b) => Math.max(a, Math.min(b, x)), debounce: f => f, stripHtml: String, uid: p => p + 'id', toast: () => {} } };
box.window.localStorage = box.localStorage; vm.createContext(box);
for (const match of fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8').matchAll(/src="js\/([^"/]+)\.js"/g)) {
  if (match[1] === 'util') continue;
  const filename = process.argv.includes('--before') && match[1] === 'store' ? '.maintenance-backups/2026-09-18/R023/js/store.js' : 'js/' + match[1] + '.js';
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', filename), 'utf8'), box); if (match[1] === 'store') break;
}
const clone = x => JSON.parse(JSON.stringify(x)), fixture = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/outline-edit.json'))), store = box.window.Store;
let groups = 0; const test = (name, action) => { action(); groups++; console.log('PASS', name); };
function reset() { store.init(); store.activeProject().outline = fixture(); return store.outline(); }
const node = id => store.outlineNodeById(id);
test('same parent before/after reorders only participating sibling sorts', () => {
  reset(); const x = node('x'), before = clone(x); assert.strictEqual(store.moveOutlineNode('y', 'x', 'before'), undefined);
  assert.equal(node('y').sort, 0); assert.equal(x.sort, 1); assert.equal(x.parent, 'a'); assert.strictEqual(node('x'), x);
  for (const key of ['id', 'title', 'note', 'refs', 'unknown']) assert.deepStrictEqual(clone(x[key]), before[key]);
  store.moveOutlineNode('y', 'x', 'after'); assert.equal(node('x').sort, 0); assert.equal(node('y').sort, 1);
});
test('cross parent inside and before preserve legacy nextSort and untouched old siblings', () => {
  reset(); store.moveOutlineNode('x', 'b', 'inside'); assert.equal(node('x').parent, 'b'); assert.equal(node('x').sort, 1); assert.equal(node('y').sort, 1); assert.equal(node('k').parent, 'x');
  store.moveOutlineNode('x', 'z', 'before'); assert.equal(node('x').sort, 0); assert.equal(node('z').sort, 1);
  store.moveOutlineNode('x', 'y', 'after'); assert.equal(node('x').parent, 'a'); assert.equal(node('x').sort, 1); assert.equal(node('y').sort, 0);
});
test('legacy invalid type and missing sibling moves still record history', () => {
  for (const args of [['x', 'y', 'inside'], ['a', 'x', 'after']]) { const o = reset(), before = JSON.stringify(o); store.moveOutlineNode(...args); assert.equal(JSON.stringify(o), before); assert.equal(store.canUndo(), true); store.undo(); assert.equal(store.canUndo(), false); }
  reset(); store.moveOutlineNode('missing', 'a', 'inside'); store.moveOutlineNode('a', 'a', 'before'); assert.equal(store.canUndo(), false);
});
test('cycle prevention preserves hierarchy and existing history policy', () => { reset(); node('b').parent = 'x'; const before = JSON.stringify(store.outline()); store.moveOutlineNode('x', 'b', 'inside'); assert.equal(JSON.stringify(store.outline()), before); assert.equal(store.canUndo(), true); });
test('same sort uses stable ID ordering', () => { reset(); node('x').sort = 1; node('y').sort = 1; store.moveOutlineNode('z', 'y', 'before'); assert.deepStrictEqual(clone(store.outlineChildren('a').map(n => [n.id, n.sort])), [['x', 0], ['z', 1], ['y', 2]]); });
test('color clears descendants explicitly while preserving all other nodes and fields', () => { const o = reset(), protectedBefore = clone(o); assert.strictEqual(store.setOutlineColor('a', '#abcdef'), undefined); assert.equal(node('a').color, '#abcdef'); assert.equal(node('x').color, ''); assert.equal(node('k').color, ''); assert.equal(node('z').color, '#aabbcc'); for (const n of o.nodes) { const original = protectedBefore.nodes.find(x => x.id === n.id); const next = clone(n); delete next.color; delete original.color; assert.deepStrictEqual(next, original); } store.setOutlineColor('a', ''); assert.equal(node('a').color, ''); });
test('cyclic color failure restores the original workspace and redo', () => {
  reset(); node('a').parent = 'k'; store.mutateLib('history', () => {}); store.undo(); const before = store.exportWorkspaceJSON();
  assert.throws(() => store.setOutlineColor('a', '#abcdef'), e => e.name === 'RangeError'); assert.equal(store.exportWorkspaceJSON(), before); assert.equal(store.canRedo(), true); assert.equal(store.canUndo(), false);
});
if (!process.argv.includes('--before')) {
  const model = box.window.OutlineEditModel, factory = box.window.OutlineEditCommands;
  function setup(customModel = model) {
    let outline = fixture(), fail = false; const calls = [], history = box.window.EditHistory.create(120);
    const tx = box.window.EditTransactions.create({ history, capture: () => clone(outline), restore: v => { outline = clone(v); }, commit: () => { if (fail) throw Error('commit failure'); }, replay: () => {} });
    const commands = factory.create({ model: customModel, types: store.OUTLINE_TYPES, getOutline: () => outline, mutate: (label, action) => { calls.push(['history', label]); tx.run(label, action); }, mutateSilent: (action, options) => { calls.push(['silent', options]); tx.runSilent(action, options); } });
    return { commands, calls, history, tx, get outline() { return outline; }, fail: () => { fail = true; }, replace: v => { outline = v; } };
  }
  test('title/summary/HTML are exact silent edits, clear/move/color each one history', () => {
    const s = setup(), x = s.outline.nodes.find(n => n.id === 'x');
    for (const [key, value] of [['title', ' 名称 '], ['summary', '  \n梗概 '], ['note', '<p data-ref="r">新<b>注释</b></p>']]) { assert.equal(s.commands.setText('x', key, value), true); assert.equal(x[key], value); }
    assert.equal(s.history.canUndo(), false); assert.equal(s.calls.length, 3); s.calls.forEach(c => { assert.equal(c[0], 'silent'); assert.equal(c[1].skipRefresh, true); });
    for (const action of [c => c.clearNote('x'), c => c.move('x', 'b', 'inside'), c => c.setColor('a', '#fff')]) { const t = setup(), before = clone(t.outline); action(t.commands); assert.equal(t.calls.length, 1); const after = clone(t.outline); t.tx.undo(); assert.deepStrictEqual(t.outline, before); t.tx.redo(); assert.deepStrictEqual(t.outline, after); }
  });
  test('UI inside fallback remains separate from legacy raw move', () => { const s = setup(); s.commands.moveFromUI('x', 'y', 'inside'); assert.equal(s.outline.nodes.find(n => n.id === 'x').sort, 1); assert.equal(s.outline.nodes.find(n => n.id === 'y').sort, 0); assert.equal(s.calls.length, 1); });
  test('missing IDs and invalid text keys produce zero transaction', () => { const s = setup(), before = clone(s.outline); for (const action of [c => c.setText('missing', 'title', 'x'), c => c.setText('x', 'id', 'bad'), c => c.setText('x', 'title', null), c => c.move('x', 'missing', 'inside'), c => c.setColor('missing', 'x')]) assert.equal(action(s.commands), false); assert.equal(s.calls.length, 0); assert.deepStrictEqual(s.outline, before); });
  test('after undo redo and active project replacement commands resolve current ID', () => { const s = setup(), old = s.outline.nodes[3]; s.commands.move('x', 'b', 'inside'); s.tx.undo(); s.tx.redo(); s.commands.setText('x', 'title', '新'); assert.equal(s.outline.nodes[3].title, '新'); assert.equal(old.title, '章节一'); const next = fixture(); s.replace(next); s.commands.setText('x', 'summary', '当前项目'); assert.equal(next.nodes[3].summary, '当前项目'); });
  test('history and silent commit failures restore data and original redo', () => { for (const action of [c => c.setText('x', 'note', '<p>partial</p>'), c => c.move('x', 'b', 'inside'), c => c.setColor('a', '#eee')]) { const s = setup(), before = clone(s.outline); s.history.record('redo', before); s.history.undo(before); s.fail(); assert.throws(() => action(s.commands), /commit failure/); assert.deepStrictEqual(s.outline, before); assert.equal(s.history.canRedo(), true); assert.equal(s.history.canUndo(), false); } });
  test('partial model execution failure restores all unknown and HTML fields', () => { const broken = Object.assign({}, model, { setText: (n, k, v) => { n[k] = v; n.unknown = 'partial'; throw Error('execution failure'); } }), s = setup(broken), before = clone(s.outline); assert.throws(() => s.commands.setText('x', 'note', '<p>partial</p>'), /execution failure/); assert.deepStrictEqual(s.outline, before); assert.equal(s.history.canUndo(), false); });
}
console.log('OUTLINE EDIT CONTRACTS PASSED (' + groups + ' groups)');
