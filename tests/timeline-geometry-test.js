'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const sandbox = { window: {} }; vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/timeline-geometry.js'), 'utf8'), sandbox);
const Geometry = sandbox.window.TimelineGeometry;
const clone = o => JSON.parse(JSON.stringify(o));
function freeze(o) { Object.values(o).forEach(v => { if (v && typeof v === 'object') freeze(v); }); return Object.freeze(o); }
let groups = 0;
function test(name, fn) { fn(); groups++; console.log('PASS', name); }
test('metrics preserve fixed public dimensions', () => {
  assert.deepStrictEqual(clone(Geometry.metrics), { SIDEBAR_W: 224, RULER_H: 62, HEADER_H: 52, LANE_H: 68, LANE_W: 170, BASE_PX: 110, BLOCK_H: 60, BLOCK_W: 140 }); assert.ok(Object.isFrozen(Geometry.metrics));
});
test('fixed horizontal vertical and zoom conversion roundtrips', () => {
  for (const layout of ['h', 'v']) for (const zoom of [.5, 1, 2]) { const q = Geometry.create(freeze({ layout, zoom })); assert.equal(q.pxPerUnit(), 110 * zoom); assert.equal(q.unitToPx(2), 220 * zoom); assert.equal(q.pxToUnit(220 * zoom), 2); assert.equal(q.axisPx(-1), -110 * zoom); assert.equal(q.contentLength(4), 605 * zoom); assert.equal(q.axisOffset(), layout === 'v' ? 52 : 224); assert.equal(q.crossOffset(), layout === 'v' ? 224 : 62); }
});
test('client and cross axis consume explicit event and scroll inputs without mutation', () => {
  const viewport = freeze({ left: 10, top: 20, scrollLeft: 110, scrollTop: 90 }), event = freeze({ clientX: 564, clientY: 422 });
  const h = Geometry.create({ layout: 'h', zoom: 2 }), v = Geometry.create({ layout: 'v', zoom: 2 });
  assert.equal(h.unitFromClient(564, 422, viewport), 2); assert.equal(v.unitFromClient(564, 422, viewport), 2);
  assert.equal(h.clientPos(event), 564); assert.equal(v.clientPos(event), 422); assert.equal(h.crossPos(event), 422); assert.equal(v.crossPos(event), 564);
  assert.equal(h.clientDelta(event, 100), 464); assert.equal(v.clientDelta(event, 100), 322); assert.equal(h.crossDelta(event, 200), 222); assert.equal(v.crossDelta(event, 200), 364);
  assert.equal(h.unitFromClient(0, 0, viewport), -124 / 220); assert.equal(v.unitFromClient(0, 0, viewport), 18 / 220);
});
test('block local and canvas geometry preserve lane timeScale and manual yOff', () => {
  const block = freeze({ id: 'block', start: .5, end: 1.5, bh: 50, yOff: 19, unknown: { value: 8 }, refs: ['ref'], html: '<p>正文</p>' });
  const q = Geometry.create({ layout: 'h', zoom: 2 }), before = JSON.stringify(block);
  const hInput = freeze({ vertical: false, lane: 1, laneSize: 81, timeScale: 2 });
  const vInput = freeze({ vertical: true, lane: 1, laneSize: 181, timeScale: 2 });
  const h = q.blockPlacement(block, hInput), v = q.blockPlacement(block, vInput);
  assert.deepStrictEqual(clone(h), { x: 220, y: 115.5, w: 440, h: 50 }); assert.deepStrictEqual(clone(v), { x: 201.5, y: 220, w: 140, h: 440 });
  assert.deepStrictEqual(clone(q.canvasBlockRect(freeze(h), 100, false)), { x: 444, y: 277.5, w: 440, h: 50 }); assert.deepStrictEqual(clone(q.canvasBlockRect(freeze(v), 100, true)), { x: 525.5, y: 272, w: 140, h: 440 });
  assert.equal(JSON.stringify(block), before); assert.deepStrictEqual(clone(q.blockSize(block, true, 181)), { w: 140, h: 220 }, 'legacy blockSize height is unscaled; placement applies track scale');
});
test('minimum lengths block height caps and yOff top clamp retain legacy rules', () => {
  const q = Geometry.create({ layout: 'h', zoom: 2 });
  assert.deepStrictEqual(clone(q.blockSize({ start: 0, end: .001, bh: 200 }, false, 81)), { w: 16, h: 75 });
  assert.equal(q.blockSize({ start: 0, end: 1, bh: 1 }, false, 81).h, 30);
  assert.equal(q.blockPlacement({ start: .5, end: 1.5, bh: 50, yOff: -1000 }, { vertical: false, lane: 1, laneSize: 81, timeScale: 2 }).y, 6);
  assert.equal(q.blockPlacement({ start: .5, end: 1.5, bh: 50, yOff: 19 }, { vertical: false, lane: 1, laneSize: 81, timeScale: 2, yOffOverride: 7 }).y, 103.5);
  assert.equal(q.blockPlacement({ start: .5, end: 1.5 }, { vertical: true, lane: 0, laneSize: 181, timeScale: 'bad' }).y, 110);
});
test('fixed canvas dimensions keep sidebar ruler and header offsets', () => {
  const h = Geometry.create({ layout: 'h', zoom: 2 }), v = Geometry.create({ layout: 'v', zoom: 2 });
  assert.deepStrictEqual(clone(h.canvasSize(1210, 200, freeze({ clientWidth: 2000 }))), { width: 2000, height: 262 });
  assert.deepStrictEqual(clone(v.canvasSize(1210, 362, freeze({ clientWidth: 400 }))), { width: 586, height: 1262 });
});
test('playhead centering shares axis geometry and clamps native scroll range', () => {
  const h = Geometry.create({ layout: 'h', zoom: 1 }), v = Geometry.create({ layout: 'v', zoom: 2 });
  assert.equal(h.centerScroll(5, 600, 1400), 474);
  assert.equal(h.centerScroll(0, 600, 1400), 0);
  assert.equal(h.centerScroll(50, 600, 1400), 800);
  assert.equal(v.centerScroll(2, 400, 1200), 292);
  assert.equal(v.centerScroll(2, 2000, 1200), 0);
});
test('query instance snapshots options while inputs remain caller owned', () => {
  const options = { layout: 'h', zoom: 1 }, before = JSON.stringify(options), q = Geometry.create(options); assert.equal(JSON.stringify(options), before); options.layout = 'v'; options.zoom = 2; assert.equal(q.isV(), false); assert.equal(q.pxPerUnit(), 110);
  assert.equal(Geometry.create({ layout: 'h', zoom: 0 }).pxPerUnit(), 110); assert.equal(Geometry.create({ layout: 'other', zoom: NaN }).axisOffset(), 224);
});

