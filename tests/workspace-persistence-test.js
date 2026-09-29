/* 工作区持久化介质适配器契约测试（纯 Node）
   运行：node tests/workspace-persistence-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'workspace-persistence.js'), 'utf8');

function load(initial) {
  const data = new Map(Object.entries(initial || {}));
  const writes = [];
  const storage = {
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { writes.push([key, value]); data.set(key, value); },
  };
  const sandbox = { window: { localStorage: storage } };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return { adapter: sandbox.window.WorkspacePersistence, storage, data, writes };
}

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (e) { failed++; console.error('FAIL', name, '->', e.message); }
}

test('稳定键保持现有工作区与旧项目名称', () => {
  const { adapter } = load();
  if (adapter.WORKSPACE_KEY !== 'script-timeline-workspace-v2') throw new Error('工作区键漂移');
  if (adapter.LEGACY_PROJECT_KEY !== 'script-timeline-project-v1') throw new Error('旧项目键漂移');
});

test('分别读取当前工作区与旧项目原始文本', () => {
  const current = '{"version":2}';
  const legacy = '{"version":1}';
  const { adapter } = load({
    'script-timeline-workspace-v2': current,
    'script-timeline-project-v1': legacy,
  });
  if (adapter.readWorkspaceText() !== current) throw new Error('当前工作区文本不一致');
  if (adapter.readLegacyProjectText() !== legacy) throw new Error('旧项目文本不一致');
});

test('缺失键返回存储介质的 null', () => {
  const { adapter } = load();
  if (adapter.readWorkspaceText() !== null) throw new Error('缺失工作区不应被制造');
  if (adapter.readLegacyProjectText() !== null) throw new Error('缺失旧项目不应被制造');
});

test('写入只使用当前工作区键并逐字保留文本', () => {
  const text = '{not-json-but-exact-text';
  const { adapter, writes, data } = load();
  adapter.writeWorkspaceText(text);
  if (writes.length !== 1) throw new Error('写入次数不是一次');
  if (writes[0][0] !== adapter.WORKSPACE_KEY || writes[0][1] !== text) throw new Error('写入键或文本被改写');
  if (data.has(adapter.LEGACY_PROJECT_KEY)) throw new Error('不应写入旧项目键');
});

test('读取与写入异常原样透传给调用者', () => {
  const readError = new Error('read failed');
  const writeError = new Error('write failed');
  const storage = {
    getItem() { throw readError; },
    setItem() { throw writeError; },
  };
  const sandbox = { window: { localStorage: storage } };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const adapter = sandbox.window.WorkspacePersistence;
  let readSeen = null;
  let writeSeen = null;
  try { adapter.readWorkspaceText(); } catch (e) { readSeen = e; }
  try { adapter.writeWorkspaceText('{}'); } catch (e) { writeSeen = e; }
  if (readSeen !== readError) throw new Error('读取异常被吞掉或替换');
  if (writeSeen !== writeError) throw new Error('写入异常被吞掉或替换');
});

if (failed) {
  console.error('\n' + failed + ' test(s) failed');
  process.exit(1);
}
console.log('\nAll workspace persistence tests passed.');
