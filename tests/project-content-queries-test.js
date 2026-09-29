/* 项目内容只读索引契约测试（纯 Node）
   运行：node tests/project-content-queries-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'project-content-queries.js'), 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const ProjectContentQueries = sandbox.window.ProjectContentQueries;

function project(suffix) {
  const needle = 'Needle' + suffix;
  return {
    id: 'project' + suffix,
    library: {
      categories: [{ id: 'cat' + suffix, name: '角色', icon: 'C' }],
      entries: [
        { id: 'entry' + suffix, categoryId: 'cat' + suffix, name: needle, summary: '', tags: [], fields: [], html: '' },
        { id: 'entry-fields' + suffix, categoryId: 'missing', name: 'Other', summary: 'summary-hit', tags: ['tag-hit'], fields: [{ label: 'field-label', value: 'field-value' }], html: '<b>html-hit</b>' },
      ],
    },
    files: [
      {
        id: 'file-a' + suffix,
        name: 'Timeline',
        tags: [' common ', 'alpha', '  '],
        blocks: [
          { id: 'block-a' + suffix, title: needle, html: '', tags: [], note: '' },
          { id: 'block-fields' + suffix, title: '', html: '<p>block-html</p>', tags: ['block-tag'], note: 'block-note' },
        ],
        document: { html: '<h1>' + needle + '</h1>' },
        notes: [{ id: 'note' + suffix, html: '<p>' + needle + '</p>' }],
      },
      {
        id: 'file-b' + suffix,
        name: 'Escape ' + needle,
        tags: ['common', 'beta'],
        blocks: [{ id: 'block-b' + suffix, title: needle, html: '', tags: [], note: '' }],
        notes: [],
        escape: { meta: { title: 'Puzzle', room: 'Room' }, payload: needle },
      },
    ],
  };
}

function setup() {
  let active = project('');
  const queries = ProjectContentQueries.create({
    getActiveProject: () => active,
    stripHtml: html => String(html || '').replace(/<[^>]*>/g, ''),
  });
  return { queries, active: () => active, setActive: value => { active = value; } };
}

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (error) { failed++; console.error('FAIL', name, '->', error.message); }
}

test('空活动项目返回稳定空查询形状', () => {
  const queries = ProjectContentQueries.create({ getActiveProject: () => null, stripHtml: value => value });
  if (queries.library() !== null || queries.categoryById('x') !== null || queries.entryById('x') !== null) throw new Error('空项目制造了资料对象');
  if (queries.allFileTags().length) throw new Error('空项目制造了文件标签');
  const result = queries.searchProject('x');
  if (Object.keys(result).join(',') !== 'entries,blocks,documents,notes,escapes') throw new Error('空搜索形状漂移');
  if (Object.values(result).some(items => items.length)) throw new Error('空项目搜索制造了结果');
});

test('文件标签 trim、计数与同数排序保持现有规则', () => {
  const { queries } = setup();
  const tags = JSON.stringify(queries.allFileTags());
  const expected = JSON.stringify([{ name: 'common', count: 2 }, { name: 'alpha', count: 1 }, { name: 'beta', count: 1 }]);
  if (tags !== expected) throw new Error('文件标签统计错误: ' + tags);
});

test('资料库、分类、条目与分类回退保持原引用和形状', () => {
  const { queries, active } = setup();
  const library = active().library;
  if (queries.library() !== library || queries.categoryById('cat') !== library.categories[0] || queries.entryById('entry') !== library.entries[0]) throw new Error('资料查询未返回原对象');
  if (queries.categoryById('missing') !== null || queries.entryById('missing') !== null) throw new Error('缺失资料未返回 null');
  if (queries.entryCategory(library.entries[0]) !== library.categories[0]) throw new Error('条目分类未返回原对象');
  const fallback = queries.entryCategory(library.entries[1]);
  if (fallback.id !== null || fallback.name !== '未分类' || fallback.icon !== '🗂️') throw new Error('未分类回退形状错误');
});

test('trim 和大小写查询命中五类结果并保留遍历顺序', () => {
  const { queries, active } = setup();
  const result = queries.searchProject('  nEeDlE  ');
  if (result.entries.length !== 1 || result.entries[0] !== active().library.entries[0]) throw new Error('资料条目结果错误');
  if (result.blocks.map(item => item.block.id).join(',') !== 'block-a,block-b') throw new Error('事件块遍历顺序错误');
  if (result.blocks[0].file !== active().files[0] || result.blocks[0].block !== active().files[0].blocks[0]) throw new Error('事件块结果未保留原引用');
  if (result.documents.length !== 1 || result.documents[0].file !== active().files[0]) throw new Error('正文结果错误');
  if (result.notes.length !== 1 || result.notes[0].note !== active().files[0].notes[0]) throw new Error('便签结果错误');
  if (result.escapes.length !== 1 || result.escapes[0].file !== active().files[1]) throw new Error('escape 结果错误');
});

test('资料和事件块全部既有字段继续参与匹配', () => {
  const { queries } = setup();
  ['summary-hit', 'tag-hit', 'field-label', 'field-value', 'html-hit'].forEach(query => {
    if (queries.searchProject(query).entries.map(item => item.id).join(',') !== 'entry-fields') throw new Error('资料字段未命中: ' + query);
  });
  ['block-html', 'block-tag', 'block-note'].forEach(query => {
    if (queries.searchProject(query).blocks.map(item => item.block.id).join(',') !== 'block-fields') throw new Error('事件块字段未命中: ' + query);
  });
  ['escape needle', 'puzzle', 'room'].forEach(query => {
    if (queries.searchProject(query).escapes.length !== 1) throw new Error('escape 字段未命中: ' + query);
  });
});

test('空白查询返回全空且每次结果互不共享', () => {
  const { queries } = setup();
  const first = queries.searchProject('');
  const second = queries.searchProject('   ');
  first.entries.push({});
  if (second.entries.length || second.blocks.length || second.documents.length || second.notes.length || second.escapes.length) throw new Error('空搜索结果发生共享');
});

test('查询实例实时跟随活动项目切换', () => {
  const { queries, setActive } = setup();
  const next = project('-next');
  setActive(next);
  if (queries.library() !== next.library || queries.entryById('entry-next') !== next.library.entries[0]) throw new Error('活动项目切换后仍读取旧资料库');
  if (queries.searchProject('needle-next').blocks.map(item => item.block.id).join(',') !== 'block-a-next,block-b-next') throw new Error('活动项目切换后搜索错误');
});

if (failed) {
  console.error('\n' + failed + ' test(s) failed');
  process.exit(1);
}
console.log('\nAll project content query tests passed.');
