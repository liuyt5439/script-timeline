/* 大纲层级只读查询契约测试（纯 Node）
   运行：node tests/outline-queries-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'outline-queries.js'), 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const OutlineQueries = sandbox.window.OutlineQueries;

const types = [
  { id: 'premise', name: '前提' },
  { id: 'act', name: '幕' },
  { id: 'chapter', name: '章节' },
  { id: 'beat', name: '节拍' },
];
const colors = ['#default', '#other'];

function project(suffix) {
  return {
    id: 'project' + suffix,
    outline: {
      nodes: [
        { id: 'root-b' + suffix, parent: null, type: 'premise', sort: 0, color: '' },
        { id: 'root-a' + suffix, parent: '', type: 'act', sort: 0, color: '#act' },
        { id: 'child-late' + suffix, parent: 'root-a' + suffix, type: 'chapter', sort: 4, color: '' },
        { id: 'child-early' + suffix, parent: 'root-a' + suffix, type: 'chapter', sort: 1, color: '' },
        { id: 'grandchild' + suffix, parent: 'child-early' + suffix, type: 'beat', sort: 0, color: '' },
        { id: 'cycle-a' + suffix, parent: 'cycle-b' + suffix, type: 'beat', sort: 0, color: '' },
        { id: 'cycle-b' + suffix, parent: 'cycle-a' + suffix, type: 'beat', sort: 0, color: '' },
      ],
    },
  };
}

function setup() {
  let active = project('');
  const queries = OutlineQueries.create({ getActiveProject: () => active, types, colors });
  return { queries, active: () => active, setActive: value => { active = value; } };
}

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (error) { failed++; console.error('FAIL', name, '->', error.message); }
}

test('空活动项目返回 null 大纲、null 节点与空层级', () => {
  const queries = OutlineQueries.create({ getActiveProject: () => null, types, colors });
  if (queries.outline() !== null || queries.nodeById('x') !== null) throw new Error('空项目查询制造了对象');
  if (queries.children(null).length || queries.top().length || queries.nextSort(null) !== 0) throw new Error('空项目层级回退错误');
});

test('大纲与节点查询返回活动项目中的原引用', () => {
  const { queries, active } = setup();
  if (queries.outline() !== active().outline) throw new Error('大纲对象被复制或替换');
  if (queries.nodeById('child-early') !== active().outline.nodes[3]) throw new Error('节点查询未返回原对象');
  if (queries.nodeById('missing') !== null) throw new Error('缺失节点未返回 null');
});

test('父子与顶层查询稳定排序且不改原数组', () => {
  const { queries, active } = setup();
  const before = active().outline.nodes.map(node => node.id).join(',');
  const children = queries.children('root-a').map(node => node.id).join(',');
  const top = queries.top().map(node => node.id).join(',');
  if (children !== 'child-early,child-late') throw new Error('子节点排序错误: ' + children);
  if (top !== 'root-a,root-b') throw new Error('顶层 null/空 parent 或同序 ID 排序错误: ' + top);
  if (active().outline.nodes.map(node => node.id).join(',') !== before) throw new Error('层级查询改写了原数组');
});

test('类型查询与下一层类型保持现有回退和末级规则', () => {
  const { queries } = setup();
  if (queries.typeById('act') !== types[1] || queries.typeById('missing') !== types[2]) throw new Error('类型对象或未知回退错误');
  const result = [
    queries.childTypes('premise')[0],
    queries.childTypes('act')[0],
    queries.childTypes('chapter')[0],
    queries.childTypes('beat')[0],
    queries.childTypes('missing')[0],
  ].join(',');
  if (result !== 'act,chapter,beat,beat,chapter') throw new Error('子类型规则错误: ' + result);
});

test('颜色优先节点显式值并沿父链继承', () => {
  const { queries } = setup();
  if (queries.effectiveColor(queries.nodeById('root-a')) !== '#act') throw new Error('显式颜色错误');
  if (queries.effectiveColor(queries.nodeById('grandchild')) !== '#act') throw new Error('祖先颜色未继承');
  if (queries.effectiveColor(queries.nodeById('root-b')) !== '#default' || queries.effectiveColor(null) !== '#default') throw new Error('缺失颜色回退错误');
});

test('颜色继承遇循环时终止并回退默认色', () => {
  const { queries } = setup();
  if (queries.effectiveColor(queries.nodeById('cycle-a')) !== '#default') throw new Error('循环链未回退默认色');
});

test('下一排序号按同父级最大 sort 递增', () => {
  const { queries } = setup();
  if (queries.nextSort('root-a') !== 5) throw new Error('子节点下一排序号错误');
  if (queries.nextSort('child-late') !== 0) throw new Error('空子树下一排序号错误');
});

test('查询实例实时跟随活动项目切换', () => {
  const { queries, setActive } = setup();
  const next = project('-next');
  setActive(next);
  if (queries.outline() !== next.outline || queries.nodeById('root-a-next') !== next.outline.nodes[1]) throw new Error('活动项目切换后仍读取旧大纲');
  if (queries.top().map(node => node.id).join(',') !== 'root-a-next,root-b-next') throw new Error('新项目顶层查询错误');
});

if (failed) {
  console.error('\n' + failed + ' test(s) failed');
  process.exit(1);
}
console.log('\nAll outline query tests passed.');
