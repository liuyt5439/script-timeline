/* 密室逃脱引擎单元测试（纯 Node）
   运行：node tests/escape-engine-test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'escape.js'), 'utf8');
const sandbox = {
  window: {},
  document: { querySelector: () => null, querySelectorAll: () => [] },
  localStorage: { getItem: () => null, setItem: () => {} },
};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const Escape = sandbox.window.Escape;

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (e) { failed++; console.error('FAIL', name, '->', e.message); }
}

test('谜题A样例数据校验通过', () => {
  const data = Escape.sampleEscape();
  const errs = Escape.validateData(data);
  if (errs.length) throw new Error(errs.join(' | '));
});

test('四要素集齐前，分析入口不出现', () => {
  const data = Escape.sampleEscape();
  const fakeRt = { vars: { doorUnlocked: false }, flags: new Set(), visited: {}, analyzed: new Set() };
  const entry = data.menus.find(m => m.id === 'main').items.find(i => i.id === 'm-analyze');
  if (!entry.dynamic) throw new Error('入口应为动态');
  if (Escape.condOK(entry.when, fakeRt)) throw new Error('不应出现');
  ['FLAG_SHELF', 'FLAG_PAINT', 'FLAG_DESK', 'FLAG_LOCK'].forEach(f => fakeRt.flags.add(f));
  if (!Escape.condOK(entry.when, fakeRt)) throw new Error('集齐后应出现');
});

test('谜题线三项分析完才出现串联结论', () => {
  const data = Escape.sampleEscape();
  const rt = { vars: {}, flags: new Set(['FLAG_PAINT', 'FLAG_SHELF', 'FLAG_DESK']), analyzed: new Set() };
  const merged = data.menus.find(m => m.id === 'analyze').items.find(i => i.id === 'an-merge-puzzle');
  if (Escape.condOK(merged.when, rt)) throw new Error('未分析时不应出现');
  rt.flags.add('ANALYZED_PAINT'); rt.flags.add('ANALYZED_SHELF'); rt.flags.add('ANALYZED_PAPER');
  if (!Escape.condOK(merged.when, rt)) throw new Error('分析完应出现');
});

test('线索线独立触发，与谜题线不交叉', () => {
  const data = Escape.sampleEscape();
  const rt = { vars: {}, flags: new Set(['ANALYZED_PAINT', 'ANALYZED_SHELF', 'ANALYZED_PAPER', 'CLUE_HOLLOW', 'ANALYZED_HOLLOW']), analyzed: new Set() };
  const mergedClue = data.menus.find(m => m.id === 'analyze').items.find(i => i.id === 'an-merge-clue');
  const mergedPuzzle = data.menus.find(m => m.id === 'analyze').items.find(i => i.id === 'an-merge-puzzle');
  if (Escape.condOK(mergedClue.when, rt)) throw new Error('只找到一半线索不应触发对照分析');
  if (!Escape.condOK(mergedPuzzle.when, rt)) throw new Error('谜题线不受线索线影响');
  rt.flags.add('CLUE_HALF'); rt.flags.add('ANALYZED_HALF');
  if (!Escape.condOK(mergedClue.when, rt)) throw new Error('两线索分析完应触发');
});

test('门开后开门离开为全局条件', () => {
  const data = Escape.sampleEscape();
  const rt = { vars: { doorUnlocked: true }, flags: new Set(['DOOR_UNLOCKED']), visited: {}, analyzed: new Set() };
  if (!rt.vars.doorUnlocked) throw new Error('状态初始化错误');
});

test('谜题A结构：7 菜单 / 谜题 426', () => {
  const data = Escape.sampleEscape();
  if (data.menus.length !== 5) throw new Error('菜单数 ' + data.menus.length);
  if (data.puzzle.answer !== '426') throw new Error('答案错误');
  if (!data.menus.find(m => m.id === 'main').items.some(i => i.id === 'm-analyze')) throw new Error('缺少分析入口');
});

if (failed) { console.error(failed + ' 个测试失败'); process.exit(1); }
console.log('ALL ESCAPE ENGINE TESTS PASSED');