// Public Timeline compatibility entry; the same fixed values run on the backup.
const viewport = { scrollLeft: 110, scrollTop: 90, getBoundingClientRect: () => ({ left: 10, top: 20 }) };
sandbox.U = { $: () => viewport, clamp: (v, a, b) => Math.min(b, Math.max(a, v)) };
sandbox.Store = { state: { layout: 'h', project: { timeline: { zoom: 2 } } }, timelineExtent: () => 4 };
const file = process.argv.includes('--before') ? '../.maintenance-backups/2026-09-17/R021/js/timeline.js' : '../js/timeline.js';
vm.runInContext(fs.readFileSync(path.join(__dirname, file), 'utf8'), sandbox);
test('public Timeline queries retain fixed values and dynamically follow layout zoom and scroll', () => {
  const timeline = sandbox.window.Timeline, geom = timeline.geom;
  assert.equal(timeline.pxPerUnit(), 220); assert.equal(timeline.unitToPx(2), 440); assert.equal(timeline.pxToUnit(440), 2); assert.equal(timeline.contentWidth(), 1210); assert.equal(timeline.unitFromClient(564, 422), 2); assert.equal(geom.axisOffset(), 224);
  sandbox.Store.state.layout = 'v'; assert.equal(geom.isV(), true); assert.equal(geom.axisOffset(), 52); assert.equal(geom.crossOffset(), 224); assert.equal(timeline.unitFromClient(564, 422), 2);
  sandbox.Store.state.project.timeline.zoom = .5; viewport.scrollTop = 0; assert.equal(timeline.unitFromClient(0, 182), 2); assert.equal(timeline.pxPerUnit(), 55);
});
console.log('TIMELINE GEOMETRY CONTRACTS PASSED (' + groups + ' groups)');
