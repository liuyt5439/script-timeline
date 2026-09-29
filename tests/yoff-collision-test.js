/* yOff 纵向碰撞避让单元测试（纯 Node）
   运行：node tests/yoff-collision-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'tracks.js'), 'utf8');
const sandbox = {
  window: {},
  document: { querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add: () => {}, remove: () => {} } }) },
  U: {
    $: () => null, $$: () => [],
    uid: p => p + '_x',
    clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    isNum: v => typeof v === 'number' && isFinite(v),
    escapeHtml: s => String(s),
    showMenu: () => {}, toast: () => {},
  },
  Timeline: {
    LANE_H: 68, LANE_W: 170, SIDEBAR_W: 224, RULER_H: 62, HEADER_H: 52, BASE_PX: 110,
    pxPerUnit: () => 110, isV: () => false, geom: {},
  },
  Store: { state: { project: null }, blocks: () => [], tracks: () => [], trackOf: () => null },
  Flow: { render: () => {}, setPositions: () => {} },
};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'timeline-geometry.js'), 'utf8'), sandbox);
vm.runInContext(code, sandbox);
const T = sandbox.window.Tracks;

let failed = 0;
function test(name, fn) { try { fn(); console.log('PASS', name); } catch (e) { failed++; console.error('FAIL', name, '->', e.message); } }

const mk = (id, start, end, yOff) => ({ id, trackId: 't', start, end, yOff });

test('时间重叠且同 lane 的两个块：下方的被向下推开', () => {
  const a = mk('a', 0, 1, 0);
  const b = mk('b', 0.5, 1.5, 10); // 10px 不足一个块高+8，应被推开
  const lanes = { t: { assign: { a: 0, b: 0 } } };
  const eff = T._test.resolveYOffsets([a, b], lanes, 68);
  const centerGap = (68 / 2 + eff.b) - (68 / 2 + eff.a);
  if (centerGap < 60 + 8 - 0.5) throw new Error('仍未避开：' + JSON.stringify(eff) + ' gap=' + centerGap);
});

test('时间不重叠的块：yOff 原样保留', () => {
  const a = mk('a', 0, 1, 0);
  const b = mk('b', 2, 3, 10);
  const lanes = { t: { assign: { a: 0, b: 0 } } };
  const eff = T._test.resolveYOffsets([a, b], lanes, 68);
  if (eff.b !== 10) throw new Error('不重叠块不应被推动：' + JSON.stringify(eff));
});

test('不同 lane 且本来就分开：不互相推', () => {
  const a = mk('a', 0, 1, 0);
  const b = mk('b', 0.5, 1.5, 0);
  const lanes = { t: { assign: { a: 0, b: 1 } } };
  const eff = T._test.resolveYOffsets([a, b], lanes, 68);
  // lane0 会有顶部 2px 的夹取；关键是 b 不被额外推开
  if (eff.b !== eff.a) throw new Error('自动分道后不应被额外推开：' + JSON.stringify(eff));
});

if (failed) { console.error(failed + ' 个测试失败'); process.exit(1); }
console.log('ALL YOFF COLLISION TESTS PASSED');
