'use strict';
require('./real-entry-support.cjs')('track-edit-entry', async function (source) {
  const checks = [], key = 'script-timeline-workspace-v2';
  const expect = (ok, name) => { if (!ok) throw Error(name); checks.push(name); };
  const mouse = (type, mode, axis) => new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: mode === 'v' ? axis : 100, clientY: mode === 'h' ? axis : 100 });
  function workspace() {
    const w = JSON.parse(source), f = w.projects[0].files[0]; f.anchorCenter = true;
    f.tracks.push({ id: 'track-2', name: '副线', color: '#22c55e', timeScale: 1, laneH: 88, laneW: 188, trackUnknown: { keep: true } });
    f.blocks[1].trackId = 'track-2'; f.blocks[1].lane = 4; f.blocks[1].yOff = 23;
    const other = JSON.parse(JSON.stringify(f)); other.id = 'other-file'; other.name = '同 ID 轨道文件'; w.projects[0].files.push(other); return w;
  }
  function reset(mode) { Store.importWorkspaceJSON(JSON.stringify(workspace())); Store.setLayout(mode); document.querySelector('[data-tab="timeline"]').click(); Timeline.refresh(); }
  const header = id => document.querySelector((Store.state.layout === 'h' ? '#tl-sidebar ' : '#tl-vheader ') + '[data-track-id="' + id + '"]');
  const semantic = () => { const w = JSON.parse(Store.exportWorkspaceJSON()); delete w.meta.updatedAt; w.projects.forEach(p => { delete p.updatedAt; p.files.forEach(f => { if (f.meta) delete f.meta.updatedAt; }); }); return JSON.stringify(w); };
  const protectedWork = () => JSON.stringify({ blocks: Store.activeFile().blocks, links: Store.activeFile().links, documents: Store.activeFile().document, notes: Store.activeFile().notes, trackIds: Store.tracks().map(t => [t.id, t.trackUnknown]).sort((a, b) => a[0].localeCompare(b[0])) });
  function transaction(name, action, verify, expectedChanges = 1) {
    const before = semantic(), protectedBefore = protectedWork(), raw = localStorage.getItem(key), hadUndo = Store.canUndo(); let changes = 0; const off = Store.on('change', () => changes++); action(); off();
    expect(changes === expectedChanges && Store.canUndo(), name + ' notification/history count ' + changes); verify(); expect(protectedWork() === protectedBefore && localStorage.getItem(key) === raw, name + ' protected work/premature save');
    const after = semantic(); Store.undo(); expect(semantic() === before && Store.canUndo() === hadUndo && Store.canRedo(), name + ' undo'); Store.redo(); expect(semantic() === after && !Store.canRedo(), name + ' redo');
  }
  for (const mode of ['h', 'v']) {
    reset(mode);
    transaction(mode + ' rename', () => { const input = header('matrix-track').querySelector('.track-name'); input.value = '  主线改名  '; input.dispatchEvent(new Event('change', { bubbles: true })); }, () => expect(Store.trackOf('matrix-track').name === '主线改名', mode + ' rename trim'));
    transaction(mode + ' color', () => { header('matrix-track').querySelector('.track-color').dispatchEvent(new MouseEvent('click', { bubbles: true })); const inputs = document.querySelectorAll('input[type="color"]'), input = inputs[inputs.length - 1]; input.value = '#abcdef'; input.dispatchEvent(new Event('change', { bubbles: true })); }, () => expect(Store.trackOf('matrix-track').color === '#abcdef', mode + ' color current ID'));
    transaction(mode + ' move', () => { header('track-2').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })); const item = Array.from(document.querySelectorAll('#context-menu .cm-item')).find(el => el.textContent === '↑ 上移'); expect(item, mode + ' move menu'); item.click(); }, () => expect(Store.tracks().map(t => t.id).join(',') === 'track-2,matrix-track', mode + ' move order'));
    transaction(mode + ' time scale', () => { const old = window.prompt; window.prompt = () => '0.05'; try { header('matrix-track').querySelector('.track-scale-badge').click(); } finally { window.prompt = old; } }, () => expect(Store.trackOf('matrix-track').timeScale === .1, mode + ' scale clamp'), 2);
    transaction(mode + ' size', () => { const handle = header('matrix-track').querySelector(mode === 'h' ? '.track-resize-h' : '.track-resize-v'); handle.dispatchEvent(mouse('mousedown', mode, 100)); document.dispatchEvent(mouse('mousemove', mode, 120)); document.dispatchEvent(mouse('mouseup', mode, 120)); }, () => expect(Store.trackOf('matrix-track')[mode === 'h' ? 'laneH' : 'laneW'] === (mode === 'h' ? 101 : 201), mode + ' size commit'));

    reset(mode); const original = Store.activeFile(), swatch = header('matrix-track').querySelector('.track-color'); swatch.dispatchEvent(new MouseEvent('click', { bubbles: true })); Store.setActiveFile('other-file'); const beforeDelayed = Store.exportWorkspaceJSON(), delayedRaw = localStorage.getItem(key), colors = document.querySelectorAll('input[type="color"]'), color = colors[colors.length - 1]; color.value = '#fedcba'; color.dispatchEvent(new Event('change', { bubbles: true }));
    const delayedState = { same: Store.exportWorkspaceJSON() === beforeDelayed, raw: localStorage.getItem(key) === delayedRaw, undo: Store.canUndo(), current: Store.trackOf('matrix-track').color, original: original.tracks[0].color };
    expect(delayedState.same && delayedState.raw && !delayedState.undo && delayedState.current === original.tracks[0].color, mode + ' delayed color cannot cross files ' + JSON.stringify(delayedState));
  }
  expect(Store.save() && localStorage.getItem(key) === JSON.stringify(Store.workspace()), 'explicit save');
  return { count: checks.length, saved: Store.exportWorkspaceJSON() };
}, function (result) {
  const expected = JSON.parse(result.saved), actual = JSON.parse(Store.exportWorkspaceJSON());
  for (const w of [expected, actual]) { delete w.meta.updatedAt; w.projects.forEach(p => { delete p.updatedAt; p.files.forEach(f => { delete f.meta.updatedAt; delete f.timeline.zoom; }); }); }
  return JSON.stringify(expected) === JSON.stringify(actual) && !Store.canUndo() && !Store.canRedo();
});
