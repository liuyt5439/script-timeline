/* 工作区保存协调契约测试（纯 Node）
   运行：node tests/workspace-save-coordinator-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'workspace-save-coordinator.js'), 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const WorkspaceSaveCoordinator = sandbox.window.WorkspaceSaveCoordinator;

function setup() {
  let blockReason = null;
  let current = { id: 'ws-1', nested: { keep: true } };
  let failure = null;
  const writes = [];
  const events = [];
  const toasts = [];
  const logs = [];
  const debounceCalls = [];
  const coordinator = WorkspaceSaveCoordinator.create({
    repository: {
      saveWorkspace(workspace) {
        writes.push(workspace);
        if (failure) throw failure;
      },
    },
    getWorkspace: () => current,
    emit: (...args) => events.push(args),
    toast: (...args) => toasts.push(args),
    logError: (...args) => logs.push(args),
    getSaveBlockReason: () => blockReason,
    debounce(fn, delay) {
      debounceCalls.push({ fn, delay });
      return (...args) => fn(...args);
    },
  });
  return {
    coordinator,
    writes,
    events,
    toasts,
    logs,
    debounceCalls,
    setWorkspace: value => { current = value; },
    setFailure: value => { failure = value; },
    setBlockReason: value => { blockReason = value; },
  };
}

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (error) { failed++; console.error('FAIL', name, '->', error.message); }
}

test('自动保存只注册一次并保持 400ms debounce', () => {
  const { debounceCalls } = setup();
  if (debounceCalls.length !== 1 || debounceCalls[0].delay !== 400) throw new Error('debounce 次数或延迟漂移');
});

test('自动保存执行时读取最新工作区并发送 saved', () => {
  const { coordinator, writes, events, setWorkspace } = setup();
  const latest = { id: 'ws-latest', unknown: { keep: 1 } };
  setWorkspace(latest);
  const result = coordinator.scheduleSave();
  if (result !== undefined) throw new Error('自动保存意外暴露返回值');
  if (writes.length !== 1 || writes[0] !== latest) throw new Error('自动保存未写入最新原对象');
  if (events.length !== 1 || events[0].length !== 1 || events[0][0] !== 'saved') throw new Error('saved 事件参数漂移');
});

test('自动保存失败记录日志和错误提示且不外抛', () => {
  const { coordinator, events, toasts, logs, setFailure } = setup();
  const failure = new Error('disk full');
  setFailure(failure);
  coordinator.scheduleSave();
  if (events.length) throw new Error('失败后仍发送 saved');
  if (logs.length !== 1 || logs[0][0] !== '保存失败' || logs[0][1] !== failure) throw new Error('自动保存错误日志漂移');
  if (toasts.length !== 1 || toasts[0][0] !== '保存失败：disk full' || toasts[0][1] !== 'err') throw new Error('自动保存错误提示漂移');
});

test('显式保存成功同步返回 true 并发送 saved', () => {
  const { coordinator, writes, events, toasts, logs } = setup();
  if (coordinator.save() !== true) throw new Error('显式保存成功未返回 true');
  if (writes.length !== 1 || events.length !== 1 || events[0][0] !== 'saved') throw new Error('显式保存成功副作用错误');
  if (toasts.length || logs.length) throw new Error('显式保存成功产生错误反馈');
});

test('显式保存失败只提示并返回 false', () => {
  const { coordinator, events, toasts, logs, setFailure } = setup();
  setFailure(new Error('denied'));
  if (coordinator.save() !== false) throw new Error('显式保存失败未返回 false');
  if (events.length) throw new Error('显式保存失败仍发送 saved');
  if (logs.length) throw new Error('显式保存失败误用自动保存日志');
  if (toasts.length !== 1 || toasts[0][0] !== '保存失败：denied' || toasts[0][1] !== 'err') throw new Error('显式保存失败提示漂移');
});

test('保存协调器不修改工作区对象', () => {
  const { coordinator, writes } = setup();
  coordinator.save();
  if (JSON.stringify(writes[0]) !== '{"id":"ws-1","nested":{"keep":true}}') throw new Error('工作区在保存前后被改写');
});

test('保护门在保存执行时检查且阻止写入和成功事件', () => {
  const { coordinator, writes, events, toasts, debounceCalls, setBlockReason } = setup();
  setBlockReason('保护原档');
  if (coordinator.save() !== false) throw new Error('被保护的显式保存未返回 false');
  debounceCalls[0].fn();
  if (writes.length || events.length) throw new Error('保护门被绕过');
  if (toasts.length !== 1 || toasts[0][0] !== '保护原档') throw new Error('自动保存刷屏或显式保护提示缺失');
  setBlockReason(null);
  if (!coordinator.save() || writes.length !== 1 || events.length !== 1) throw new Error('解除保护后不能保存');
});

if (failed) {
  console.error('\n' + failed + ' test(s) failed');
  process.exit(1);
}
console.log('\nAll workspace save coordinator tests passed.');
