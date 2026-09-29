/* 时间轴只读查询契约测试（纯 Node）
   运行：node tests/timeline-queries-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'timeline-queries.js'), 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const TimelineQueries = sandbox.window.TimelineQueries;

function createProject(suffix) {
  return {
    timeline: { beats: [
      { id: 'beat-late' + suffix, pos: 4 },
      { id: 'beat-early' + suffix, pos: 1 },
    ] },
    tracks: [
      { id: 'track-scale' + suffix, timeScale: 2 },
      { id: 'track-default' + suffix, timeScale: 'bad' },
    ],
    blocks: [
      { id: 'block-late' + suffix, trackId: 'track-scale' + suffix, start: 2, end: 3, type: 'scene', tags: [' 共同 ', '次要'] },
      { id: 'block-early-long' + suffix, trackId: 'track-default' + suffix, start: 1, end: 2, type: 'event', tags: ['共同'] },
      { id: 'block-early-short' + suffix, trackId: 'missing', start: 1, end: 1.5, type: 'missing', color: '#123456', tags: ['空白', '  '] },
    ],
    links: [{ id: 'link' + suffix }],
  };
}

function setup() {
  const state = { project: createProject(''), trackTag: null };
  const types = {
    event: { color: '#event' },
    scene: { color: '#scene' },
  };
  const fallback = { color: '#fallback' };
  const queries = TimelineQueries.create({
    state,
    isNum: value => typeof value === 'number' && isFinite(value),
    typeById: id => types[id] || fallback,
  });
  return { state, queries };
}

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (error) { failed++; console.error('FAIL', name, '->', error.message); }
}

test('集合查询返回当前活动文件中的原引用', () => {
  const { state, queries } = setup();
  if (queries.beats() !== state.project.timeline.beats || queries.tracks() !== state.project.tracks) throw new Error('时间点或轨道集合被复制');
  if (queries.blocks() !== state.project.blocks || queries.links() !== state.project.links) throw new Error('事件块或连线集合被复制');
});

test('四类 ID 查询返回原对象且缺失时返回 null', () => {
  const { state, queries } = setup();
  if (queries.trackOf('track-scale') !== state.project.tracks[0]) throw new Error('轨道查询错误');
  if (queries.blockById('block-late') !== state.project.blocks[0]) throw new Error('事件块查询错误');
  if (queries.beatById('beat-early') !== state.project.timeline.beats[1]) throw new Error('时间点查询错误');
  if (queries.linkById('link') !== state.project.links[0]) throw new Error('连线查询错误');
  if (queries.trackOf('missing') !== null || queries.blockById('missing') !== null || queries.beatById('missing') !== null || queries.linkById('missing') !== null) throw new Error('缺失查询未返回 null');
});

test('范围同时考虑最后时间点与轨道时间比例', () => {
  const { state, queries } = setup();
  if (queries.lastBeatPos() !== 4) throw new Error('最后时间点位置错误');
  if (queries.maxBlockEnd() !== 6 || queries.timelineExtent() !== 6) throw new Error('轨道比例范围错误');
  state.project.timeline.beats = [];
  state.project.blocks = [];
  if (queries.lastBeatPos() !== 1 || queries.maxBlockEnd() !== 0 || queries.timelineExtent() !== 1) throw new Error('空时间轴范围错误');
});

test('事件块与时间点排序返回新数组且不改原顺序', () => {
  const { state, queries } = setup();
  const blockOrder = state.project.blocks.map(item => item.id).join(',');
  const beatOrder = state.project.timeline.beats.map(item => item.id).join(',');
  if (queries.sortedBlocks().map(item => item.id).join(',') !== 'block-early-short,block-early-long,block-late') throw new Error('事件块排序错误');
  if (queries.sortedBeats().map(item => item.id).join(',') !== 'beat-early,beat-late') throw new Error('时间点排序错误');
  if (state.project.blocks.map(item => item.id).join(',') !== blockOrder || state.project.timeline.beats.map(item => item.id).join(',') !== beatOrder) throw new Error('排序改写了原数组');
});

test('标签匹配、计数排序与会话过滤保持现有规则', () => {
  const { state, queries } = setup();
  if (!queries.blockHasTag(state.project.blocks[0], '共同') || queries.blockHasTag(state.project.blocks[0], '不存在')) throw new Error('标签匹配错误');
  const tags = JSON.stringify(queries.allTags());
  if (tags !== JSON.stringify([{ name: '共同', count: 2 }, { name: '次要', count: 1 }, { name: '空白', count: 1 }])) throw new Error('标签统计或排序错误: ' + tags);
  if (queries.filteredBlocks() !== state.project.blocks) throw new Error('无过滤时未返回原集合');
  state.trackTag = '共同';
  if (queries.filteredBlocks().map(item => item.id).join(',') !== 'block-late,block-early-long') throw new Error('标签过滤错误');
});

test('事件块颜色优先显式值并保留类型回退', () => {
  const { state, queries } = setup();
  if (queries.blockColor(state.project.blocks[0]) !== '#scene') throw new Error('类型颜色错误');
  if (queries.blockColor(state.project.blocks[2]) !== '#123456') throw new Error('显式颜色未优先');
  delete state.project.blocks[2].color;
  if (queries.blockColor(state.project.blocks[2]) !== '#fallback') throw new Error('未知类型未回退');
});

test('查询实例实时跟随活动文件与会话状态', () => {
  const { state, queries } = setup();
  const next = createProject('-next');
  state.project = next;
  state.trackTag = '共同';
  if (queries.beats() !== next.timeline.beats || queries.blockById('block-late-next') !== next.blocks[0]) throw new Error('活动文件切换后仍读取旧对象');
  if (queries.filteredBlocks().map(item => item.id).join(',') !== 'block-late-next,block-early-long-next') throw new Error('活动文件切换后的过滤错误');
});

if (failed) {
  console.error('\n' + failed + ' test(s) failed');
  process.exit(1);
}
console.log('\nAll timeline query tests passed.');
