/* 编辑会话与选择状态契约测试（纯 Node）
   运行：node tests/editor-session-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'editor-session.js'), 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const EditorSession = sandbox.window.EditorSession;

function setup() {
  const events = [];
  const state = Object.assign({
    workspace: null,
    project: {
      blocks: [{ id: 'b1' }, { id: 'b2' }],
      timeline: { beats: [{ id: 't1' }, { id: 't2' }] },
    },
  }, EditorSession.createState());
  return { state, events, session: EditorSession.create({ state, emit: (...args) => events.push(args) }) };
}

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (e) { failed++; console.error('FAIL', name, '->', e.message); }
}

test('默认值保持现有会话状态并创建独立集合', () => {
  const first = EditorSession.createState();
  const second = EditorSession.createState();
  if (first.selection !== null || first.playhead !== null || first.focusTrack !== null || first.linkFrom !== null) throw new Error('临时定位默认值错误');
  if (first.layout !== 'h' || first.linkedMode !== true || first.beatMode !== 'ripple' || first.multiSelectMode !== false) throw new Error('模式默认值错误');
  first.blockSet.add('b1');
  if (second.blockSet.has('b1') || first.blockSet === second.blockSet || first.beatSet === second.beatSet) throw new Error('会话集合发生共享');
});

test('事件块 additive 切换并回退到集合最后一项', () => {
  const { state, events, session } = setup();
  const first = { type: 'block', id: 'b1' };
  const second = { type: 'block', id: 'b2' };
  session.select(first);
  session.select(second, { additive: true });
  if (session.selectedBlockIds().join(',') !== 'b1,b2' || state.selection !== second) throw new Error('additive 加入失败');
  session.select(second, { additive: true });
  if (state.selection.type !== 'block' || state.selection.id !== 'b1' || session.selectedBlockIds().join(',') !== 'b1') throw new Error('additive 取消回退失败');
  if (events.length !== 3 || events[2][0] !== 'selection' || events[2][1] !== second) throw new Error('selection 事件参数漂移');
});

test('beat 集合独立保留且非内容选择清空两个集合', () => {
  const { state, session } = setup();
  session.select({ type: 'block', id: 'b1' });
  session.select({ type: 'beat', id: 't1' });
  if (!state.blockSet.has('b1') || !state.beatSet.has('t1')) throw new Error('跨类型集合被意外清理');
  session.select({ type: 'link', id: 'l1' });
  if (state.blockSet.size || state.beatSet.size || state.selection.type !== 'link') throw new Error('非内容选择清理失败');
});

test('选择查询去重并过滤作品中不存在的 id', () => {
  const { state, session } = setup();
  state.blockSet.add('b1');
  state.blockSet.add('missing');
  state.selection = { type: 'block', id: 'b1' };
  if (session.selectedBlockIds().join(',') !== 'b1,missing') throw new Error('事件块 id 去重失败');
  if (session.selectedBlocks().map(item => item.id).join(',') !== 'b1' || session.selectedBlock().id !== 'b1') throw new Error('事件块查询过滤失败');
  state.beatSet.add('t2');
  state.beatSet.add('missing');
  state.selection = { type: 'beat', id: 't1' };
  if (session.selectedBeats().map(item => item.id).join(',') !== 't2,t1') throw new Error('时间点查询过滤失败');
});

test('布局和 beat 模式规范化并保持 linkedMode 联动', () => {
  const { state, events, session } = setup();
  session.setLayout('v');
  if (state.layout !== 'v') throw new Error('纵向设置失败');
  session.setLayout('bad');
  if (state.layout !== 'h') throw new Error('非法布局未回落');
  session.setLinkedMode(false);
  if (state.linkedMode || state.beatMode !== 'independent') throw new Error('linkedMode=false 联动失败');
  session.setBeatMode('linked');
  if (!state.linkedMode || state.beatMode !== 'linked') throw new Error('beatMode=linked 联动失败');
  session.setBeatMode('bad');
  if (state.linkedMode || state.beatMode !== 'ripple') throw new Error('非法 beatMode 未回落');
  session.cycleBeatMode();
  if (state.beatMode !== 'linked' || !state.linkedMode) throw new Error('beatMode 循环失败');
  if (events.some(event => event[0] !== 'change')) throw new Error('模式事件名称漂移');
});

test('关闭多选仅保留当前主事件块', () => {
  const { state, session } = setup();
  state.multiSelectMode = true;
  state.blockSet.add('b1');
  state.blockSet.add('b2');
  state.selection = { type: 'block', id: 'b2' };
  session.setMultiSelectMode(false);
  if (state.multiSelectMode || state.blockSet.size !== 1 || !state.blockSet.has('b2')) throw new Error('关闭多选保留规则错误');
});

test('临时写入口与两类生命周期重置保持原范围', () => {
  const { state, session } = setup();
  state.blockSet.add('b1');
  state.beatSet.add('t1');
  state.beatMode = 'independent';
  state.multiSelectMode = true;
  session.setPlayhead(3);
  session.setLinkFrom('b1');
  session.setFocusTrack('track-1');
  session.toggleFocusTrack('track-1');
  if (state.focusTrack !== null) throw new Error('焦点切换失败');
  session.setTrackTag('tag');
  session.setLayout('v');
  session.resetForLoad();
  if (state.trackTag !== null || state.focusTrack !== null || state.layout !== 'h') throw new Error('加载重置字段错误');
  if (state.playhead !== 3 || state.linkFrom !== 'b1' || state.beatMode !== 'independent') throw new Error('加载重置范围扩大');
  state.selection = { type: 'block', id: 'b1' };
  state.trackTag = 'tag';
  state.focusTrack = 'track-2';
  session.resetForFileSwitch();
  if (state.trackTag !== null || state.focusTrack !== null || state.playhead !== null || state.selection !== null) throw new Error('文件切换重置字段错误');
  if (state.linkFrom !== 'b1' || state.blockSet.size !== 1 || state.beatSet.size !== 1 || !state.multiSelectMode) throw new Error('文件切换重置范围扩大');
});

if (failed) {
  console.error('\n' + failed + ' test(s) failed');
  process.exit(1);
}
console.log('\nAll editor session tests passed.');
