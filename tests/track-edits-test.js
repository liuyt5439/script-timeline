'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const box = { window: {} }; vm.createContext(box);
for (const name of ['track-edit-model', 'track-edit-commands', 'edit-history', 'edit-transactions']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/' + name + '.js'), 'utf8'), box);
const { TrackEditModel: model, TrackEditCommands: factory, EditHistory, EditTransactions } = box.window;
const clone = value => JSON.parse(JSON.stringify(value));
const fixture = id => ({ id: id || 'file-a', tracks: [{ id: 'a', name: '甲', color: '#111111', timeScale: 1, laneH: 81, laneW: 181, unknown: 7 }, { id: 'b', name: '乙', color: '#222222', timeScale: 2, laneH: 82, laneW: 182 }], blocks: [{ id: 'x', trackId: 'a', start: 1, end: 2, html: '<p>正文</p>', lane: 3, yOff: 9 }], links: [{ id: 'l', from: 'x', path: [[1, 2]], labelPos: { x: 3, y: 4 } }] });
let groups = 0; const test = (name, action) => { action(); groups++; console.log('PASS', name); };
function setup() {
  let file = fixture(), fail = false, lowChanges = 0, commits = 0, calls = 0;
  const history = EditHistory.create(120), capture = () => clone(file), restore = value => { file = clone(value); };
  const tx = EditTransactions.create({ history, capture, restore, commit: () => { commits++; if (fail) throw Error('commit failure'); }, replay: () => {} });
  const commands = factory.create({ model, getFile: () => file, mutate: (label, action) => { calls++; tx.run(label, action); }, setTimeScale: (id, value) => { file.tracks.find(t => t.id === id).timeScale = value; lowChanges++; } });
  return { commands, tx, history, get file() { return file; }, replace: value => { file = value; }, fail: () => { fail = true; }, stats: () => ({ calls, commits, lowChanges }) };
}
test('pure model keeps input rules order and size limits', () => {
  const f = fixture(), refs = f.tracks.slice(); assert.equal(model.rename(f.tracks[0], '  新名  '), true); assert.equal(f.tracks[0].name, '新名'); assert.equal(model.rename(f.tracks[0], ' '), false);
  assert.equal(model.setColor(f.tracks[0], '#abcdef'), true); assert.equal(model.move(f.tracks, 'a', 1), true); assert.strictEqual(f.tracks[1], refs[0]); assert.equal(model.move(f.tracks, 'a', 1), false);
  assert.equal(model.setTimeScale(refs[0], 50), true); assert.equal(refs[0].timeScale, 10); assert.equal(model.setSize(refs[0], 'laneH', 20), true); assert.equal(refs[0].laneH, 68); assert.equal(model.setSize(refs[0], 'laneW', 999), true); assert.equal(refs[0].laneW, 340);
});
test('rename color move and size use one transaction and preserve work identities', () => {
  const actions = [
    [c => c.rename('a', '  新名  ', 'file-a'), f => assert.equal(f.tracks[0].name, '新名')],
    [c => c.setColor('a', '#abcdef', 'file-a'), f => assert.equal(f.tracks[0].color, '#abcdef')],
    [c => c.move('a', 1, 'file-a'), f => assert.equal(f.tracks.map(t => t.id).join(','), 'b,a')],
    [c => c.setSize('a', 'laneH', 120, 'file-a'), f => assert.equal(f.tracks[0].laneH, 120)],
  ];
  for (const [action, verify] of actions) { const s = setup(), before = clone(s.file), block = s.file.blocks[0], link = s.file.links[0]; assert.equal(action(s.commands), true); verify(s.file); assert.deepStrictEqual(s.stats(), { calls: 1, commits: 1, lowChanges: 0 }); assert.strictEqual(s.file.blocks[0], block); assert.strictEqual(s.file.links[0], link); assert.deepStrictEqual(s.file.blocks, before.blocks); assert.deepStrictEqual(s.file.links, before.links); s.tx.undo(); assert.deepStrictEqual(s.file, before); }
});
test('time scale keeps one history transaction and two observable change stages', () => {
  const s = setup(), before = clone(s.file); assert.equal(s.commands.setTimeScale('a', .05, 'file-a'), true); assert.equal(s.file.tracks[0].timeScale, .1); assert.deepStrictEqual(s.stats(), { calls: 1, commits: 1, lowChanges: 1 }); assert.equal(s.history.canUndo(), true); s.tx.undo(); assert.deepStrictEqual(s.file, before);
  const same = setup(); assert.equal(same.commands.setTimeScale('a', 1, 'file-a'), true); assert.deepStrictEqual(same.stats(), { calls: 1, commits: 1, lowChanges: 1 }, 'legacy same scale still commits');
});
test('invalid boundary and no-op edits preserve data and redo', () => {
  const actions = [c => c.rename('a', ' ', 'file-a'), c => c.rename('a', '甲', 'file-a'), c => c.setColor('a', '#111111', 'file-a'), c => c.move('a', -1, 'file-a'), c => c.move('bad', 1, 'file-a'), c => c.setTimeScale('a', 0, 'file-a'), c => c.setTimeScale('a', NaN, 'file-a'), c => c.setSize('a', 'bad', 90, 'file-a'), c => c.setSize('a', 'laneH', 81, 'file-a')];
  for (const action of actions) { const s = setup(), before = clone(s.file); s.history.record('redo', before); s.history.undo(before); assert.equal(action(s.commands), false); assert.deepStrictEqual(s.file, before); assert.equal(s.stats().calls, 0); assert.equal(s.history.canRedo(), true); }
});
test('owner file prevents delayed callbacks from writing a same-id track in another file', () => {
  const s = setup(), old = s.file, next = fixture('file-b'); s.replace(next); assert.equal(s.commands.setColor('a', '#ffffff', 'file-a'), false); assert.equal(next.tracks[0].color, '#111111'); assert.equal(old.tracks[0].color, '#111111'); assert.equal(s.stats().calls, 0);
});
test('commands resolve current objects after undo redo and file replacement', () => {
  const s = setup(), stale = s.file.tracks[0]; s.commands.rename('a', '新名', 'file-a'); s.tx.undo(); s.tx.redo(); assert.equal(s.commands.setColor('a', '#aaaaaa', 'file-a'), true); assert.equal(stale.color, '#111111', 'stale object not reused'); assert.equal(s.file.tracks[0].color, '#aaaaaa');
  const next = fixture('file-b'); s.replace(next); assert.equal(s.commands.rename('a', '其他', 'file-b'), true); assert.equal(next.tracks[0].name, '其他');
});
test('commit failure restores complete file and redo branch', () => {
  const s = setup(), before = clone(s.file); s.history.record('redo', before); s.history.undo(before); s.fail(); assert.throws(() => s.commands.setSize('a', 'laneH', 120, 'file-a'), /commit failure/); assert.deepStrictEqual(s.file, before); assert.equal(s.history.canRedo(), true); assert.equal(s.history.canUndo(), false);
});
console.log('TRACK EDIT CONTRACTS PASSED (' + groups + ' groups)');
