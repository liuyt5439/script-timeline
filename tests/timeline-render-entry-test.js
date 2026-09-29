'use strict';
require('./real-entry-support.cjs')('timeline-render-entry', async function (source) {
  const checks = [], key = 'script-timeline-workspace-v2', trace = [];
  const expect = (ok, name) => { if (!ok) throw Error(name); checks.push(name); };
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b), pause = ms => new Promise(r => setTimeout(r, ms));
  const oldTracks = Tracks.render, oldFlow = Flow.render, oldPositions = Flow.setPositions;
  Flow.setPositions = function () { trace.push('positions'); return oldPositions.apply(this, arguments); };
  Flow.render = function () { trace.push('flow'); return oldFlow.apply(this, arguments); };
  const off = Store.on('timeline-refreshed', () => trace.push('event'));
  const frame = ['positions', 'flow', 'flow', 'event'];
  function order(name, action, expected = frame) { trace.length = 0; action(); expect(equal(trace, expected), name + ' trace: ' + trace.join(',')); }
  function reset(mode) {
    const w = JSON.parse(source), p = w.projects[0], f = p.files[0]; f.anchorCenter = true; f.timeline.zoom = 1;
    f.links[0].labelDx = 13; f.links[0].labelDy = 17; f.links[0].labelPos = { x: 320, y: 180 };
    p.files.push(Object.assign(JSON.parse(JSON.stringify(f)), { id: 'other-file', name: '另一个时间轴' }));
    p.files.push(Object.assign(JSON.parse(JSON.stringify(f)), { id: 'escape-file', engine: 'escape', name: '独立引擎', escape: { meta: { title: '测试', room: '测试' }, vars: {}, menus: [{ id: 'root', root: true, title: '测试菜单', items: [] }] } }));
    Store.importWorkspaceJSON(JSON.stringify(w)); Store.setLayout(mode); document.querySelector('[data-tab="timeline"]').click(); Timeline.refresh(); trace.length = 0;
  }
  function capture() { return { data: Store.exportWorkspaceJSON(), raw: localStorage.getItem(key), undo: Store.canUndo(), redo: Store.canRedo() }; }
  function unchanged(before, name) { const after = capture(); expect(equal(before, after), name + ' data/history/storage'); }
  const links = () => Array.from(document.querySelectorAll('#tl-links .link-path')).map(e => e.getAttribute('d')).join('|');
  const block = (mode, id = 'matrix-block') => document.querySelector((mode === 'h' ? '#tl-tracks ' : '#tl-vtracks ') + '.block[data-id="' + id + '"]');
  const mouse = (type, mode, pos, cross = 100) => new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: mode === 'v' ? cross : pos, clientY: mode === 'v' ? pos : cross });
  try {
    for (const mode of ['h', 'v']) {
      reset(mode); const before = capture(), map = JSON.stringify(Tracks.getPosMap()), paths = links();
      order(mode + ' public refresh', () => Timeline.refresh()); unchanged(before, mode + ' complete refresh');
      expect(JSON.stringify(Tracks.getPosMap()) === map && links() === paths && !paths.includes('NaN'), mode + ' stable map/links');
      order(mode + ' explicit compatibility event', () => Store.emit('timeline-refreshed'), ['flow', 'event']); unchanged(before, mode + ' event only');
      order(mode + ' normal change event', () => Store.emit('change', {})); unchanged(before, mode + ' normal event');
      order(mode + ' silent skip event', () => Store.emit('change', { silent: true, skipRefresh: true }), []); unchanged(before, mode + ' silent event');
      order(mode + ' focus', () => Tracks.toggleFocus(Store.tracks()[0].id)); unchanged(before, mode + ' focus'); expect(Store.state.focusTrack === Store.tracks()[0].id, mode + ' focus state');
      order(mode + ' unfocus', () => Tracks.toggleFocus(Store.tracks()[0].id)); unchanged(before, mode + ' unfocus');
      const sc = document.querySelector('#tl-scroll'); sc.scrollLeft = 40; sc.scrollTop = 30; trace.length = 0; sc.dispatchEvent(new Event('scroll')); expect(trace.length === 0, mode + ' native scroll'); unchanged(before, mode + ' scroll');
      order(mode + ' wheel zoom has two existing complete frames', () => sc.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -1, clientX: 600, clientY: 400 })), frame.concat(frame));
      const afterZoom = capture(); order(mode + ' repeated zoom frame', () => Timeline.refresh()); unchanged(afterZoom, mode + ' after zoom query');
      await pause(500); const beforeResize = capture(); trace.length = 0; window.dispatchEvent(new Event('resize')); await pause(240); expect(equal(trace, frame), mode + ' debounced resize frame'); unchanged(beforeResize, mode + ' resize');
      reset(mode); const sizeHandle = document.querySelector(mode === 'h' ? '#tl-sidebar .track-resize-h' : '#tl-vheader .track-resize-v');
      const beforeSize = capture(), sizeMap = JSON.stringify(Tracks.getPosMap()); sizeHandle.dispatchEvent(mouse('mousedown', mode === 'h' ? 'v' : 'h', 100));
      order(mode + ' track preview', () => document.dispatchEvent(mouse('mousemove', mode === 'h' ? 'v' : 'h', 120)), ['positions', 'flow']); unchanged(beforeSize, mode + ' track preview'); expect(JSON.stringify(Tracks.getPosMap()) !== sizeMap, mode + ' track preview map');
      order(mode + ' track preview cancel', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), ['positions', 'flow']); unchanged(beforeSize, mode + ' track cancel'); expect(JSON.stringify(Tracks.getPosMap()) === sizeMap, mode + ' track map restored');
      document.dispatchEvent(mouse('mouseup', mode === 'h' ? 'v' : 'h', 120)); unchanged(beforeSize, mode + ' residual size mouseup');
      const b = block(mode, 'matrix-block-2'), style = b.style.cssText, beforeBlock = capture(), blockMap = JSON.stringify(Tracks.getPosMap());
      const labelBeforeEl = document.querySelector('#tl-links .link-label');
      const labelBefore = labelBeforeEl.getAttribute('x') + ',' + labelBeforeEl.getAttribute('y');
      b.dispatchEvent(mouse('mousedown', mode, 100)); order(mode + ' block preview', () => document.dispatchEvent(mouse('mousemove', mode, 130)), ['flow']); unchanged(beforeBlock, mode + ' block preview'); expect(b.style.cssText !== style && JSON.stringify(Tracks.getPosMap()) === blockMap, mode + ' DOM preview only');
      order(mode + ' block cancel', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), ['flow']); unchanged(beforeBlock, mode + ' block cancel'); expect(b.style.cssText === style, mode + ' block DOM restored');
      const cancelledLabel = document.querySelector('#tl-links .link-label');
      expect(cancelledLabel.getAttribute('x') + ',' + cancelledLabel.getAttribute('y') === labelBefore, mode + ' cancelled preview restores label');
      document.dispatchEvent(mouse('mouseup', mode, 130)); unchanged(beforeBlock, mode + ' residual block mouseup');
      const labelDataBefore = JSON.stringify(Store.activeFile().links[0].labelPos);
      b.dispatchEvent(mouse('mousedown', mode, 100)); document.dispatchEvent(mouse('mousemove', mode, 130)); document.dispatchEvent(mouse('mouseup', mode, 130));
      const labelDataAfter = JSON.stringify(Store.activeFile().links[0].labelPos);
      expect(labelDataAfter !== labelDataBefore, mode + ' committed block move persists followed label');
      Store.undo(); expect(JSON.stringify(Store.activeFile().links[0].labelPos) === labelDataBefore, mode + ' label undo exact');
      Store.redo(); expect(JSON.stringify(Store.activeFile().links[0].labelPos) === labelDataAfter, mode + ' label redo exact');
      reset(mode);
      const name = Store.tracks()[0].name; let changes = 0; const changeOff = Store.on('change', () => changes++);
      order(mode + ' real normal transaction', () => Store.mutate('test-name', f => { f.tracks[0].name = name + '改'; })); expect(changes === 1 && Store.canUndo(), mode + ' no extra refresh transaction');
      order(mode + ' real silent input', () => Store.mutateSilent(f => { f.document.html = '<p>静默正文</p>'; }, { skipRefresh: true }), []); expect(changes === 2, mode + ' one silent change'); changeOff();
      Store.undo(); expect(!Store.canUndo() && Store.canRedo(), mode + ' undo one'); Store.redo(); expect(!Store.canRedo(), mode + ' redo one');
      const original = Store.activeFile().id;
      order(mode + ' timeline file project/change', () => Store.setActiveFile('other-file'), frame.concat(frame)); expect(Store.activeFile().id === 'other-file' && !Store.canUndo(), 'file switch state');
      order(mode + ' escape shell project', () => Store.setActiveFile('escape-file')); expect(document.querySelector('[data-tab="escape-play"]').classList.contains('active') && Store.engineOf(Store.activeFile()) === 'escape', 'escape separate shell');
      const escapeBefore = capture(); order(mode + ' escape change skips timeline', () => Store.emit('change', {}), []); unchanged(escapeBefore, mode + ' escape change');
      order(mode + ' return timeline file', () => Store.setActiveFile(original), frame.concat(frame)); expect(document.querySelector('[data-tab="timeline"]').classList.contains('active'), 'timeline shell restored');
    }
    expect(Store.activeFile().links[0].labelDx === 13 && Store.activeFile().links[0].path[0][0] === 10 && Store.blockById('matrix-block').refs[0] === 'matrix-ref', 'manual paths/offsets/refs preserved');
    return { count: checks.length, cases: 'h/v lifecycle, complete/preview/cancel, files and engines' };
  } finally { off(); Tracks.render = oldTracks; Flow.render = oldFlow; Flow.setPositions = oldPositions; }
});
