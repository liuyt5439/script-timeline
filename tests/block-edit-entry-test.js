'use strict';
require('./real-entry-support.cjs')('block-edit-entry', async function (source) {
  const checks = [], key = 'script-timeline-workspace-v2';
  const expect = (ok, name) => { if (!ok) throw Error(name); checks.push(name); };
  const near = (a, b) => Math.abs(a - b) < 1e-8;
  const snap = () => JSON.stringify({ beats: Store.beats(), blocks: Store.activeFile().blocks });
  const protectedData = () => {
    const w = JSON.parse(Store.exportWorkspaceJSON()); delete w.meta.updatedAt;
    w.projects.forEach(p => { delete p.updatedAt; p.files.forEach(f => { delete f.meta.updatedAt; f.timeline.beats.forEach(b => { delete b.pos; delete b.gap; }); f.blocks.forEach(b => ['start', 'end', 'beatId', 'offset', 'duration', 'lane', 'yOff'].forEach(k => delete b[k])); }); }); return JSON.stringify(w);
  };
  function reset(mode, beatMode) {
    const w = JSON.parse(source), f = w.projects[0].files[0]; f.anchorCenter = true;
    f.timeline.beats = [{ id: 'a', pos: 0, gap: 1 }, { id: 'b', pos: 1, gap: 1 }, { id: 'c', pos: 2, gap: 1 }, { id: 'd', pos: 3, gap: null }];
    f.timeline.beatGroups = [];
    f.tracks.push({ id: 'track-2', name: '副线', color: '#22c55e', laneH: 88, laneW: 188, timeScale: 1, trackUnknown: 9 });
    w.projects[0].library.entries = [{ id: 'ref-1', name: '人物甲', categoryId: null, template: '', fields: [], tags: [], refs: [], html: '', entryUnknown: 3 }];
    f.blocks.forEach((b, i) => Object.assign(b, { trackId: f.tracks[0].id, beatId: 'b', start: .8 + i * .05, end: 1.2 + i * .05, offset: i * .05, duration: .4, lane: i, yOff: i * 20 }));
    Store.importWorkspaceJSON(JSON.stringify(w)); Store.setLayout(mode); Store.setBeatMode(beatMode); document.querySelector('[data-tab="timeline"]').click(); Timeline.refresh();
  }
  const mouse = (type, mode, axis, cross) => new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: mode === 'v' ? cross : axis, clientY: mode === 'v' ? axis : cross });
  const node = id => document.querySelector((Store.state.layout === 'v' ? '#tl-vtracks ' : '#tl-tracks ') + '.block[data-id="' + id + '"]');
  function transaction(name, action, verify) {
    const before = snap(), protectedBefore = protectedData(), raw = localStorage.getItem(key), hadUndo = Store.canUndo(); let count = 0;
    const off = Store.on('change', () => count++); action(); off();
    expect(count === 1 && Store.canUndo(), name + ' one commit'); verify();
    expect(protectedData() === protectedBefore && localStorage.getItem(key) === raw, name + ' protected fields');
    const after = snap(); Store.undo(); expect(snap() === before && Store.canUndo() === hadUndo && Store.canRedo(), name + ' undo'); Store.redo(); expect(snap() === after && !Store.canRedo(), name + ' redo');
  }
  function editorProtected() {
    const w = JSON.parse(Store.exportWorkspaceJSON()); delete w.meta.updatedAt;
    w.projects.forEach(p => { delete p.updatedAt; p.files.forEach(f => { delete f.meta.updatedAt; f.blocks.forEach(b => { if (b.id === 'matrix-block') ['title', 'type', 'trackId', 'color', 'note', 'html', 'tags', 'refs', 'bh', 'lane', 'start', 'end', 'beatId', 'offset', 'duration'].forEach(k => delete b[k]); }); }); });
    return JSON.stringify(w);
  }
  function editorTransaction(name, action, verify) {
    const before = snap(), protectedBefore = editorProtected(), raw = localStorage.getItem(key), hadUndo = Store.canUndo(); let count = 0;
    const off = Store.on('change', () => count++); action(); off(); expect(count === 1 && Store.canUndo(), name + ' one commit'); verify(); expect(editorProtected() === protectedBefore && localStorage.getItem(key) === raw, name + ' protected fields');
    const after = snap(); Store.undo(); expect(snap() === before && Store.canUndo() === hadUndo && Store.canRedo(), name + ' undo'); Store.redo(); expect(snap() === after && !Store.canRedo(), name + ' redo');
  }
  const setValue = (selector, value, event) => { const el = document.querySelector(selector); el.value = value; if (event) el.dispatchEvent(new Event(event, { bubbles: true })); };
  const addChip = (selector, value) => { const el = document.querySelector(selector); el.value = value; el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); };
  for (const mode of ['h', 'v']) {
    reset(mode, 'independent');
    editorTransaction(mode + ' editor composite apply', () => {
      App.openBlockEditor('matrix-block');
      setValue('#f-title', '  弹窗标题  '); setValue('#f-type', 'scene', 'change'); setValue('#f-track', 'track-2', 'change'); setValue('#f-color', '#22C55E'); setValue('#f-start', '1'); setValue('#f-end', '1.1'); setValue('#f-bh', '40'); setValue('#f-note', '  弹窗备注  '); document.querySelector('#block-rt').innerHTML = '<p data-x="1">弹窗正文</p>'; addChip('#f-tags', '甲,乙'); addChip('#f-refs', '人物甲'); document.querySelector('#modal-apply').click();
    }, () => { const b = Store.blockById('matrix-block'); expect(b.title === '弹窗标题' && b.type === 'scene' && b.trackId === 'track-2' && b.lane === null && b.color === '' && b.note === '弹窗备注' && b.html === '<p data-x="1">弹窗正文</p>', mode + ' editor content/track'); expect(b.tags.join(',') === '矩阵,甲,乙' && b.refs.join(',') === 'matrix-ref,ref-1' && b.bh === 40 && b.beatId === 'b' && near(b.duration, .1) && b.yOff === 0 && document.querySelector('#modal-mask').hidden, mode + ' editor arrays/time/modal'); });
    reset(mode, 'independent'); Store.blockById('matrix-block').bh = 55;
    editorTransaction(mode + ' editor changed anchor branch', () => { App.openBlockEditor('matrix-block'); setValue('#f-beat', 'c', 'change'); setValue('#f-start', '.2'); setValue('#f-end', '.25'); setValue('#f-bh', ''); document.querySelector('#modal-apply').click(); }, () => { const b = Store.blockById('matrix-block'); expect(b.beatId === 'c' && b.offset === 0 && near(b.duration, .15) && near(b.start, 1.925) && near(b.end, 2.075) && !Object.hasOwn(b, 'bh'), mode + ' changed anchor 0.15/bh removal'); });
    reset(mode, 'independent'); App.openBlockEditor('matrix-block'); const invalidBefore = Store.exportWorkspaceJSON(), invalidRaw = localStorage.getItem(key); setValue('#f-start', '-1'); document.querySelector('#modal-apply').click(); expect(Store.exportWorkspaceJSON() === invalidBefore && localStorage.getItem(key) === invalidRaw && !Store.canUndo() && !document.querySelector('#modal-mask').hidden, mode + ' invalid editor stays open with zero change'); document.querySelector('#modal-cancel').click(); expect(document.querySelector('#modal-mask').hidden, mode + ' editor cancel closes');
    reset(mode, 'independent'); Store.setPlayhead(.4);
    transaction(mode + ' align menu', () => {
      node('matrix-block').dispatchEvent(mouse('contextmenu', mode, 100, 100));
      const item = Array.from(document.querySelectorAll('#context-menu .cm-item')).find(e => e.textContent === '▶ 事件块头对齐播放头'); expect(item, 'align menu exists'); item.click();
    }, () => expect(near(Store.blockById('matrix-block').start, .4) && Store.beats()[1].pos === 1, 'align keeps points'));
    transaction(mode + ' keyboard nudge after redo', () => {
      document.activeElement.blur(); Store.select({ type: 'block', id: 'matrix-block' }); document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'ArrowRight' }));
    }, () => expect(near(Store.blockById('matrix-block').start, .45), 'nudge current ID'));
    for (const beatMode of ['ripple', 'linked', 'independent']) {
      reset(mode, beatMode);
      Store.setMultiSelectMode(true); Store.select({ type: 'block', id: 'matrix-block' }); Store.select({ type: 'block', id: 'matrix-block-2' }, { additive: true });
      const b = node('matrix-block'), before = Store.exportWorkspaceJSON(), raw = localStorage.getItem(key);
      b.dispatchEvent(mouse('mousedown', mode, 100, 100)); document.dispatchEvent(mouse('mousemove', mode, 155, mode === 'h' ? 115 : 196));
      expect(Store.exportWorkspaceJSON() === before && localStorage.getItem(key) === raw && !Store.canUndo(), mode + ' ' + beatMode + ' preview zero data/history');
      transaction(mode + ' ' + beatMode + ' composite drag', () => document.dispatchEvent(mouse('mouseup', mode, 155, mode === 'h' ? 115 : 196)), () => {
        const x = Store.blockById('matrix-block');
        expect(x.start > .8, mode + ' time moved');
        if (mode === 'h') expect(x.yOff === 15 && Store.blockById('matrix-block-2').yOff === 50, 'explicit multi yOff');
        else expect(x.lane > 0, 'explicit vertical lane');
        expect(Store.beats()[1].pos === (beatMode === 'independent' ? 1 : 1.5) && Store.beats()[2].pos === (beatMode === 'ripple' ? 2.5 : 2), 'three mode fixed points');
      });
    }
  }
  expect(Store.save() && localStorage.getItem(key) === JSON.stringify(Store.workspace()), 'explicit save');
  return { count: checks.length, saved: Store.exportWorkspaceJSON() };
}, function (result) {
  const expected = JSON.parse(result.saved), actual = JSON.parse(Store.exportWorkspaceJSON()), diffs = [];
  // Startup fit and load timestamps predate this slice; compare all work data.
  for (const w of [expected, actual]) {
    delete w.meta.updatedAt;
    w.projects.forEach(p => { delete p.updatedAt; p.files.forEach(f => { delete f.meta.updatedAt; delete f.timeline.zoom; }); });
  }
  function compare(a, b, p) {
    if (JSON.stringify(a) === JSON.stringify(b)) return;
    if (a && b && typeof a === 'object' && typeof b === 'object') { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) compare(a[k], b[k], p + '.' + k); }
    else diffs.push(p + ': ' + JSON.stringify(a) + ' => ' + JSON.stringify(b));
  }
  compare(expected, actual, 'workspace');
  if (diffs.length) throw Error('reload differences: ' + diffs.join('; '));
  return !Store.canUndo() && !Store.canRedo() && document.querySelectorAll('.block').length > 0;
});
