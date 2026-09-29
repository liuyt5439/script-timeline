'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sandbox = { window: {} }; vm.createContext(sandbox);
for (const name of ['timeline-edit-model', 'timeline-edit-commands', 'edit-history', 'edit-transactions']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8'), sandbox);
const { TimelineEditModel: model, TimelineEditCommands: factory, EditHistory, EditTransactions } = sandbox.window;
const clone = obj => JSON.parse(JSON.stringify(obj));
function setup() {
  let file = { timeline: { beats: [
    { id: 'a', pos: 0, gap: 1, unknown: 11 }, { id: 'b', pos: 1, gap: 2, groupId: 'g' },
    { id: 'c', pos: 3, gap: 1, groupId: 'g' }, { id: 'd', pos: 4, gap: null },
  ], beatGroups: [{ id: 'g', locked: false, unknown: 7 }] }, blocks: [{ id: 'block', beatId: 'b', offset: .3, duration: .4, start: 1.1, end: 1.5, html: '<p>正文</p>', refs: ['ref'], yOff: 19 }], links: [{ path: [[1, 2]], fromSide: 'right', labelOffset: 3 }], tracks: [{ laneH: 81, laneW: 181 }] };
  const history = EditHistory.create(120), calls = { mutate: 0, sync: 0, commit: 0 }, initial = clone(file);
  let fail = false;
  function restore(snapshot) { for (const key of Object.keys(file)) delete file[key]; Object.assign(file, clone(snapshot)); }
  const transactions = EditTransactions.create({ history, capture: () => clone(file), restore, commit: () => { calls.commit++; if (fail) throw Error('commit failure'); }, replay: () => {} });
  const commands = factory.create({ model, getFile: () => file, getMode: () => 'ripple', mutate: (label, action) => { calls.mutate++; assert.deepStrictEqual(file, initial, 'candidate changed live file before transaction'); transactions.run(label, action); }, resyncBlocks: () => { calls.sync++; const b = file.blocks[0], beat = file.timeline.beats.find(x => x.id === b.beatId); b.start = beat.pos + b.offset - b.duration / 2; b.end = beat.pos + b.offset + b.duration / 2; } });
  return { commands, calls, history, transactions, get file() { return file; }, setFile: next => { file = next; }, fail: () => { fail = true; } };
}
let count = 0;
function test(name, fn) { fn(); count++; console.log('PASS', name); }
test('prepare is isolated; once-only commit resync and object identities', () => {
  const s = setup(), f = s.file, beats = f.timeline.beats.slice(), groups = f.timeline.beatGroups.slice(), before = clone(f);
  assert.equal(s.commands.moveBeat('b', 1.5), true);
  assert.deepStrictEqual(s.calls, { mutate: 1, sync: 1, commit: 1 });
  assert.deepStrictEqual(f.timeline.beats.map(b => b.pos), [0, 1.5, 3.5, 4.5]);
  beats.forEach((b, i) => assert.strictEqual(f.timeline.beats[i], b)); assert.strictEqual(f.timeline.beatGroups[0], groups[0]);
  assert.equal(f.blocks[0].start, 1.6); assert.equal(f.blocks[0].end, 2);
  assert.deepStrictEqual(f.links, before.links); assert.deepStrictEqual(f.tracks, before.tracks); assert.equal(f.blocks[0].html, before.blocks[0].html); assert.deepStrictEqual(f.blocks[0].refs, before.blocks[0].refs); assert.equal(f.blocks[0].yOff, 19);
  const committed = clone(f); s.transactions.undo(); assert.deepStrictEqual(s.file, before); assert.equal(s.history.canUndo(), false); s.transactions.redo(); assert.deepStrictEqual(s.file, committed); assert.equal(s.history.canRedo(), false);
});
test('all nine commands share one transaction and sync', () => {
  const actions = [c => c.moveBeat('b', 2, 'linked'), c => c.rippleBeatBy('b', .5), c => c.setBeatGap('a', 2), c => c.evenAllBeats(), c => c.evenBeatRange('a', 'c'), c => c.setBeatRangeGap('a', 'c', .5), c => c.scaleBeatRange('a', 'c', [1, 3]), c => c.moveBeatGroup('g', .5), c => c.scaleBeatGroup('g', 1.5)];
  for (const action of actions) { const s = setup(); assert.equal(action(s.commands), true); assert.deepStrictEqual(s.calls, { mutate: 1, sync: 1, commit: 1 }); s.transactions.undo(); assert.equal(s.history.canUndo(), false); }
});
test('invalid input and impossible operations preserve complete file and redo', () => {
  const actions = [c => c.moveBeat('b', NaN), c => c.moveBeat('b', Infinity), c => c.moveBeat('b', '2'), c => c.moveBeat('b', 2, 'unknown'), c => c.moveBeat('a', 2), c => c.moveBeat('b', 2, 'independent'), c => c.moveBeat('missing', 2), c => c.rippleBeatBy('b', NaN), c => c.rippleBeatBy('a', 1), c => c.setBeatGap('a', NaN), c => c.setBeatGap('d', 1), c => c.evenBeatRange('c', 'a'), c => c.setBeatRangeGap('a', 'c', NaN), c => c.setBeatRangeGap('c', 'a', 1), c => c.scaleBeatRange('a', 'c', [1, NaN]), c => c.scaleBeatRange('a', 'c', [1]), c => c.scaleBeatRange('a', 'c', [0, 0]), c => c.scaleBeatRange('a', 'c', [1e308, 1e308]), c => c.moveBeatGroup('missing', 1), c => c.moveBeatGroup('g', Infinity), c => c.scaleBeatGroup('g', NaN), c => c.scaleBeatGroup('g', 1e308)];
  for (const action of actions) { const s = setup(); s.history.record('redo branch', clone(s.file)); s.history.undo(clone(s.file)); const before = JSON.stringify(s.file); assert.equal(action(s.commands), false); assert.equal(JSON.stringify(s.file), before); assert.deepStrictEqual(s.calls, { mutate: 0, sync: 0, commit: 0 }); assert.equal(s.history.canRedo(), true); }
});
test('zero effective change does not create history or resync', () => {
  const actions = [c => c.moveBeat('b', 1), c => c.rippleBeatBy('b', 0), c => c.setBeatGap('a', 1), c => c.evenBeatRange('b', 'c'), c => c.setBeatRangeGap('a', 'b', 1), c => c.scaleBeatRange('a', 'c', [1, 2]), c => c.moveBeatGroup('g', 0), c => c.scaleBeatGroup('g', 1)];
  for (const action of actions) { const s = setup(); assert.equal(action(s.commands), false); assert.equal(s.history.canUndo(), false); assert.deepStrictEqual(s.calls, { mutate: 0, sync: 0, commit: 0 }); }
  const s = setup(); s.file.timeline.beats[0].gap = .06; s.file.timeline.beats[1].pos = .06; s.file.timeline.beats[2].pos = 2.06; s.file.timeline.beats[3].pos = 3.06;
  assert.equal(s.commands.moveBeatGroup('g', -100), false); assert.equal(s.calls.mutate, 0);
});
test('locked group transformations and member drag do not commit', () => {
  for (const action of [c => c.moveBeatGroup('g', 1), c => c.scaleBeatGroup('g', 2), c => c.moveBeat('b', 2)]) { const s = setup(); s.file.timeline.beatGroups[0].locked = true; const before = JSON.stringify(s.file); assert.equal(action(s.commands), false); assert.equal(JSON.stringify(s.file), before); assert.equal(s.calls.mutate, 0); }
});
test('failed commit uses existing transaction rollback and redo checkpoint', () => {
  const s = setup(), before = clone(s.file); s.history.record('redo branch', before); s.history.undo(before); s.fail();
  assert.throws(() => s.commands.moveBeat('b', 2), /commit failure/); assert.deepStrictEqual(s.file, before); assert.equal(s.history.canUndo(), false); assert.equal(s.history.canRedo(), true);
});
test('commands follow active file and do not cache old beats', () => {
  const s = setup(), old = s.file, next = clone(old); s.setFile(next);
  assert.equal(s.commands.moveBeat('b', 2), true); assert.equal(next.timeline.beats[1].pos, 2); assert.equal(old.timeline.beats[1].pos, 1);
  s.setFile(null); assert.equal(s.commands.evenAllBeats(), false); s.setFile({ timeline: { beats: [], beatGroups: [] } }); assert.equal(s.commands.evenAllBeats(), false);
});
console.log('TIMELINE EDIT COMMAND CONTRACTS PASSED (' + count + ' groups)');
