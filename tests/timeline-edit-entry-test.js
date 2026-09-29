'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'script-timeline-edit-command-'));
app.setPath('userData', temp); app.disableHardwareAcceleration();
const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/data-roundtrip-matrix.json'), 'utf8');
let win;
const timer = setTimeout(() => finish(1, 'TIMELINE EDIT ENTRY TIMEOUT'), 30000);
function finish(code, message) {
  clearTimeout(timer); if (message) (code ? console.error : console.log)(message);
  try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) {}
  const base = path.resolve(os.tmpdir()), target = path.resolve(temp);
  if (target.startsWith(base + path.sep) && path.basename(target).startsWith('script-timeline-edit-command-')) try { fs.rmSync(target, { recursive: true, force: true }); } catch (_) {}
  app.exit(code);
}
async function renderer(source) {
  const key = 'script-timeline-workspace-v2', rows = [];
  function expect(value, message) { if (!value) throw Error(message); }
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  const beatMarker = (mode, id) => document.querySelector((mode === 'v' ? '.vbeat-marker' : '.beat-marker') + '[data-id="' + id + '"]');
  const groupBand = mode => document.querySelector(mode === 'v' ? '.vbeat-group-band' : '.beat-group-band');
  const mouse = (type, mode, pos) => new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: mode === 'v' ? 120 : pos, clientY: mode === 'v' ? pos : 120 });
  function reset(mode, gaps = [1, 2, 1], locked = false, originGroup = false) {
    const workspace = JSON.parse(source), f = workspace.projects[0].files[0];
    f.anchorCenter = true; // fixture offsets already represent block centres
    let pos = 0;
    f.timeline.beats = ['a', 'b', 'c', 'd'].map((id, i) => { const b = { id, pos, gap: i < 3 ? gaps[i] : null, label: id, beatUnknown: { value: i } }; if (i === 1 || i === 2 || (originGroup && i === 0)) b.groupId = 'g'; if (i < 3) pos += gaps[i]; return b; });
    f.timeline.beatGroups = [{ id: 'g', name: '测试组', color: '#4f8cff', locked, groupUnknown: 7 }];
    f.blocks[0].beatId = 'a'; f.blocks[1].beatId = 'b';
    f.blocks[1].start = gaps[0] + .1; f.blocks[1].end = gaps[0] + .5;
    f.links[0].labelDx = 13; f.links[0].labelDy = 17;
    Store.importWorkspaceJSON(JSON.stringify(workspace)); Store.setLayout(mode); Store.setBeatMode('ripple'); Timeline.refresh();
  }
  function protectedData() {
    const ws = JSON.parse(Store.exportWorkspaceJSON());
    delete ws.meta.updatedAt;
    ws.projects.forEach(p => { delete p.updatedAt; p.files.forEach(f => {
      delete f.meta.updatedAt;
      f.timeline.beats.forEach(b => { delete b.pos; delete b.gap; });
      f.blocks.forEach(b => { delete b.start; delete b.end; });
    }); });
    return JSON.stringify(ws);
  }
  const semantic = () => JSON.stringify({ beats: Store.beats().map(b => ({ pos: b.pos, gap: b.gap })), blocks: Store.activeFile().blocks.map(b => ({ start: b.start, end: b.end })) });
  function selectRange() { Store.select({ type: 'beat', id: 'a' }); Store.select({ type: 'beat', id: 'c' }, { additive: true }); }
  function menu(mode, label, answer, band = false) {
    const target = band ? groupBand(mode) : beatMarker(mode, 'a');
    target.dispatchEvent(mouse('contextmenu', mode, 120));
    const button = Array.from(document.querySelectorAll('#context-menu .cm-item')).find(b => b.textContent === label);
    expect(button, 'missing menu: ' + label);
    const promptBefore = window.prompt; window.prompt = () => answer;
    try { button.click(); } finally { window.prompt = promptBefore; }
  }
  function clickWithPrompt(selector, answer) {
    const promptBefore = window.prompt; window.prompt = () => answer;
    try { document.querySelector(selector).click(); } finally { window.prompt = promptBefore; }
  }
  function committed(mode, name, action, expected, options) {
    reset(mode); if (options && options.select) selectRange();
    if (options && options.beatMode) Store.setBeatMode(options.beatMode);
    const before = semantic(), protectedBefore = protectedData(), raw = localStorage.getItem(key), f = Store.activeFile(), refs = Store.beats().slice();
    let changes = 0; const off = Store.on('change', () => changes++);
    action(); off();
    expect(changes === 1 && Store.canUndo() && !Store.canRedo(), mode + ' ' + name + ': transaction count');
    expect(Store.activeFile() === f && refs.every((b, i) => Store.beats()[i] === b), name + ': identities');
    expect(Store.beats().every((b, i) => near(b.pos, expected[i])), name + ': fixed positions ' + Store.beats().map(b => b.pos));
    const b = f.blocks[1]; expect(near(b.start, expected[1] + .1) && near(b.end, expected[1] + .5), name + ': anchor sync');
    expect(protectedData() === protectedBefore && localStorage.getItem(key) === raw, name + ': protected fields or premature persistence');
    const after = semantic(); expect(Store.save() && localStorage.getItem(key) === JSON.stringify(Store.workspace()), name + ': persisted commit');
    Store.undo();
    expect(!Store.canUndo() && Store.canRedo() && semantic() === before && protectedData() === protectedBefore, name + ': undo once');
    Store.redo();
    expect(!Store.canRedo() && semantic() === after && protectedData() === protectedBefore, name + ': redo once');
    rows.push(mode + ' ' + name);
  }
  for (const mode of ['h', 'v']) {
    committed(mode, 'toolbar even all', () => document.querySelector('#tl-even-beats').click(), [0, 1, 2, 3]);
    committed(mode, 'toolbar selected range', () => document.querySelector('#tl-even-selected').click(), [0, 1.5, 3, 4], { select: true });
    committed(mode, 'toolbar target range gap', () => clickWithPrompt('#tl-space-selected', '.5'), [0, .5, 1, 2], { select: true });
    committed(mode, 'menu even range', () => menu(mode, '均分所选节点区间'), [0, 1.5, 3, 4], { select: true });
    committed(mode, 'menu target range gap', () => menu(mode, '设置所选区间间距…', '.5'), [0, .5, 1, 2], { select: true });
    committed(mode, 'menu weighted range', () => menu(mode, '按比例均分所选区间…', '1:3'), [0, .75, 3, 4], { select: true });
    committed(mode, 'menu gap', () => menu(mode, '设置与下一节点间距…', '2'), [0, 2, 4, 5], { select: true });
    committed(mode, 'group menu scale', () => menu(mode, '组内拉伸…', '1.5', true), [0, 1, 4, 5]);
    committed(mode, 'group double click scale', () => { const old = window.prompt; window.prompt = () => '1.5'; try { groupBand(mode).dispatchEvent(mouse('dblclick', mode, 120)); } finally { window.prompt = old; } }, [0, 1, 4, 5]);
    committed(mode, 'linked marker drag', () => {
      const grab = beatMarker(mode, 'b').querySelector(mode === 'v' ? '.vbeat-grabber' : '.beat-grabber');
      grab.dispatchEvent(mouse('mousedown', mode, 100)); document.dispatchEvent(mouse('mousemove', mode, 155)); document.dispatchEvent(mouse('mouseup', mode, 155));
    }, [0, 1.5, 3, 4], { beatMode: 'linked' });

    for (const [name, target, gaps, origin] of [['origin group noop', 'group', [1, 2, 1], true], ['clamped group noop', 'group', [.06, 2, 1], false]]) {
      reset(mode, gaps, false, origin); const before = Store.exportWorkspaceJSON(), raw = localStorage.getItem(key), band = groupBand(mode), prop = mode === 'v' ? 'top' : 'left', style = band.style[prop];
      band.dispatchEvent(mouse('mousedown', mode, 100)); document.dispatchEvent(mouse('mousemove', mode, origin ? 160 : 40));
      expect(Store.exportWorkspaceJSON() === before && localStorage.getItem(key) === raw && !Store.canUndo(), name + ': preview');
      document.dispatchEvent(mouse('mouseup', mode, 40)); expect(Store.exportWorkspaceJSON() === before && !Store.canUndo() && groupBand(mode).style[prop] === style, name + ': noop restoration'); rows.push(mode + ' ' + name);
    }
    reset(mode, [1, 2, 1], true); const lockedBefore = Store.exportWorkspaceJSON(); menu(mode, '组内拉伸…', '2', true); expect(Store.exportWorkspaceJSON() === lockedBefore && !Store.canUndo(), 'locked menu noop');
    reset(mode); selectRange(); Store.timelineEdits.setBeatGap('a', 2); Store.undo();
    const redoBefore = Store.exportWorkspaceJSON(), stored = localStorage.getItem(key);
    for (const [label, answer] of [['按比例均分所选区间…', '1'], ['按比例均分所选区间…', '0:0'], ['设置所选区间间距…', 'not-a-number'], ['设置与下一节点间距…', 'not-a-number']]) menu(mode, label, answer);
    menu(mode, '组内拉伸…', '1', true); // no effective change
    expect(Store.exportWorkspaceJSON() === redoBefore && localStorage.getItem(key) === stored && !Store.canUndo() && Store.canRedo(), 'invalid/noop menus retain redo');
    Store.redo(); expect(Store.canUndo() && !Store.canRedo(), 'original redo remains reachable'); rows.push(mode + ' invalid/noop/locked menus');
  }
  // Wait for the real autosave, then reload outside the renderer.
  reset('h'); Store.timelineEdits.moveBeatGroup('g', .5);
  await new Promise(resolve => setTimeout(resolve, 500));
  expect(localStorage.getItem(key) === JSON.stringify(Store.workspace()), 'autosave commit');
  return { rows, semantic: semantic(), protectedData: protectedData() };
}
app.whenReady().then(async () => {
  const consoleErrors = [], pageErrors = [];
  win = new BrowserWindow({ show: false, webPreferences: { contextIsolation: false, nodeIntegration: false } });
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 2) consoleErrors.push(message); });
  win.webContents.on('render-process-gone', (_e, d) => pageErrors.push(d.reason));
  win.webContents.on('did-fail-load', (_e, c, d) => pageErrors.push(c + ': ' + d));
  try {
    await win.loadFile(path.join(__dirname, '..', 'index.html'));
    await win.webContents.executeJavaScript("window.addEventListener('error', e => { console.error('PAGE_ERROR: ' + e.message); }); window.addEventListener('unhandledrejection', e => { console.error('PAGE_REJECTION: ' + e.reason); });");
    const result = await win.webContents.executeJavaScript('(' + renderer.toString() + ')(' + JSON.stringify(fixture) + ')', true);
    const loaded = new Promise(resolve => win.webContents.once('did-finish-load', resolve)); win.reload(); await loaded;
    const reload = await win.webContents.executeJavaScript("Store.beats().map(b => b.pos).join(',') === '0,1.5,3.5,4.5' && Store.activeFile().blocks[1].html === '<p>二</p>' && Store.activeFile().links[0].labelDx === 13 && !Store.canUndo() && !Store.canRedo()");
    if (!reload || consoleErrors.length || pageErrors.length) throw Error(JSON.stringify({ result, reload, consoleErrors, pageErrors }));
    finish(0, 'TIMELINE EDIT ENTRY TEST PASSED (' + result.rows.length + ' horizontal/vertical cases + autosave/reload)');
  } catch (error) { finish(1, 'TIMELINE EDIT ENTRY FAILED: ' + (error.stack || error)); }
});
