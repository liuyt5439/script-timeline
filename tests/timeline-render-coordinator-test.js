'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const box = { window: {} }; vm.createContext(box);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/timeline-render-coordinator.js'), 'utf8'), box);
const create = box.window.TimelineRenderCoordinator.create;
let groups = 0; const test = (name, action) => { action(); groups++; console.log('PASS', name); };
function setup(failedPort, eventAction) {
  const trace = [], flowKinds = [], ports = {};
  for (const name of ['layout', 'ruler', 'tracks', 'flow', 'playhead', 'refreshed']) ports[name] = kind => { trace.push(name); if (name === 'flow') flowKinds.push(kind); if (failedPort && failedPort.value === name) throw Error(name + ' failure'); if (name === 'refreshed' && eventAction) eventAction(trace); };
  return { coordinator: create(Object.freeze(ports)), trace, flowKinds };
}
test('complete frame has exact synchronous order and no scheduling', () => { const s = setup(); assert.strictEqual(s.coordinator.full(), undefined); assert.deepStrictEqual(s.trace, ['layout', 'ruler', 'tracks', 'flow', 'playhead', 'refreshed']); s.trace.length = 0; s.coordinator.full(); assert.deepStrictEqual(s.trace, ['layout', 'ruler', 'tracks', 'flow', 'playhead', 'refreshed']); });
test('track preview updates position map before flow without compatibility event', () => { const s = setup(); s.coordinator.tracksPreview(); assert.deepStrictEqual(s.trace, ['tracks', 'flow']); assert.deepStrictEqual(s.flowKinds, ['preview']); });
test('block DOM preview and cleanup request only flow', () => { const s = setup(); s.coordinator.linksPreview(); assert.deepStrictEqual(s.trace, ['flow']); assert.deepStrictEqual(s.flowKinds, ['preview']); });
test('complete frame identifies the only persistent flow pass', () => { const s = setup(); s.coordinator.full(); assert.deepStrictEqual(s.flowKinds, ['full']); });
test('skipRefresh and engine visibility preserve synchronous change policy', () => {
  const s = setup(), skip = Object.freeze({ silent: true, skipRefresh: true });
  s.coordinator.change(skip); s.coordinator.change(undefined, false); s.coordinator.change({}, false); assert.deepStrictEqual(s.trace, []);
  s.coordinator.change(Object.freeze({ silent: true })); assert.equal(s.trace.length, 6); s.coordinator.change(); assert.equal(s.trace.length, 12); assert.equal(skip.skipRefresh, true);
});
test('failures propagate at every port and a subsequent frame remains usable', () => {
  const sequence = ['layout', 'ruler', 'tracks', 'flow', 'playhead', 'refreshed'];
  for (const name of sequence) { const failure = { value: name }, s = setup(failure); assert.throws(() => s.coordinator.full(), new RegExp(name + ' failure')); assert.deepStrictEqual(s.trace, sequence.slice(0, sequence.indexOf(name) + 1)); failure.value = null; s.trace.length = 0; s.coordinator.full(); assert.deepStrictEqual(s.trace, sequence); }
  const failure = { value: 'tracks' }, s = setup(failure); assert.throws(() => s.coordinator.tracksPreview(), /tracks failure/); assert.deepStrictEqual(s.trace, ['tracks']);
});
test('legacy event observer can synchronously perform second flow before later observers', () => {
  let coordinator; const s = setup(null, trace => { coordinator.linksPreview(); trace.push('external-observer'); }); coordinator = s.coordinator;
  coordinator.full(); assert.deepStrictEqual(s.trace, ['layout', 'ruler', 'tracks', 'flow', 'playhead', 'refreshed', 'flow', 'external-observer']);
});
test('coordinators are independently composed and touch no external work data', () => { const work = Object.freeze({ refs: Object.freeze(['r']), unknown: 7 }), before = JSON.stringify(work), a = setup(), b = setup(); a.coordinator.full(); b.coordinator.linksPreview(); assert.equal(a.trace.length, 6); assert.deepStrictEqual(b.trace, ['flow']); assert.equal(JSON.stringify(work), before); });
console.log('TIMELINE RENDER CONTRACTS PASSED (' + groups + ' groups)');
