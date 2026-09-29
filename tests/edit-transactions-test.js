/* 编辑事务协调器契约测试（纯 Node）
   运行：node tests/edit-transactions-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const historyCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'edit-history.js'), 'utf8');
const transactionCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'edit-transactions.js'), 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(historyCode, sandbox);
vm.runInContext(transactionCode, sandbox);
const EditHistory = sandbox.window.EditHistory;
const EditTransactions = sandbox.window.EditTransactions;

function setup() {
  const faults = {};
  const order = [];
  const replays = [];
  let value = 'before';
  const transactions = EditTransactions.create({
    history: EditHistory.create(4),
    capture() { order.push('capture'); return { value }; },
    restore(snapshot) { order.push('restore'); value = snapshot.value; if (faults.restore) throw Error('restore failed'); },
    rollback(snapshot) { order.push('rollback'); value = snapshot.value; },
    commit(options) { order.push(['commit', options]); if (faults.commit) throw Error('commit failed'); },
    replay(direction, label) { order.push('replay'); if (faults.replay) throw Error('replay failed'); replays.push([direction, label]); },
  });
  return {
    transactions,
    order,
    replays,
    getValue: () => value,
    setValue: next => { value = next; },
    faults,
  };
}

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (e) { failed++; console.error('FAIL', name, '->', e.message); }
}

test('有历史执行按 capture record action commit 顺序并透传 options', () => {
  const ctx = setup();
  const options = { label: 'mutate' };
  ctx.transactions.run('edit', () => { ctx.order.push('action'); ctx.setValue('after'); }, options);
  if (ctx.getValue() !== 'after' || !ctx.transactions.canUndo() || ctx.transactions.canRedo()) throw new Error('历史状态不一致');
  if (ctx.order[0] !== 'capture' || ctx.order[1] !== 'action') throw new Error('执行顺序不一致');
  if (!Array.isArray(ctx.order[2]) || ctx.order[2][0] !== 'commit' || ctx.order[2][1] !== options) throw new Error('commit options 未透传');
});

test('静默执行持有失败恢复快照但不创建历史', () => {
  const ctx = setup();
  const options = { label: 'silent', skipRefresh: true };
  ctx.transactions.runSilent(() => { ctx.order.push('action'); ctx.setValue('silent'); }, options);
  if (ctx.order.length !== 3 || ctx.order[0] !== 'capture' || ctx.order[1] !== 'action' || ctx.order[2][1] !== options) throw new Error('静默保护或 options 不一致');
  if (ctx.transactions.canUndo() || ctx.transactions.canRedo()) throw new Error('静默操作创建了历史');
});

test('undo redo 对称捕获、恢复并 replay 原标签', () => {
  const ctx = setup();
  ctx.transactions.run('edit', () => ctx.setValue('after'));
  ctx.order.length = 0;
  if (!ctx.transactions.undo()) throw new Error('undo 未执行');
  if (ctx.getValue() !== 'before' || ctx.order.join(',') !== 'capture,restore,replay') throw new Error('undo 顺序或恢复错误');
  if (ctx.replays[0][0] !== 'undo' || ctx.replays[0][1] !== 'edit') throw new Error('undo replay 参数错误');
  ctx.order.length = 0;
  if (!ctx.transactions.redo()) throw new Error('redo 未执行');
  if (ctx.getValue() !== 'after' || ctx.order.join(',') !== 'capture,restore,replay') throw new Error('redo 顺序或恢复错误');
  if (ctx.replays[1][0] !== 'redo' || ctx.replays[1][1] !== 'edit') throw new Error('redo replay 参数错误');
});

test('空 undo redo 不捕获、不恢复且返回 false', () => {
  const ctx = setup();
  if (ctx.transactions.undo() || ctx.transactions.redo()) throw new Error('空操作不应成功');
  if (ctx.order.length || ctx.replays.length) throw new Error('空操作产生副作用');
});

test('clear 同时清空 undo redo 并保持查询只读', () => {
  const ctx = setup();
  ctx.transactions.run('edit', () => ctx.setValue('after'));
  ctx.transactions.undo();
  if (!ctx.transactions.canRedo()) throw new Error('未建立 redo');
  ctx.transactions.clear();
  if (ctx.transactions.canUndo() || ctx.transactions.canRedo()) throw new Error('clear 未清空历史');
});

test('执行和提交失败恢复内容与原有 redo 分支', () => {
  for (const kind of ['action', 'commit', 'silent']) {
    const ctx = setup();
    ctx.transactions.run('one', () => ctx.setValue('one'));
    ctx.transactions.run('two', () => ctx.setValue('two'));
    ctx.transactions.undo();
    ctx.faults.commit = kind === 'commit';
    let threw = false;
    const action = () => { ctx.setValue('partial'); if (kind !== 'commit') throw Error('action failed'); };
    try { if (kind === 'silent') ctx.transactions.runSilent(action); else ctx.transactions.run('failed', action); } catch (_) { threw = true; }
    ctx.faults.commit = false;
    if (!threw || ctx.getValue() !== 'one' || !ctx.transactions.canUndo() || !ctx.transactions.canRedo()) throw Error('失败未恢复内容与历史');
    ctx.transactions.redo();
    if (ctx.getValue() !== 'two') throw Error('原 redo 内容丢失');
    ctx.transactions.undo(); ctx.transactions.undo();
    if (ctx.getValue() !== 'before') throw Error('失败新增历史或历史顺序改变');
  }
});

test('undo redo 的恢复和 replay 失败保持内容与双栈可重试', () => {
  for (const direction of ['undo', 'redo']) for (const fault of ['restore', 'replay']) {
    const ctx = setup(); ctx.transactions.run('one', () => ctx.setValue('one'));
    if (direction === 'redo') ctx.transactions.undo();
    const before = ctx.getValue(), u = ctx.transactions.canUndo(), r = ctx.transactions.canRedo();
    ctx.faults[fault] = true;
    let threw = false; try { ctx.transactions[direction](); } catch (_) { threw = true; }
    if (!threw || ctx.getValue() !== before || ctx.transactions.canUndo() !== u || ctx.transactions.canRedo() !== r) throw Error('replay/restore 失败污染双栈');
    ctx.faults[fault] = false; ctx.transactions[direction]();
    if (ctx.getValue() !== (direction === 'undo' ? 'before' : 'one')) throw Error('失败后不可重试');
  }
});

if (failed) {
  console.error('\n' + failed + ' test(s) failed');
  process.exit(1);
}
console.log('\nAll edit transaction tests passed.');
