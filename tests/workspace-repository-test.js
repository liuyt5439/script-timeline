/* 工作区 Repository 契约测试（纯 Node）
   运行：node tests/workspace-repository-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'workspace-repository.js'), 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const WorkspaceRepository = sandbox.window.WorkspaceRepository;

function setup(currentText, legacyText) {
  const writes = [];
  const persistence = {
    readWorkspaceText: () => currentText,
    readLegacyProjectText: () => legacyText,
    writeWorkspaceText: text => writes.push(text),
  };
  return { repository: WorkspaceRepository.create(persistence), persistence, writes };
}

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (e) { failed++; console.error('FAIL', name, '->', e.message); }
}

test('缺失的当前与旧版文本返回 null', () => {
  const { repository } = setup(null, '');
  if (repository.readWorkspace() !== null) throw new Error('缺失工作区被制造');
  if (repository.readLegacyProject() !== null) throw new Error('缺失旧项目被制造');
});

test('分别解析当前工作区与旧项目 JSON', () => {
  const { repository } = setup('{"version":2,"unknown":{"x":1}}', '{"version":1,"tracks":[],"blocks":[]}');
  const current = repository.readWorkspace();
  const legacy = repository.readLegacyProject();
  if (current.version !== 2 || current.unknown.x !== 1) throw new Error('当前工作区解析不一致');
  if (legacy.version !== 1 || !Array.isArray(legacy.tracks)) throw new Error('旧项目解析不一致');
});

test('解析异常原样透传', () => {
  const { repository } = setup('{', null);
  let error = null;
  try { repository.readWorkspace(); } catch (e) { error = e; }
  if (!error || error.name !== 'SyntaxError') throw new Error('无效 JSON 未透传 SyntaxError');
});

test('序列化和对象保存使用同一紧凑 JSON', () => {
  const { repository, writes } = setup(null, null);
  const workspace = { version: 2, projects: [{ id: 'p1' }], unknown: ['keep'] };
  const serialized = repository.serializeWorkspace(workspace);
  repository.saveWorkspace(workspace);
  if (serialized !== JSON.stringify(workspace)) throw new Error('序列化结果不一致');
  if (writes.length !== 1 || writes[0] !== serialized) throw new Error('对象保存结果不一致');
});

test('预序列化文本逐字写入且不重新解析', () => {
  const { repository, writes } = setup(null, null);
  const text = '{not-json-but-prevalidated';
  repository.writeSerializedWorkspace(text);
  if (writes.length !== 1 || writes[0] !== text) throw new Error('预序列化文本被改写');
});

test('介质读取与写入异常原样透传', () => {
  const readError = new Error('read failed');
  const writeError = new Error('write failed');
  const repository = WorkspaceRepository.create({
    readWorkspaceText() { throw readError; },
    readLegacyProjectText() { return null; },
    writeWorkspaceText() { throw writeError; },
  });
  let readSeen = null;
  let writeSeen = null;
  try { repository.readWorkspace(); } catch (e) { readSeen = e; }
  try { repository.saveWorkspace({}); } catch (e) { writeSeen = e; }
  if (readSeen !== readError) throw new Error('读取异常被吞掉或替换');
  if (writeSeen !== writeError) throw new Error('写入异常被吞掉或替换');
});

test('原文观察端口在解析之前保全损坏文本', () => {
  const raw = '{ broken';
  const repository = WorkspaceRepository.create({ readWorkspaceText: () => raw, readLegacyProjectText: () => raw });
  for (const method of ['readWorkspace', 'readLegacyProject']) {
    let observed, threw = false;
    try { repository[method](text => { observed = text; }); } catch (error) { threw = error.name === 'SyntaxError'; }
    if (!threw || observed !== raw) throw new Error('损坏原文未在解析前保全');
  }
});

if (failed) {
  console.error('\n' + failed + ' test(s) failed');
  process.exit(1);
}
console.log('\nAll workspace repository tests passed.');
