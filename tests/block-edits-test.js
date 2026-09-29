'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const box = { window: {}, localStorage: { getItem: () => null, setItem: () => {} }, U: { isNum: Number.isFinite, clamp: (x, a, b) => Math.max(a, Math.min(b, x)), debounce: f => f, stripHtml: String, uid: p => p + 'id', toast: () => {} } };
box.window.localStorage = box.localStorage; vm.createContext(box);
const root = path.join(__dirname, '..');
for (const match of fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/src="js\/([^"/]+)\.js"/g)) {
  if (match[1] === 'util') continue;
  const filename = process.argv.includes('--before') && match[1] === 'store' ? '.maintenance-backups/2026-09-18/R022/js/store.js' : 'js/' + match[1] + '.js';
  vm.runInContext(fs.readFileSync(path.join(root, filename), 'utf8'), box);
  if (match[1] === 'store') break;
}
const clone = x => JSON.parse(JSON.stringify(x)), store = box.window.Store;
const model = box.window.BlockEditModel, factory = box.window.BlockEditCommands;
const fixture = () => ({ timeline: { beats: [{ id: 'a', pos: 0, gap: 1 }, { id: 'b', pos: 1, gap: 1 }, { id: 'c', pos: 2, gap: null }] }, blocks: [
  { id: 'x', trackId: 't', start: .8, end: 1.2, duration: .4, beatId: 'b', offset: 0, yOff: 17, html: '<p data-ref="r">正文</p>', refs: ['r'], unknown: { keep: true } },
  { id: 'y', trackId: 't', start: 1.1, end: 1.5, duration: .4, beatId: 'b', offset: .3, lane: 2, yOff: 31, unknown: 9 },
], tracks: [{ id: 't', unknown: 1 }, { id: 'u' }] });
let groups = 0; const test = (name, f) => { f(); console.log('PASS', name); groups++; };
function api(f) {
  store.state.project = f;
  return {
    span: (b, s, e) => store.setBlockSpan(b, s, e),
    ripple: (b, s, e) => store.setBlockSpanRipple(b, s, e),
    anchor: (b, id, offset) => store.setBlockAnchor(b, id, offset),
    resync: () => store.resyncBlocks(),
    find: b => store.blockAnchor(b),
  };
}
test('legacy spans, nearest preceding centre, minimum duration and return value', () => {
  const f = fixture(), a = api(f), b = f.blocks[0];
  assert.strictEqual(a.span(b, .1, 1.5), undefined); assert.deepStrictEqual(clone([b.start, b.end, b.beatId, b.offset, b.duration]), [.1, 1.5, 'a', .7999999999999999, 1.4]);
  a.span(b, 2, 1); assert.equal(b.start, 2); assert.equal(b.end, 2.05); assert.equal(b.duration, .05); assert.equal(b.beatId, 'c');
  assert.equal(b.yOff, 17); assert.deepStrictEqual(clone(b.unknown), { keep: true });
});
test('legacy ripple preserves ordinary subsequent beat positions', () => {
  const f = fixture(), a = api(f), b = f.blocks[0];
  assert.strictEqual(a.ripple(b, .1, 1.5), undefined); assert.deepStrictEqual(clone(f.timeline.beats.map(b => b.pos)), [0, 1, 2]); assert.equal(b.end, 1.5);
});
test('anchor fallback, explicit centre and resync preserve current objects', () => {
  const f = fixture(), a = api(f), b = f.blocks[0];
  b.beatId = 'missing'; assert.strictEqual(a.find(b), f.timeline.beats[1]); assert.equal(b.offset, -.19999999999999996);
  assert.strictEqual(a.anchor(b, 'missing', .25), undefined); assert.equal(b.beatId, 'a'); assert.equal(b.start, .04999999999999999); assert.equal(b.end, .45);
  f.timeline.beats[0].pos = 3; a.resync(); assert.equal(b.start, 3.05); assert.equal(b.end, 3.45); assert.strictEqual(f.blocks[0], b);
});
test('no beats preserves legacy fallback', () => { const f = fixture(); f.timeline.beats = []; const a = api(f), b = f.blocks[0]; a.span(b, .5, 1); assert.equal(b.beatId, 'b'); assert.equal(b.offset, 0); const before = clone(b); a.anchor(b, 'bad', 1); a.resync(); assert.deepStrictEqual(clone(b), before); });
if (!process.argv.includes('--before')) {
  function setup(customModel = model) {
    let file = fixture(), fail = false, calls = 0;
    const history = box.window.EditHistory.create(120), capture = () => clone(file), restore = v => { file = clone(v); };
    const tx = box.window.EditTransactions.create({ history, capture, restore, commit: () => { if (fail) throw Error('commit failure'); }, replay: () => {} });
    const commands = factory.create({ model: customModel, beatModel: box.window.TimelineEditModel, types: [{ id: 'event', color: '#4f8cff' }, { id: 'scene', color: '#22c55e' }], getFile: () => file, getPlayhead: () => .5, mutate: (label, action) => { calls++; tx.run(label, action); } });
    return { commands, tx, history, get file() { return file; }, get calls() { return calls; }, fail: () => { fail = true; }, replace: v => { file = v; } };
  }
  test('single composite move combines time and only explicit layout fields', () => {
    const s = setup(), before = clone(s.file), identities = s.file.blocks.slice();
    s.commands.move('x', { time: { beatId: 'b', pos: 1.5, mode: 'ripple' }, lane: 3, offsets: [{ id: 'x', yOff: 20 }, { id: 'y', yOff: 37 }] });
    assert.equal(s.calls, 1); assert.deepStrictEqual(clone(s.file.timeline.beats.map(b => b.pos)), [0, 1.5, 2.5]); assert.equal(s.file.blocks[0].start, 1.3); assert.equal(s.file.blocks[1].start, 1.6); assert.equal(s.file.blocks[0].lane, 3); assert.equal(s.file.blocks[1].lane, 2);
    identities.forEach((b, i) => assert.strictEqual(s.file.blocks[i], b)); const after = clone(s.file); s.tx.undo(); assert.deepStrictEqual(s.file, before); s.tx.redo(); assert.deepStrictEqual(s.file, after);
    s.commands.setSpan('x', .2, .6); assert.equal(s.file.blocks[0].start, .2); assert.equal(identities[0].start, 1.3, 'after undo/redo use current ID');
  });
  test('linked and independent move preserve mode semantics', () => {
    const s = setup(); s.commands.move('x', { time: { beatId: 'b', pos: 1.5, mode: 'linked' } }); assert.deepStrictEqual(clone(s.file.timeline.beats.map(b => b.pos)), [0, 1.5, 2]);
    const t = setup(); t.commands.move('x', { time: { start: .2, end: .6 } }); assert.deepStrictEqual(clone(t.file.timeline.beats.map(b => b.pos)), [0, 1, 2]); assert.equal(t.file.blocks[1].start, 1.1);
  });
  test('span, anchor and align retain one legacy history transaction', () => { for (const action of [c => c.setSpan('x', .1, 1.5, { ripple: true }), c => c.setAnchor('x', 'a', .5), c => c.alignToPlayhead('x')]) { const s = setup(), before = clone(s.file); assert.equal(action(s.commands), true); assert.equal(s.calls, 1); s.tx.undo(); assert.deepStrictEqual(s.file, before); } });
  test('invalid, overflow, missing and zero composite moves preserve redo', () => {
    const s = setup(), before = clone(s.file); s.history.record('redo', before); s.history.undo(before);
    for (const action of [c => c.setSpan('bad', 1, 2), c => c.setSpan('x', NaN, 2), c => c.setSpan('x', -Number.MAX_VALUE, Number.MAX_VALUE), c => c.move('x', { time: { beatId: 'missing', pos: 1 } }), c => c.move('x', { offsets: [{ id: 'bad', yOff: 2 }] }), c => c.move('x', {})]) assert.equal(action(s.commands), false);
    assert.equal(s.calls, 0); assert.deepStrictEqual(s.file, before); assert.equal(s.history.canRedo(), true);
  });
  test('calculation and commit exceptions leave complete data and redo intact', () => {
    for (const calculationFailure of [true, false]) {
      const broken = Object.assign({}, model, { setBlockSpan: () => { throw Error('calculation failure'); } }), s = setup(calculationFailure ? broken : model), before = clone(s.file);
      s.history.record('redo', before); s.history.undo(before); if (!calculationFailure) s.fail();
      assert.throws(() => s.commands.setSpan('x', .2, .6), /failure/); assert.deepStrictEqual(s.file, before); assert.equal(s.history.canRedo(), true); assert.equal(s.history.canUndo(), false);
    }
  });
  test('current active file is resolved at command time', () => { const s = setup(), old = s.file, next = fixture(); s.replace(next); s.commands.alignToPlayhead('x'); assert.equal(next.blocks[0].start, .5); assert.equal(old.blocks[0].start, .8); });
  const editorInput = overrides => Object.assign({ title: '  新标题  ', type: 'scene', trackId: 'u', color: '#22C55E', note: '  备注  ', html: '<p data-x="1">新正文</p>', tags: ['甲', '乙'], refs: ['r2', 'r'], start: 1, end: 1.1, beatId: 'b', bh: 40 }, overrides);
  test('editor command applies content track size and same-anchor 0.05 span branch once', () => {
    const s = setup(), block = s.file.blocks[0], unknown = clone(block.unknown), other = clone(s.file.blocks[1]);
    assert.equal(s.commands.applyEditor('x', editorInput()), true); assert.equal(s.calls, 1);
    assert.equal(block.title, '新标题'); assert.equal(block.type, 'scene'); assert.equal(block.trackId, 'u'); assert.equal(block.lane, null); assert.equal(block.color, ''); assert.equal(block.note, '备注'); assert.equal(block.html, '<p data-x="1">新正文</p>'); assert.deepStrictEqual(clone(block.tags), ['甲', '乙']); assert.deepStrictEqual(clone(block.refs), ['r2', 'r']); assert.equal(block.bh, 40);
    assert.equal(block.beatId, 'b'); assert.ok(Math.abs(block.duration - .1) < 1e-9); assert.equal(block.start, 1); assert.ok(Math.abs(block.end - 1.1) < 1e-9); assert.deepStrictEqual(clone(block.unknown), unknown); assert.deepStrictEqual(clone(s.file.blocks[1]), other);
    const beforeSecond = s.calls; assert.equal(s.commands.applyEditor('x', editorInput()), true); assert.equal(s.calls, beforeSecond + 1, 'legacy unchanged Apply still records');
  });
  test('editor changed anchor keeps 0.15 duration branch and can remove bh', () => {
    const s = setup(); assert.equal(s.commands.applyEditor('x', editorInput({ trackId: 't', beatId: 'c', start: .2, end: .25, bh: null })), true); const b = s.file.blocks[0];
    assert.equal(b.beatId, 'c'); assert.equal(b.offset, 0); assert.equal(b.duration, .15); assert.ok(Math.abs(b.start - 1.925) < 1e-9); assert.ok(Math.abs(b.end - 2.075) < 1e-9); assert.equal(Object.hasOwn(b, 'bh'), false); assert.equal(b.trackId, 't'); assert.equal(b.yOff, 17);
  });
  test('editor invalid IDs and values preserve data redo and zero transaction', () => {
    for (const input of [editorInput({ start: -1 }), editorInput({ end: 1 }), editorInput({ type: 'bad' }), editorInput({ trackId: 'bad' }), editorInput({ beatId: 'bad' }), editorInput({ tags: null }), editorInput({ bh: NaN })]) {
      const s = setup(), before = clone(s.file); s.history.record('redo', before); s.history.undo(before); assert.equal(s.commands.applyEditor('x', input), false); assert.deepStrictEqual(s.file, before); assert.equal(s.calls, 0); assert.equal(s.history.canRedo(), true);
    }
  });
  test('editor calculation and commit failures restore complete file and redo', () => {
    for (const calculationFailure of [true, false]) {
      const broken = Object.assign({}, model, { applyEditor: () => { throw Error('calculation failure'); } }), s = setup(calculationFailure ? broken : model), before = clone(s.file); s.history.record('redo', before); s.history.undo(before); if (!calculationFailure) s.fail();
      assert.throws(() => s.commands.applyEditor('x', editorInput()), /failure/); assert.deepStrictEqual(s.file, before); assert.equal(s.history.canRedo(), true); assert.equal(s.history.canUndo(), false);
    }
  });
}
console.log('BLOCK EDIT CONTRACTS PASSED (' + groups + ' groups)');
