/* 同步事件总线内核契约测试（纯 Node）
   运行：node tests/event-bus-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'event-bus.js'), 'utf8');
const errors = [];
const sandbox = { window: {}, console: { error: value => errors.push(value) } };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const EventBus = sandbox.window.EventBus;

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (e) { failed++; console.error('FAIL', name, '->', e.message); }
}

test('事件隔离且监听器按注册顺序同步接收全部参数', () => {
  const bus = EventBus.create();
  const seen = [];
  bus.on('change', (data, extra, count) => seen.push(['first', data, extra, count]));
  bus.on('change', (data, extra, count) => seen.push(['second', data, extra, count]));
  bus.on('other', () => seen.push(['other']));
  const payload = { id: 1 };
  bus.emit('change', payload, 'x', 2);
  if (seen.length !== 2) throw new Error('事件未隔离');
  if (seen[0][0] !== 'first' || seen[1][0] !== 'second') throw new Error('注册顺序漂移');
  if (seen[0][1] !== payload || seen[0][2] !== 'x' || seen[0][3] !== 2) throw new Error('参数不一致');
});

test('退订幂等并移除同一事件下全部相同引用', () => {
  const bus = EventBus.create();
  let calls = 0;
  const listener = () => { calls++; };
  const unsubscribe = bus.on('change', listener);
  bus.on('change', listener);
  unsubscribe();
  unsubscribe();
  bus.emit('change');
  if (calls !== 0) throw new Error('重复监听引用未全部移除');
});

test('退订不影响其他事件或其他监听器', () => {
  const bus = EventBus.create();
  const seen = [];
  const off = bus.on('change', () => seen.push('removed'));
  bus.on('change', () => seen.push('kept'));
  bus.on('other', () => seen.push('other'));
  off();
  bus.emit('change');
  bus.emit('other');
  if (seen.join(',') !== 'kept,other') throw new Error('退订范围错误');
});

test('单个监听器异常被记录且不阻断后续监听器', () => {
  errors.length = 0;
  const bus = EventBus.create();
  const expected = new Error('listener failed');
  let continued = false;
  bus.on('change', () => { throw expected; });
  bus.on('change', () => { continued = true; });
  bus.emit('change', {});
  if (!continued) throw new Error('异常阻断了后续监听器');
  if (errors.length !== 1 || errors[0] !== expected) throw new Error('异常记录不一致');
});

test('无监听器事件保持无副作用', () => {
  errors.length = 0;
  const bus = EventBus.create();
  const result = bus.emit('missing', { value: 1 });
  if (result !== undefined || errors.length) throw new Error('空事件产生副作用');
});

if (failed) {
  console.error('\n' + failed + ' test(s) failed');
  process.exit(1);
}
console.log('\nAll event bus tests passed.');
