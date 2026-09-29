/* 工作区激活与文件切换契约测试（纯 Node）
   运行：node tests/workspace-navigation-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'workspace-navigation.js'), 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const WorkspaceNavigation = sandbox.window.WorkspaceNavigation;

function file(id, engine) {
  return { id, engine };
}

function workspace(activeProjectId, activeFileId) {
  return {
    activeProjectId,
    activeFileId,
    projects: [
      { id: 'p1', files: [file('f1'), file('f1b')] },
      { id: 'p2', files: [file('f2', 'escape'), file('f2b')] },
    ],
  };
}

function setup(options) {
  const calls = [];
  const state = { workspace: options && options.workspace || null, project: options && options.project || null };
  let baselineProjectId = options && options.baselineProjectId || null;
  const navigation = WorkspaceNavigation.create({
    state,
    prepareProject: options && options.prepareProject,
    normalizeWorkspace(value) {
      calls.push(['normalize', value]);
      return value;
    },
    clearTransactions() { calls.push(['clear']); },
    resetEditorSession() { calls.push(['resetEditor']); },
    setProject(value) {
      calls.push(['setProject', value]);
      state.project = value;
    },
    resetSessionBaseline() {
      calls.push(['resetBaseline']);
      baselineProjectId = state.workspace.activeProjectId;
    },
    getSessionProjectId() { return baselineProjectId; },
    emit(...args) { calls.push(['emit', ...args]); },
  });
  return { state, calls, navigation, baselineProjectId: () => baselineProjectId };
}

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (error) { failed++; console.error('FAIL', name, '->', error.message); }
}

test('活动对象查询保留原引用并按首项目回退', () => {
  const current = workspace('missing', 'missing');
  const { state, navigation } = setup({ workspace: current, project: current.projects[1].files[0] });
  if (navigation.workspace() !== current) throw new Error('工作区查询复制或替换了对象');
  if (navigation.activeProject() !== current.projects[0]) throw new Error('失效活动项目未回退到首项目');
  if (navigation.activeFile() !== state.project) throw new Error('活动文件未返回 state.project 原引用');
  state.workspace = null;
  if (navigation.activeProject() !== null) throw new Error('空工作区未返回 null 项目');
});

test('引擎只在显式 escape 时切换否则回退 timeline', () => {
  const { navigation } = setup();
  if (navigation.engineOf(file('f', 'escape')) !== 'escape') throw new Error('escape 判别错误');
  if (navigation.engineOf(file('f', 'other')) !== 'timeline' || navigation.engineOf(null) !== 'timeline') throw new Error('timeline 回退错误');
});

test('装载工作区修正活动 ID 并保持生命周期顺序', () => {
  const candidate = workspace('missing', 'missing');
  const { state, calls, navigation, baselineProjectId } = setup();
  navigation.setWorkspace(candidate);
  if (state.workspace !== candidate || state.workspace.activeProjectId !== 'p1' || state.workspace.activeFileId !== 'f1') throw new Error('工作区活动 ID 修正错误');
  if (state.project !== candidate.projects[0].files[0]) throw new Error('当前文件不是工作区原对象');
  const order = calls.map(call => call[0]).join(',');
  if (order !== 'normalize,clear,setProject,resetBaseline,emit') throw new Error('装载生命周期顺序漂移: ' + order);
  if (calls[4][1] !== 'workspace' || calls[4][2] !== candidate) throw new Error('workspace 事件参数漂移');
  if (baselineProjectId() !== 'p1') throw new Error('装载后未重建项目基线');
});

test('显式跨项目切换按顺序重置并重建基线', () => {
  const current = workspace('p1', 'f1');
  const { state, calls, navigation, baselineProjectId } = setup({ workspace: current, project: current.projects[0].files[0], baselineProjectId: 'p1' });
  navigation.setActiveFile('f2', 'p2');
  if (current.activeProjectId !== 'p2' || current.activeFileId !== 'f2' || state.project !== current.projects[1].files[0]) throw new Error('跨项目文件切换错误');
  const order = calls.map(call => call[0]).join(',');
  if (order !== 'clear,resetEditor,setProject,resetBaseline,emit') throw new Error('跨项目生命周期顺序漂移: ' + order);
  if (baselineProjectId() !== 'p2') throw new Error('跨项目未重建基线');
  if (calls[4][1] !== 'workspace' || calls[4][2] !== current) throw new Error('切换事件参数漂移');
});

test('同项目切换不重建修改包基线', () => {
  const current = workspace('p1', 'f1');
  const { state, calls, navigation, baselineProjectId } = setup({ workspace: current, project: current.projects[0].files[0], baselineProjectId: 'p1' });
  navigation.setActiveFile('f1b');
  if (state.project !== current.projects[0].files[1] || current.activeFileId !== 'f1b') throw new Error('同项目文件切换错误');
  const order = calls.map(call => call[0]).join(',');
  if (order !== 'clear,resetEditor,setProject,emit') throw new Error('同项目意外重建基线或顺序漂移: ' + order);
  if (baselineProjectId() !== 'p1') throw new Error('同项目基线发生改变');
});

test('无效项目和文件 ID 依次回退到首项目首文件', () => {
  const current = workspace('missing', 'missing');
  const { state, navigation } = setup({ workspace: current, baselineProjectId: 'p1' });
  navigation.setActiveFile('missing', 'missing');
  if (current.activeProjectId !== 'p1' || current.activeFileId !== 'f1') throw new Error('活动 ID 回退错误');
  if (state.project !== current.projects[0].files[0]) throw new Error('当前文件回退错误');
});

test('候选准备不改活动状态且提交不重复规范化', () => {
  const old = workspace('p1', 'f1');
  let preparations = 0;
  const { state, calls, navigation } = setup({ workspace: old, project: old.projects[0].files[0], prepareProject(file) { preparations++; return file; } });
  const candidate = workspace('p2', 'f2');
  const plan = navigation.prepareWorkspace(candidate);
  if (state.workspace !== old || state.project !== old.projects[0].files[0] || calls.length !== 1 || calls[0][0] !== 'normalize') throw new Error('准备泄漏活动状态或副作用');
  navigation.commitWorkspace(plan);
  if (preparations !== 1 || state.workspace !== candidate || state.project !== candidate.projects[1].files[0]) throw new Error('提交重放规范化或对象不一致');
});

test('活动文件准备失败不清理历史或切换活动对象', () => {
  const old = workspace('p1', 'f1');
  const { state, calls, navigation } = setup({ workspace: old, project: old.projects[0].files[0], prepareProject() { throw new Error('injected normalizer'); } });
  let threw = false;
  try { navigation.setWorkspace(workspace('p2', 'f2')); } catch (_) { threw = true; }
  if (!threw || state.workspace !== old || state.project !== old.projects[0].files[0] || calls.length !== 1) throw new Error('准备失败改变活动状态或历史');
});

if (failed) {
  console.error('\n' + failed + ' test(s) failed');
  process.exit(1);
}
console.log('\nAll workspace navigation tests passed.');
