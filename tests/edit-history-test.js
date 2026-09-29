/* 编辑历史栈内核契约测试（纯 Node）
   运行：node tests/edit-history-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'edit-history.js'), 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const EditHistory = sandbox.window.EditHistory;

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (e) { failed++; console.error('FAIL', name, '->', e.message); }
}

test('新历史为空且空 undo redo 不制造条目', () => {
  const history = EditHistory.create(3);
  if (history.canUndo() || history.canRedo()) throw new Error('新历史不为空');
  if (history.undo({ now: 1 }) !== null || history.redo({ now: 2 }) !== null) throw new Error('空操作返回了条目');
  if (history.canUndo() || history.canRedo()) throw new Error('空操作制造了历史');
});

test('记录后可 undo 并把当前数据送入 redo', () => {
  const history = EditHistory.create(3);
  const before = { value: 'before' };
  const current = { value: 'current' };
  history.record('edit', before);
  const entry = history.undo(current);
  if (!entry || entry.label !== 'edit' || entry.data !== before) throw new Error('undo 条目不一致');
  if (history.canUndo() || !history.canRedo()) throw new Error('undo 栈状态不一致');
  const redoEntry = history.redo(before);
  if (!redoEntry || redoEntry.label !== 'edit' || redoEntry.data !== current) throw new Error('redo 条目不一致');
  if (!history.canUndo() || history.canRedo()) throw new Error('redo 栈状态不一致');
});

test('新记录清空 redo 分支', () => {
  const history = EditHistory.create(3);
  history.record('one', { value: 1 });
  history.undo({ value: 2 });
  if (!history.canRedo()) throw new Error('未建立 redo 分支');
  history.record('replacement', { value: 3 });
  if (!history.canUndo() || history.canRedo()) throw new Error('新记录未清空 redo');
});

test('容量只保留最新条目', () => {
  const history = EditHistory.create(2);
  history.record('one', 1);
  history.record('two', 2);
  history.record('three', 3);
  const latest = history.undo(4);
  const previous = history.undo(3);
  if (!latest || latest.label !== 'three' || !previous || previous.label !== 'two') throw new Error('容量顺序不一致');
  if (history.undo(2) !== null) throw new Error('最旧条目未被淘汰');
});

test('clear 同时清空 undo 和 redo', () => {
  const history = EditHistory.create(3);
  history.record('one', 1);
  history.record('two', 2);
  history.undo(3);
  history.clear();
  if (history.canUndo() || history.canRedo()) throw new Error('clear 后仍有历史');
});

test('历史检查点恢复容量淘汰和 redo 分支且副本不随栈变化', () => {
  const history = EditHistory.create(2);
  history.record('one', 1); history.record('two', 2);
  history.undo(3);
  const saved = history.checkpoint();
  history.record('failed', 9); history.record('overflow', 10); history.clear();
  history.restoreCheckpoint(saved);
  if (history.redo(2).label !== 'two' || history.undo(3).data !== 2 || history.undo(2).data !== 1) throw Error('检查点未恢复完整原始历史');
  if (saved.undo.length !== 1 || saved.redo.length !== 1) throw Error('检查点数组被历史操作污染');
});

if (failed) {
  console.error('\n' + failed + ' test(s) failed');
  process.exit(1);
}
console.log('\nAll edit history tests passed.');
