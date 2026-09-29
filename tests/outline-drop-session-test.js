'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const sandbox = { window: {}, U: { $: () => null, $$: () => [], debounce: fn => fn } };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/outline.js'), 'utf8'), sandbox);
const create = sandbox.window.Outline._test.createDropSession;
const plain = value => JSON.parse(JSON.stringify(value));
let groups = 0;
function test(name, action) { action(); groups++; console.log('PASS', name); }
function setup(throwMove) {
  const trace = [], moves = [];
  const session = create({
    clear: () => trace.push('clear'),
    move: (source, target, pos) => { trace.push('move'); moves.push({ source, target, pos }); if (throwMove) throw Error('move failure'); },
  });
  return { session, trace, moves };
}
test('captures source target and position before cleanup then moves once', () => {
  const s = setup(); s.session.start('a'); s.trace.length = 0; s.session.mark('b', 'before');
  assert.equal(s.session.consume('a'), true); assert.deepStrictEqual(s.trace, ['clear', 'move']); assert.deepStrictEqual(s.moves, [{ source: 'a', target: 'b', pos: 'before' }]);
  assert.deepStrictEqual(plain(s.session.snapshot()), { source: null, target: null, pos: null });
});
test('latest innermost target owns the single intent', () => {
  const s = setup(); s.session.start('a'); s.session.mark('column', 'inside'); s.session.mark('card', 'after'); s.trace.length = 0;
  s.session.consume('a'); assert.deepStrictEqual(s.moves, [{ source: 'a', target: 'card', pos: 'after' }]); assert.deepStrictEqual(s.trace, ['clear', 'move']);
});
test('empty source target position and self drop reject after cleanup', () => {
  for (const prepare of [
    s => s.session.mark('b', 'before'),
    s => { s.session.start('a'); s.session.mark(null, 'before'); },
    s => { s.session.start('a'); s.session.mark('b', null); },
    s => { s.session.start('a'); s.session.mark('a', 'inside'); },
  ]) {
    const s = setup(); prepare(s); s.trace.length = 0; assert.equal(s.session.consume(), false); assert.deepStrictEqual(s.moves, []); assert.deepStrictEqual(s.trace, ['clear']);
  }
});
test('cancel and dragend cleanup are idempotent', () => {
  const s = setup(); s.session.start('a'); s.session.mark('b', 'inside'); s.trace.length = 0; s.session.cancel(); s.session.cancel();
  assert.deepStrictEqual(s.trace, ['clear', 'clear']); assert.deepStrictEqual(plain(s.session.snapshot()), { source: null, target: null, pos: null });
});
test('move exception occurs only after state and marks are cleared', () => {
  const s = setup(true); s.session.start('a'); s.session.mark('b', 'before'); s.trace.length = 0;
  assert.throws(() => s.session.consume(), /move failure/); assert.deepStrictEqual(s.trace, ['clear', 'move']); assert.deepStrictEqual(plain(s.session.snapshot()), { source: null, target: null, pos: null });
});
console.log('OUTLINE DROP SESSION CONTRACTS PASSED (' + groups + ' groups)');
