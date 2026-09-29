'use strict';
// Fixed expectations also run against the pre-slice Store with --legacy.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sandbox = { window: {}, localStorage: { getItem: () => null, setItem: () => {} } };
sandbox.window.localStorage = sandbox.localStorage;
sandbox.U = { isNum: v => typeof v === 'number' && Number.isFinite(v), clamp: (v, a, b) => Math.min(b, Math.max(a, v)), debounce: fn => fn, stripHtml: String };
vm.createContext(sandbox);
function load(name) { vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8'), sandbox); }
let model;
if (process.argv.includes('--legacy')) {
  for (const name of ['workspace-persistence', 'workspace-repository', 'edit-history', 'edit-snapshots', 'edit-transactions', 'event-bus', 'editor-session', 'timeline-queries', 'workspace-navigation', 'outline-queries', 'workspace-save-coordinator', 'project-content-queries']) load(name);
  if (fs.existsSync(path.join(__dirname, '..', 'js', 'timeline-edit-model.js'))) { load('timeline-edit-model'); load('timeline-edit-commands'); }
  load('library-entry-edit-model'); load('library-entry-edit-commands');
for (const name of ['block-edit-model', 'block-edit-commands']) load(name);
for (const name of ['outline-edit-model', 'outline-edit-commands']) load(name);
  load('store');
  const store = sandbox.window.Store;
  model = {};
  for (const name of ['moveBeat', 'rippleBeatBy', 'setBeatGap', 'evenAllBeats', 'evenBeatRange', 'scaleBeatRange']) {
    model[name] = (beats, ...args) => { store.state.project = { timeline: { beats, beatGroups: [] }, blocks: [] }; return store[name](...args); };
  }
  for (const name of ['moveBeatGroup', 'scaleBeatGroup']) {
    model[name] = (beats, groups, ...args) => { store.state.project = { timeline: { beats, beatGroups: groups }, blocks: [] }; return store[name](...args); };
  }
} else { load('timeline-edit-model'); model = sandbox.window.TimelineEditModel; }

const fixture = () => [
  { id: 'a', pos: 0, gap: 1, unknown: { mark: 'a' } },
  { id: 'b', pos: 1, gap: 2, groupId: 'g', label: 'B' },
  { id: 'c', pos: 3, gap: 1, groupId: 'g' },
  { id: 'd', pos: 4, gap: null },
];
const groups = () => [{ id: 'g', locked: false, unknown: 7 }];
const near = (actual, expected) => { assert.equal(actual.length, expected.length); actual.forEach((n, i) => { if (expected[i] === null) assert.equal(n, null); else assert.ok(Math.abs(n - expected[i]) < 1e-9, actual + ' != ' + expected); }); };
function check(name, action, expectedPos, expectedGap, expectedReturn) {
  if (arguments.length < 5) expectedReturn = true;
  const beats = fixture(), before = JSON.parse(JSON.stringify(beats)), ids = beats.slice();
  const result = action(beats);
  assert.strictEqual(result, expectedReturn, name + ' return');
  near(beats.map(b => b.pos), expectedPos); near(beats.map(b => b.gap), expectedGap);
  beats.forEach((b, i) => { assert.strictEqual(b, ids[i]); const rest = o => Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'pos' && k !== 'gap')); assert.deepStrictEqual(rest(b), rest(before[i])); });
  console.log('PASS', name);
}
check('ripple moves all following points', bs => model.moveBeat(bs, 'b', 1.5, 'ripple'), [0, 1.5, 3.5, 4.5], [1.5, 2, 1, null]);
check('ripple clamps at MIN_GAP', bs => model.moveBeat(bs, 'b', -50, 'ripple'), [0, .06, 2.06, 3.06], [.06, 2, 1, null]);
check('linked preserves neighbours', bs => model.moveBeat(bs, 'b', 2, 'linked'), [0, 2, 3, 4], [2, 1, 1, null]);
check('linked cannot cross next', bs => model.moveBeat(bs, 'b', 100, 'linked'), [0, 2.94, 3, 4], [2.94, .06, 1, null]);
for (const [name, id, mode, pos] of [['independent', 'b', 'independent', 2], ['origin ripple', 'a', 'ripple', 2], ['same position', 'b', 'ripple', 1], ['missing beat', 'x', 'ripple', 2]]) check(name, bs => model.moveBeat(bs, id, pos, mode), [0, 1, 3, 4], [1, 2, 1, null], false);
check('legacy linked origin changes its following gap', bs => model.moveBeat(bs, 'a', 2, 'linked'), [0, .06, 2.06, 3.06], [.06, 2, 1, null]);
check('last linked remains at current position', bs => model.moveBeat(bs, 'd', 9, 'linked'), [0, 1, 3, 4], [1, 2, 1, null], false);
check('ripple by negative delta clamps', bs => model.rippleBeatBy(bs, 'b', -10), [0, .06, 2.06, 3.06], [.06, 2, 1, null]);
check('set gap updates prefix sum', bs => model.setBeatGap(bs, 'b', 4), [0, 1, 5, 6], [1, 4, 1, null]);
check('legacy nonnumeric gap falls back to MIN_GAP', bs => model.setBeatGap(bs, 'b', NaN), [0, 1, 1.06, 2.06], [1, .06, 1, null]);
check('last gap cannot be set', bs => model.setBeatGap(bs, 'd', 4), [0, 1, 3, 4], [1, 2, 1, null], false);
check('even all resets gaps to one', bs => model.evenAllBeats(bs), [0, 1, 2, 3], [1, 1, 1, null], undefined);
check('even range preserves span and exterior', bs => model.evenBeatRange(bs, 'a', 'c'), [0, 1.5, 3, 4], [1.5, 1.5, 1, null]);
check('target range gap fixes first and ripples last plus exterior', bs => model.setBeatRangeGap(bs, 'a', 'c', .5), [0, .5, 1, 2], [.5, .5, 1, null]);
check('target range gap clamps to MIN_GAP', bs => model.setBeatRangeGap(bs, 'b', 'd', -2), [0, 1, 1.06, 1.12], [1, .06, .06, null]);
check('target range gap rejects reversed range', bs => model.setBeatRangeGap(bs, 'c', 'a', 2), [0, 1, 3, 4], [1, 2, 1, null], false);
check('weights distribute span', bs => model.scaleBeatRange(bs, 'a', 'c', [1, 3]), [0, .75, 3, 4], [.75, 2.25, 1, null]);
check('MIN_GAP weight truncation keeps legacy span growth', bs => model.scaleBeatRange(bs, 'a', 'c', [0, 1]), [0, .06, 3.06, 4.06], [.06, 3, 1, null]);
for (const w of [[], [1], [0, 0]]) check('invalid weights ' + w, bs => model.scaleBeatRange(bs, 'a', 'c', w), [0, 1, 3, 4], [1, 2, 1, null], false);
check('reversed range rejected', bs => model.evenBeatRange(bs, 'c', 'a'), [0, 1, 3, 4], [1, 2, 1, null], false);
check('group translation also moves exterior points', bs => model.moveBeatGroup(bs, groups(), 'g', .5), [0, 1.5, 3.5, 4.5], [1.5, 2, 1, null]);
check('group scaling preserves exterior gap, moves following pos', bs => model.scaleBeatGroup(bs, groups(), 'g', 1.5), [0, 1, 4, 5], [1, 3, 1, null]);
check('group scaling lower bound', bs => model.scaleBeatGroup(bs, groups(), 'g', -1), [0, 1, 1.06, 2.06], [1, .06, 1, null]);
for (const name of ['moveBeatGroup', 'scaleBeatGroup']) check('locked ' + name, bs => model[name](bs, [{ id: 'g', locked: true }], 'g', 2), [0, 1, 3, 4], [1, 2, 1, null], false);
check('missing group', bs => model.moveBeatGroup(bs, groups(), 'missing', 1), [0, 1, 3, 4], [1, 2, 1, null], false);
{
  const bs = fixture(); bs[0].groupId = 'g';
  const before = JSON.stringify(bs);
  assert.equal(model.moveBeatGroup(bs, groups(), 'g', 1), false);
  assert.equal(JSON.stringify(bs), before);
  console.log('PASS origin group cannot translate');
}
console.log('TIMELINE EDIT MODEL CONTRACTS PASSED');
