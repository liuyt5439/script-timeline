'use strict';
const fs = require('fs'), path = require('path');
require('./real-entry-support.cjs')('outline-edit-entry', async function (source, outlineFixture) {
  const w = JSON.parse(source), checks = [], key = 'script-timeline-workspace-v2';
  w.projects[0].outline = outlineFixture; w.projects[0].files[0].anchorCenter = true;
  Store.importWorkspaceJSON(JSON.stringify(w)); document.querySelector('[data-tab="outline"]').click(); Outline.setView('tree');
  const expect = (ok, name) => { if (!ok) throw Error(name); checks.push(name); };
  const pause = ms => new Promise(r => setTimeout(r, ms)), node = id => Store.outlineNodeById(id), semantic = () => JSON.stringify(Store.outline());
  const row = id => document.querySelector('.out-row[data-id="' + id + '"]'), card = id => document.querySelector('.out-card[data-id="' + id + '"]');
  const button = (target, title) => { const e = Array.from(target.querySelectorAll('button')).find(b => b.title === title); if (!e) throw Error('missing button ' + title); return e; };
  const protectedData = () => { const w = JSON.parse(Store.exportWorkspaceJSON()); delete w.meta.updatedAt; w.projects.forEach(p => { delete p.updatedAt; p.outline.nodes.forEach(n => ['title', 'summary', 'note', 'parent', 'sort', 'color'].forEach(k => delete n[k])); p.files.forEach(f => delete f.meta.updatedAt); }); return JSON.stringify(w); };
  const protectedBefore = protectedData();
  function drag(source, target, position) {
    const transfer = new DataTransfer();
    const rect = target.getBoundingClientRect();
    const clientY = position === 'before' ? rect.top + 1 : (position === 'after' ? rect.bottom - 1 : rect.top + rect.height / 2);
    source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: transfer, clientY }));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer, clientY }));
    source.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: transfer }));
  }
  function promptAction(answer, action) { const old = window.prompt; window.prompt = () => answer; try { action(); } finally { window.prompt = old; } }
  function silent(name, action, verify) { const raw = localStorage.getItem(key), history = [Store.canUndo(), Store.canRedo()]; let changes = 0; const off = Store.on('change', d => { expect(d.skipRefresh === true, name + ' skipRefresh'); changes++; }); action(); off(); verify(); expect(changes === 1 && Store.canUndo() === history[0] && Store.canRedo() === history[1] && localStorage.getItem(key) === raw, name + ' silent history/store'); }
  function transaction(name, action, verify) { const before = semantic(), hadUndo = Store.canUndo(), raw = localStorage.getItem(key); let changes = 0; const off = Store.on('change', () => changes++); action(); off(); verify(); expect(changes === 1 && Store.canUndo() && localStorage.getItem(key) === raw, name + ' one commit'); const after = semantic(); Store.undo(); expect(semantic() === before && Store.canUndo() === hadUndo && Store.canRedo(), name + ' undo'); Store.redo(); expect(semantic() === after && !Store.canRedo(), name + ' redo'); }
  silent('tree inline title', () => { row('x').querySelector('.out-title').click(); const e = row('x').querySelector('input'); e.value = '  树形新标题  '; e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, () => expect(node('x').title === '树形新标题' && row('x').textContent.includes('树形新标题'), 'tree trim/DOM'));
  silent('tree summary', () => { button(row('x'), '编辑梗概').click(); const e = document.querySelector('.out-node[data-id="x"] > .out-sum textarea'); e.value = '  树梗概\n'; e.dispatchEvent(new Event('input', { bubbles: true })); }, () => expect(node('x').summary === '  树梗概\n', 'tree summary exact'));
  transaction('tree sort up', () => button(row('y'), '上移').click(), () => expect(node('y').sort === 0 && node('x').sort === 1, 'tree fixed sibling order'));
  transaction('tree row drop captures target before cleanup', () => drag(row('x'), row('y'), 'before'), () => expect(node('x').sort === 0 && node('y').sort === 1 && !document.querySelector('.out-row.drop-before, .out-row.drop-after, .out-row.drop-inside'), 'tree drop order/cleanup'));
  silent('title after redo current ID', () => { row('x').querySelector('.out-title').click(); const e = row('x').querySelector('input'); e.value = '继续编辑'; e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, () => expect(node('x').title === '继续编辑', 'current title after redo'));
  button(row('x'), '写注释 / 扩展内容').click(); const body = document.querySelector('#on-body');
  const beforeNote = node('x').note, rawBeforeNote = localStorage.getItem(key), historyBeforeNote = Store.canUndo(); body.innerHTML = '<p data-ref="r"> 富文本<b>新注释</b> </p>'; body.dispatchEvent(new Event('input', { bubbles: true }));
  expect(node('x').note === beforeNote, 'note waits for 300ms debounce'); await pause(340);
  expect(node('x').note === '<p data-ref="r"> 富文本<b>新注释</b> </p>' && row('x').querySelector('.out-note-badge').classList.contains('on') && Store.canUndo() === historyBeforeNote && localStorage.getItem(key) === rawBeforeNote, 'note exact silent/badge');
  transaction('clear note', () => { const old = window.confirm; window.confirm = () => true; try { document.querySelector('#on-clear').click(); } finally { window.confirm = old; } }, () => expect(node('x').note === '' && !row('x').querySelector('.out-note-badge').classList.contains('on'), 'clear note DOM'));
  Outline.setView('board');
  silent('board rename', () => promptAction('  卡片新标题  ', () => button(card('x'), '重命名').click()), () => expect(node('x').title === '卡片新标题' && card('x').textContent.includes('卡片新标题'), 'board trim/DOM'));
  silent('board summary blank preserved', () => promptAction('  \n', () => button(card('x'), '编辑梗概').click()), () => expect(node('x').summary === '  \n', 'board whitespace'));
  transaction('board sort up', () => button(card('y'), '上移').click(), () => expect(node('y').sort === 0 && node('x').sort === 1, 'board fixed sibling order'));
  transaction('board card drop is consumed once without parent fallback', () => drag(card('x'), card('y'), 'before'), () => expect(node('x').sort === 0 && node('y').sort === 1 && !document.querySelector('.out-card.drop-before, .out-card.drop-after'), 'card before order/cleanup'));
  transaction('board column drop', () => drag(card('x'), document.querySelector('.out-col[data-id="b"] .out-col-body'), 'inside'), () => expect(node('x').parent === 'b' && node('x').sort === 1 && document.querySelector('.out-col[data-id="b"] .out-card[data-id="x"]'), 'column drop parent/DOM'));
  transaction('board inside fallback', () => { const target = document.querySelector('.out-col[data-id="b"] .out-col-body'), transfer = new DataTransfer(); transfer.setData('text/plain', 'a'); target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: transfer })); target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer })); }, () => expect(node('a').parent === 'p' && node('a').sort === 1 && node('b').sort === 0, 'UI inside same type falls back after'));
  const cancelBefore = semantic(), cancelHistory = [Store.canUndo(), Store.canRedo()]; const cancelSource = card('x'), cancelTarget = card('z'), cancelTransfer = new DataTransfer();
  cancelSource.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: cancelTransfer })); cancelTarget.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: cancelTransfer, clientY: cancelTarget.getBoundingClientRect().top + 1 })); cancelSource.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: cancelTransfer }));
  expect(semantic() === cancelBefore && Store.canUndo() === cancelHistory[0] && Store.canRedo() === cancelHistory[1] && !document.querySelector('.out-card.drop-before, .out-card.drop-after, .out-col.drop-over'), 'dragend cancellation clears marks and changes nothing');
  const selectedColor = Store.OUTLINE_COLORS[1];
  transaction('board color descendants', () => { document.querySelector('.out-col[data-id="b"] [data-a="color"]').click(); document.querySelectorAll('.out-color-picker button')[1].click(); }, () => expect(node('b').color === selectedColor && node('x').color === '' && node('k').color === '' && node('z').color === '', 'explicit descendant color clearing'));
  transaction('board clear color', () => { document.querySelector('.out-col[data-id="b"] [data-a="color"]').click(); document.querySelector('.out-color-picker .clear').click(); }, () => expect(node('b').color === '', 'color inheritance restored'));
  silent('rename after structure redo', () => promptAction('最终章节', () => button(card('x'), '重命名').click()), () => expect(node('x').title === '最终章节', 'current ID after color redo'));
  button(card('x'), '写注释 / 扩展内容').click(); body.innerHTML = '<p data-ref="r">最终注释</p>'; body.dispatchEvent(new Event('input', { bubbles: true })); await pause(750);
  expect(node('x').note === '<p data-ref="r">最终注释</p>' && card('x').querySelector('.out-note-badge').classList.contains('on'), 'board note exact/badge');
  expect(protectedData() === protectedBefore, 'all IDs/refs/unknown/other domains protected');
  expect(localStorage.getItem(key) === JSON.stringify(Store.workspace()) && Store.save(), 'auto/explicit save');
  return { count: checks.length, outline: semantic(), protectedData: protectedData() };
}, function (result) { return JSON.stringify(Store.outline()) === result.outline && Store.outlineNodeById('x').title === '最终章节' && Store.outlineNodeById('x').unknown.join(',') === '2,3' && !Store.canUndo() && !Store.canRedo(); }, JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/outline-edit.json'))));
