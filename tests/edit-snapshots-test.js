/* 作品编辑快照端口契约测试（纯 Node）
   运行：node tests/edit-snapshots-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'edit-snapshots.js'), 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const EditSnapshots = sandbox.window.EditSnapshots;

function setup() {
  const calls = [];
  const snapshots = EditSnapshots.create({
    normalizeFile(value) { calls.push('file'); value.fileNormalized = true; return value; },
    normalizeLibrary(value) { calls.push('library'); value.libraryNormalized = true; return value; },
    normalizeOutline(value) { calls.push('outline'); value.outlineNormalized = true; return value; },
    now: () => '2026-09-12T12:00:00.000Z',
  });
  return { snapshots, calls };
}

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (e) { failed++; console.error('FAIL', name, '->', e.message); }
}

test('捕获深拷贝文件、资料库、大纲及未知和布局字段', () => {
  const { snapshots } = setup();
  const file = { id: 'f1', meta: { updatedAt: 'old' }, unknown: { x: 1 }, tracks: [{ laneH: 81 }], links: [{ path: [{ x: 2, y: 3 }] }] };
  const project = { library: { entries: [{ id: 'e1' }] }, outline: { nodes: [{ id: 'o1' }] } };
  const captured = snapshots.capture(file, project);
  file.unknown.x = 9;
  file.tracks[0].laneH = 20;
  project.library.entries[0].id = 'changed';
  if (captured.file.unknown.x !== 1 || captured.file.tracks[0].laneH !== 81) throw new Error('文件快照发生别名污染');
  if (captured.lib.entries[0].id !== 'e1' || captured.outline.nodes[0].id !== 'o1') throw new Error('项目快照发生别名污染');
  if (captured.file.links[0].path[0].x !== 2) throw new Error('手工折点未捕获');
});

test('无项目时仍捕获文件并记录 null 项目域', () => {
  const { snapshots } = setup();
  const captured = snapshots.capture({ id: 'f1' }, null);
  if (captured.file.id !== 'f1' || captured.lib !== null || captured.outline !== null) throw new Error('无项目捕获不一致');
});

test('恢复保持文件对象身份并规范化三个作品域', () => {
  const { snapshots, calls } = setup();
  const file = { id: 'f1', meta: { updatedAt: 'before' }, retained: true };
  const sameFile = file;
  const project = { library: { entries: [] }, outline: { nodes: [] } };
  const snapshot = {
    file: { id: 'f1', meta: { updatedAt: 'captured' }, body: 'restored', unknown: { keep: true } },
    lib: { entries: [{ id: 'e1' }] },
    outline: { nodes: [{ id: 'o1' }] },
  };
  if (!snapshots.restore(file, project, snapshot)) throw new Error('恢复未报告成功');
  if (file !== sameFile || file.body !== 'restored' || !file.unknown.keep || !file.fileNormalized) throw new Error('文件就地恢复失败');
  if (!project.library.libraryNormalized || !project.outline.outlineNormalized) throw new Error('项目域规范化失败');
  if (calls.join(',') !== 'file,library,outline') throw new Error('规范化顺序不一致');
  if (file.meta.updatedAt !== '2026-09-12T12:00:00.000Z') throw new Error('恢复时间戳不一致');
});

test('部分快照只恢复存在的域并仍刷新文件时间戳', () => {
  const { snapshots, calls } = setup();
  const file = { meta: { updatedAt: 'before' }, value: 1 };
  const project = { library: { keep: true }, outline: { keep: true } };
  snapshots.restore(file, project, { lib: { entries: [] } });
  if (file.value !== 1 || file.meta.updatedAt !== '2026-09-12T12:00:00.000Z') throw new Error('部分恢复文件状态错误');
  if (!project.library.libraryNormalized || !project.outline.keep) throw new Error('部分恢复项目域错误');
  if (calls.join(',') !== 'library') throw new Error('不应规范化缺失域');
});

test('空值快照不修改任何对象且不调用 normalizer', () => {
  const { snapshots, calls } = setup();
  const file = { meta: { updatedAt: 'before' }, value: 1 };
  const project = { library: { keep: true }, outline: { keep: true } };
  if (snapshots.restore(file, project, null) !== false) throw new Error('空快照返回值错误');
  if (file.meta.updatedAt !== 'before' || calls.length) throw new Error('空快照产生副作用');
});

test('完整恢复移除新增根字段、恢复删除字段并保持未知字段和历史快照', () => {
  const { snapshots } = setup();
  const file = { id: 'f1', meta: {}, removed: 'restore', unknown: { keep: 1 } };
  const project = { library: {}, outline: {} };
  const saved = snapshots.capture(file, project), raw = JSON.stringify(saved);
  delete file.removed; file.added = true; file.unknown.keep = 9;
  snapshots.restore(file, project, saved);
  if ('added' in file || file.removed !== 'restore' || file.unknown.keep !== 1 || JSON.stringify(saved) !== raw) throw Error('字段集合或历史快照失真');
});

test('后续 normalizer 失败不会部分恢复文件或污染快照', () => {
  const snapshots = EditSnapshots.create({ normalizeFile: value => { value.normalized = true; return value; }, normalizeLibrary() { throw Error('injected'); }, normalizeOutline: value => value });
  const file = { id: 'before', meta: {}, unknown: 1 }, project = { library: { before: true }, outline: {} };
  const saved = { file: { id: 'after', meta: {} }, lib: { after: true } }, before = JSON.stringify({ file, project }), raw = JSON.stringify(saved);
  let threw = false; try { snapshots.restore(file, project, saved); } catch (_) { threw = true; }
  if (!threw || JSON.stringify({ file, project }) !== before || JSON.stringify(saved) !== raw) throw Error('部分恢复或快照污染');
});

test('精确失败恢复不规范化或刷新时间戳且保留文件身份', () => {
  const { snapshots, calls } = setup();
  const file = { id: 'f1', meta: { updatedAt: 'original' }, unknown: true }, same = file;
  const project = { library: {}, outline: {} }, saved = snapshots.capture(file, project);
  file.meta.updatedAt = 'partial'; file.newField = true;
  snapshots.restoreExact(file, project, saved);
  if (file !== same || file.meta.updatedAt !== 'original' || 'newField' in file || calls.length) throw Error('失败恢复不是原状');
});

if (failed) {
  console.error('\n' + failed + ' test(s) failed');
  process.exit(1);
}
console.log('\nAll edit snapshot tests passed.');
