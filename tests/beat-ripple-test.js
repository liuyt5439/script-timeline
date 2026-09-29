/* 时间点 gap / ripple / 局部均分 单元测试（纯 Node）
   运行：node tests/beat-ripple-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const persistenceCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'workspace-persistence.js'), 'utf8');
const repositoryCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'workspace-repository.js'), 'utf8');
const historyCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'edit-history.js'), 'utf8');
const snapshotCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'edit-snapshots.js'), 'utf8');
const transactionCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'edit-transactions.js'), 'utf8');
const eventBusCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'event-bus.js'), 'utf8');
const sessionCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'editor-session.js'), 'utf8');
const timelineQueriesCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'timeline-queries.js'), 'utf8');
const workspaceNavigationCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'workspace-navigation.js'), 'utf8');
const outlineQueriesCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'outline-queries.js'), 'utf8');
const workspaceSaveCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'workspace-save-coordinator.js'), 'utf8');
const projectContentCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'project-content-queries.js'), 'utf8');
const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'store.js'), 'utf8');
const sandbox = {
  window: {},
  document: { querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add: () => {}, remove: () => {} } }) },
  localStorage: { getItem: () => null, setItem: () => {} },
};
sandbox.window.window = sandbox.window;
sandbox.window.localStorage = sandbox.localStorage;
sandbox.U = {
  $: () => null, $$: () => [],
  uid: (p) => p + '_' + Math.random().toString(36).slice(2),
  clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
  isNum: v => typeof v === 'number' && isFinite(v),
  escapeHtml: s => String(s),
  stripHtml: s => String(s),
  debounce: fn => fn,
  toast: () => {},
  showMenu: () => {}, hideMenu: () => {},
  download: () => {}, niceTime: () => '',
};
vm.createContext(sandbox);
vm.runInContext(persistenceCode, sandbox);
vm.runInContext(repositoryCode, sandbox);
vm.runInContext(historyCode, sandbox);
vm.runInContext(snapshotCode, sandbox);
vm.runInContext(transactionCode, sandbox);
vm.runInContext(eventBusCode, sandbox);
vm.runInContext(sessionCode, sandbox);
vm.runInContext(timelineQueriesCode, sandbox);
vm.runInContext(workspaceNavigationCode, sandbox);
vm.runInContext(outlineQueriesCode, sandbox);
vm.runInContext(workspaceSaveCode, sandbox);
vm.runInContext(projectContentCode, sandbox);
for (const name of ['timeline-edit-model', 'timeline-edit-commands', 'library-entry-edit-model', 'library-entry-edit-commands']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8'), sandbox);
for (const name of ['block-edit-model', 'block-edit-commands']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8'), sandbox);
for (const name of ['track-edit-model', 'track-edit-commands']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8'), sandbox);
for (const name of ['outline-edit-model', 'outline-edit-commands']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8'), sandbox);
vm.runInContext(code, sandbox);
const Store = sandbox.window.Store;

let failed = 0;
function test(name, fn) { try { fn(); console.log('PASS', name); } catch (e) { failed++; console.error('FAIL', name, '->', e.message); } }
function pos() { return Store.beats().map(b => b.pos); }
function gaps() { return Store.beats().map(b => b.gap); }

test('初始化后 pos 由 gap 派生且连续', () => {
  Store.init();
  if (Store.beats().length < 4) throw new Error('样例节点不足');
  const p = pos();
  if (p[0] !== 0) throw new Error('原点应为 0');
  for (let i = 1; i < p.length; i++) {
    if (p[i] <= p[i - 1]) throw new Error('节点不递增');
  }
  if (gaps().slice(0, -1).some(g => g < Store.MIN_GAP)) throw new Error('gap 小于最小值');
});

test('ripple：拖 B 向后，B 及后面所有点整体平移', () => {
  Store.init();
  const bs = Store.beats();
  const b = bs[1];
  const before = pos();
  Store.mutate('测试', () => Store.moveBeat(b.id, b.pos + 0.5, 'ripple'));
  const after = pos();
  const d = 0.5;
  if (Math.abs(after[1] - (before[1] + d)) > 1e-6) throw new Error('B 位置错误 ' + after[1]);
  for (let i = 2; i < after.length; i++) {
    if (Math.abs(after[i] - (before[i] + d)) > 1e-6) throw new Error('后续点未跟随 i=' + i);
  }
  // 后面的 gap 不变
  if (Math.abs(Store.beats()[2].gap - 1) > 1e-6) throw new Error('后续 gap 应不变');
});

test('linked：拖 B 只改前后 gap，左右邻居不动', () => {
  Store.init();
  const bs = Store.beats();
  const b = bs[1], next = bs[2];
  const beforeNext = next.pos;
  Store.mutate('测试', () => Store.moveBeat(b.id, b.pos + 0.2, 'linked'));
  if (Math.abs(next.pos - beforeNext) > 1e-6) throw new Error('下一个点不应移动 next=' + next.pos + ' before=' + beforeNext + ' gaps=' + gaps().join(','));
  if (Math.abs(bs[1].pos - 1.2) > 1e-6) throw new Error('B 位置错误 ' + bs[1].pos);
});

test('局部均分：只改所选区间，区间外 gap 不动', () => {
  Store.init();
  const bs = Store.beats();
  Store.mutate('测试', () => Store.setBeatGap(bs[0].id, 2));
  Store.mutate('测试', () => Store.setBeatGap(bs[1].id, 2));
  const afterGap3 = bs[2].gap;
  Store.mutate('测试', () => Store.evenBeatRange(bs[0].id, bs[2].id));
  // 区间总长 4、两段 → 各 2
  if (Math.abs(bs[0].gap - 2) > 1e-6 || Math.abs(bs[1].gap - 2) > 1e-6) throw new Error('区间内未均分 ' + gaps().join(','));
  if (Math.abs(bs[2].gap - afterGap3) > 1e-6) throw new Error('区间外被改动');
});

test('按比例均分所选区间', () => {
  Store.init();
  const bs = Store.beats();
  Store.mutate('测试', () => Store.scaleBeatRange(bs[0].id, bs[2].id, [1, 3]));
  if (Math.abs(bs[0].gap - 0.5) > 1e-6 || Math.abs(bs[1].gap - 1.5) > 1e-6) throw new Error('比例错误 ' + bs[0].gap + ',' + bs[1].gap);
});

test('分组整体平移：组前 gap 变化，后续跟随', () => {
  Store.init();
  const bs = Store.beats();
  Store.mutate('测试', () => Store.createBeatGroup('第一组', '#4f8cff', [bs[1].id, bs[2].id, bs[3].id]));
  const g = Store.state.project.timeline.beatGroups[0];
  const beforeB4 = bs[4].pos;
  Store.mutate('测试', () => Store.moveBeatGroup(g.id, 0.5));
  if (Math.abs(bs[1].pos - 1.5) > 1e-6) throw new Error('组首未移动 ' + bs[1].pos);
  if (Math.abs(bs[4].pos - (beforeB4 + 0.5)) > 1e-6) throw new Error('组后未跟随 ' + bs[4].pos);
});

test('组内拉伸只改组内 gap', () => {
  Store.init();
  const bs = Store.beats();
  Store.mutate('测试', () => Store.createBeatGroup('第一组', '#4f8cff', [bs[1].id, bs[2].id, bs[3].id]));
  const g = Store.state.project.timeline.beatGroups[0];
  const outerGap = bs[3].gap;
  Store.mutate('测试', () => Store.scaleBeatGroup(g.id, 1.5));
  if (Math.abs(bs[1].gap - 1.5) > 1e-6 || Math.abs(bs[2].gap - 1.5) > 1e-6) throw new Error('组内未拉伸');
  if (Math.abs(bs[3].gap - outerGap) > 1e-6) throw new Error('组外被改动');
});

test('轨道独立时间比例', () => {
  Store.init();
  const t = Store.tracks()[0];
  Store.setTrackTimeScale(t.id, 1.5);
  if (t.timeScale !== 1.5) throw new Error('轨道比例未生效');
  Store.setTrackTimeScale(t.id, 1);
});

if (failed) { console.error(failed + ' 个测试失败'); process.exit(1); }
console.log('ALL BEAT RIPPLE TESTS PASSED');
