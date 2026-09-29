'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const box = { window: {}, U: { $: () => null, clamp: (value, min, max) => Math.min(max, Math.max(min, value)) } };
vm.createContext(box);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/timeline-geometry.js'), 'utf8'), box);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/tracks.js'), 'utf8'), box);
const create = box.window.Tracks.createTrackResizeSession;
function setup(original = 81) {
  const previews = [], commits = []; let clears = 0;
  const session = create({ original, min: 68, max: 160, preview: value => previews.push(value), clearPreview: () => clears++, commit: value => commits.push(value) });
  return { session, previews, commits, clears: () => clears };
}
let failed = 0;
function test(name, action) { try { action(); console.log('PASS', name); } catch (error) { failed++; console.error('FAIL', name, error.message); } }
test('预览不提交且正常结束只提交一次', () => {
  const ctx = setup(); ctx.session.preview(20);
  if (ctx.previews[0] !== 101 || ctx.commits.length || ctx.clears()) throw Error('preview committed');
  if (!ctx.session.finish(false) || ctx.commits[0] !== 101 || ctx.clears() !== 1) throw Error('commit missing');
  ctx.session.preview(30); ctx.session.finish(false);
  if (ctx.commits.length !== 1 || ctx.previews.length !== 1 || ctx.clears() !== 1) throw Error('ended session reused');
});
test('取消清理预览且残留结束不提交', () => {
  const ctx = setup(); ctx.session.preview(20); ctx.session.finish(true); ctx.session.finish(false);
  if (ctx.commits.length || ctx.clears() !== 1) throw Error('cancel committed');
});
test('零位移和拖回原位不提交', () => {
  for (const deltas of [[], [0], [20, 0]]) {
    const ctx = setup(); deltas.forEach(delta => ctx.session.preview(delta));
    if (ctx.session.finish(false) || ctx.commits.length) throw Error('zero intent committed');
  }
});
test('上下限沿用旧规则且原尺寸不足下限时零意图也不修改', () => {
  const lower = setup(); lower.session.preview(-100); lower.session.finish(false);
  const upper = setup(); upper.session.preview(1000); upper.session.finish(false);
  const zero = setup(30); zero.session.preview(0); zero.session.finish(false);
  if (lower.commits[0] !== 68 || upper.commits[0] !== 160 || zero.commits.length) throw Error('bounds changed');
});
if (failed) process.exit(1);
console.log('ALL TRACK RESIZE SESSION TESTS PASSED');
