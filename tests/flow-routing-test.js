/* 连线轨迹单元测试（纯 Node）
   运行：node tests/flow-routing-test.js
   验证：
   1. 自定义轨迹终点不再锁死事件块边中点——终点锚点沿边滑动（多退少补）；
   2. 最后一段保持垂直进入目标边，且与用户折点对齐时不再额外拐弯。 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'flow.js'), 'utf8');
const sandbox = {
  window: {},
  document: { querySelector: () => null, querySelectorAll: () => [] },
  U: {
    $: () => null,
    $$: () => [],
    uid: (p) => p + '_x',
    clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    escapeHtml: s => String(s),
    showMenu: () => {},
    toast: () => {},
  },
};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const T = sandbox.window.Flow._test;

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (e) { failed++; console.error('FAIL', name, '->', e.message); }
}

const pa = { x: 100, y: 100, w: 120, h: 60 }; // 起点块
const pb = { x: 400, y: 200, w: 120, h: 80 }; // 终点块（右边 x=520，y 范围 200-280）

test('终点锚点沿右边滑动到折点高度', () => {
  const waypoint = { x: 300, y: 240 }; // 240 在 200-280 之间
  const pts = T.customPoints(pa, pb, { path: [waypoint], fromSide: 'right', toSide: 'right' });
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  if (last[0] !== 520 || last[1] !== 240) throw new Error('终点锚点 ' + JSON.stringify(last));
  if (prev[1] !== last[1]) throw new Error('最后一段应水平：' + JSON.stringify(pts));
  // 从折点到锚点应是一条水平直线，不应再插入中间拐点
  if (prev[0] !== waypoint.x || prev[1] !== waypoint.y) throw new Error('折点被改写：' + JSON.stringify(prev));
});

test('终点锚点沿底边滑动到折点横坐标', () => {
  const waypoint = { x: 460, y: 350 }; // x 460 在 400-520 之间
  const pts = T.customPoints(pa, pb, { path: [waypoint], fromSide: 'right', toSide: 'bottom' });
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  if (last[1] !== 280 || last[0] !== 460) throw new Error('终点锚点 ' + JSON.stringify(last));
  if (prev[0] !== last[0]) throw new Error('最后一段应垂直：' + JSON.stringify(pts));
  if (prev[0] !== waypoint.x || prev[1] !== waypoint.y) throw new Error('折点被改写：' + JSON.stringify(prev));
});

test('折点超出块范围时：锚点夹到边端点，且自动补一个拐角', () => {
  const waypoint = { x: 300, y: 80 }; // 80 < pb.y=200
  const pts = T.customPoints(pa, pb, { path: [waypoint], fromSide: 'right', toSide: 'right' });
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  if (last[0] !== 520 || last[1] !== 200) throw new Error('终点锚点应夹到 200：' + JSON.stringify(last));
  if (prev[0] !== 300 || prev[1] !== 200) throw new Error('拐点应位于折点 x、锚点 y：' + JSON.stringify(prev));
  if (pts.length !== 4) throw new Error('路径点数 ' + pts.length + ' ' + JSON.stringify(pts));
});

test('起点锚点同样沿边滑动到第一个折点方向', () => {
  const waypoint = { x: 280, y: 260 };
  const pts = T.customPoints(pa, pb, { path: [waypoint], fromSide: 'right', toSide: 'right' });
  const first = pts[0];
  if (first[0] !== 220 || first[1] !== 160) throw new Error('起点锚点 ' + JSON.stringify(first));
  // 第一段：锚点(220,160) -> 折点(280,260) 是斜线？浮动锚点仍固定边 x，第一段可能与折点不垂直；
  // 这里只验证锚点被夹在边范围内且 y 不越界。
  if (first[1] < 100 || first[1] > 160) throw new Error('起点锚点越界');
});

test('无折点时仍走自动路由', () => {
  const pts = T.routeBetween([220, 130], [400, 240], 'right', 'left', []);
  if (!Array.isArray(pts) || pts.length < 2) throw new Error('自动路由失败 ' + JSON.stringify(pts));
});

test('自动路由绕过中间事件块', () => {
  // 起点在 (220,130)，终点在 (400,240)，中间放一个横跨直线的大块
  const obstacle = { x: 250, y: 100, w: 80, h: 220 };
  const pts = T.routeBetween([220, 130], [400, 240], 'right', 'left', [obstacle]);
  if (!Array.isArray(pts) || pts.length < 2) throw new Error('路由失败');
  // 逐段检查不能穿过障碍（允许贴在边界外）
  const hit = (a, b) => {
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]);
    const y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    return x1 > obstacle.x && x0 < obstacle.x + obstacle.w && y1 > obstacle.y && y0 < obstacle.y + obstacle.h;
  };
  for (let i = 1; i < pts.length; i++) {
    // 只检查不与障碍共线重叠的中段；允许起点/终点贴边
    if (hit(pts[i - 1], pts[i])) throw new Error('穿过障碍：' + JSON.stringify(pts));
  }
});

if (failed) { console.error(failed + ' 个测试失败'); process.exit(1); }
console.log('ALL FLOW ROUTING TESTS PASSED');
