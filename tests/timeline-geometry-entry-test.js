'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'script-timeline-geometry-'));
app.setPath('userData', temp); app.disableHardwareAcceleration();
const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/data-roundtrip-matrix.json'), 'utf8');
let win;
const timer = setTimeout(() => finish(1, 'GEOMETRY ENTRY TIMEOUT'), 30000);
function finish(code, message) {
  clearTimeout(timer); if (message) (code ? console.error : console.log)(message);
  try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) {}
  const base = path.resolve(os.tmpdir()), target = path.resolve(temp);
  if (target.startsWith(base + path.sep) && path.basename(target).startsWith('script-timeline-geometry-')) try { fs.rmSync(target, { recursive: true, force: true }); } catch (_) {}
  app.exit(code);
}
function renderer(source) {
  const checks = [], key = 'script-timeline-workspace-v2';
  function expect(ok, name) { if (!ok) throw Error(name); checks.push(name); }
  const near = (a, b) => Math.abs(a - b) < 1e-7;
  const mouse = (type, x, y) => new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
  const fixed = { 'h:0.5': { x: 235, y: 96.5, w: 44, h: 50 }, 'h:2': { x: 268, y: 96.5, w: 176, h: 50 }, 'v:0.5': { x: 244.5, y: 63, w: 140, h: 44 }, 'v:2': { x: 244.5, y: 96, w: 140, h: 176 } };
  function reset(mode, zoom) {
    const ws = JSON.parse(source), f = ws.projects[0].files[0]; f.anchorCenter = true; f.timeline.zoom = zoom; f.timeline.beats[1].gap = 11; f.timeline.beats.push({ id: 'last', pos: 12, gap: null, label: '最后' });
    f.tracks[0].timeScale = 2; f.blocks[0].bh = 50;
    f.links[0].path = [{ x: 300, y: 120 }, { x: 400, y: 180 }]; f.links[0].labelDx = 17; f.links[0].labelDy = 23;
    Store.importWorkspaceJSON(JSON.stringify(ws)); Store.setLayout(mode); Timeline.refresh();
  }
  const linkPath = () => document.querySelector('.link-group[data-id="matrix-link"] .link-path').getAttribute('d');
  function protectedFile() { const file = JSON.parse(JSON.stringify(Store.activeFile())); delete file.meta.updatedAt; delete file.timeline.zoom; return JSON.stringify(file); }
  for (const mode of ['h', 'v']) for (const zoom of [.5, 2]) {
    reset(mode, zoom);
    const before = Store.exportWorkspaceJSON(), raw = localStorage.getItem(key), wanted = fixed[mode + ':' + zoom], map = Tracks.getPosMap()['matrix-block'], block = document.querySelector((mode === 'v' ? '#tl-vtracks' : '#tl-tracks') + ' .block[data-id="matrix-block"]');
    expect(Object.keys(wanted).every(k => near(map[k], wanted[k])), mode + ' ' + zoom + ': fixed canvas block coordinates ' + JSON.stringify(map));
    const dom = block.getBoundingClientRect(), canvas = document.querySelector('#tl-canvas').getBoundingClientRect();
    expect(near(dom.left - canvas.left, wanted.x) && near(dom.top - canvas.top, wanted.y) && near(dom.width, wanted.w) && near(dom.height, wanted.h), mode + ' ' + zoom + ': DOM agrees with fixed map ' + JSON.stringify({ x: dom.left - canvas.left, y: dom.top - canvas.top, w: dom.width, h: dom.height, wanted }));
    const d = linkPath(); expect(d && !/NaN|undefined|Infinity/.test(d), mode + ' ' + zoom + ': manual link has finite path');
    Timeline.refresh(); expect(linkPath() === d && Store.exportWorkspaceJSON() === before && localStorage.getItem(key) === raw && !Store.canUndo(), mode + ' ' + zoom + ': queries and redraw do not write data');
    const sc = document.querySelector('#tl-scroll'); sc.scrollLeft = 40; sc.scrollTop = 60;
    const rect = sc.getBoundingClientRect(), ppu = zoom === .5 ? 55 : 220;
    const cx = mode === 'h' ? rect.left + 224 + 2 * ppu - sc.scrollLeft : rect.left + 100;
    const cy = mode === 'v' ? rect.top + 52 + 2 * ppu - sc.scrollTop : rect.top + 100;
    expect(near(Timeline.unitFromClient(cx, cy), 2) && near(Timeline.geom.unitFromClient(cx, cy), 2), mode + ' ' + zoom + ': client conversion preserves scroll offset');
    const axis = document.querySelector(mode === 'v' ? '#tl-vaxis' : '#tl-ruler-inner');
    axis.dispatchEvent(mouse('mousedown', cx, cy)); document.dispatchEvent(mouse('mouseup', cx, cy));
    expect(near(Store.state.playhead, 2), mode + ' ' + zoom + ': ruler click positions playhead');
    const ph = document.querySelector('#tl-playhead');
    expect(near(parseFloat(ph.style[mode === 'v' ? 'top' : 'left']), (mode === 'v' ? 52 : 224) + 2 * ppu), mode + ' ' + zoom + ': playhead DOM position');
    expect(Store.exportWorkspaceJSON() === before && localStorage.getItem(key) === raw && !Store.canUndo(), mode + ' ' + zoom + ': playhead is temporary state');
    const scrollProp = mode === 'v' ? 'scrollTop' : 'scrollLeft', viewportLength = mode === 'v' ? sc.clientHeight : sc.clientWidth, scrollLength = mode === 'v' ? sc.scrollHeight : sc.scrollWidth;
    sc[scrollProp] = 0; document.querySelector('#tl-goto-playhead').click();
    expect(Math.abs(sc[scrollProp] - Timeline.geom.centerScroll(2, viewportLength, scrollLength)) <= 1, mode + ' ' + zoom + ': locate playhead always centres or clamps');
    const selectedBlock = Store.blockById('matrix-block'); Store.select({ type: 'block', id: selectedBlock.id }); sc[scrollProp] = 0; document.querySelector('#tl-playhead-selected').click();
    expect(near(Store.state.playhead, selectedBlock.start), mode + ' ' + zoom + ': selected block aligns playhead');
    expect(Math.abs(sc[scrollProp] - Timeline.geom.centerScroll(selectedBlock.start, viewportLength, scrollLength)) <= 1, mode + ' ' + zoom + ': selected block playhead centres or clamps');
    expect(Store.exportWorkspaceJSON() === before && localStorage.getItem(key) === raw && !Store.canUndo(), mode + ' ' + zoom + ': playhead actions preserve work and history');
    sc.scrollLeft = 40; sc.scrollTop = 60;
    const area = document.querySelector(mode === 'v' ? '.track-col' : '.track-area');
    area.dispatchEvent(mouse('dblclick', cx, cy)); expect(near(Store.state.playhead, 2) && !Store.canUndo(), mode + ' ' + zoom + ': Tracks background uses shared client conversion');
    const track = Store.tracks()[0], keyName = mode === 'v' ? 'laneW' : 'laneH', originalSize = track[keyName];
    const handle = document.querySelector(mode === 'v' ? '.track-resize-v' : '.track-resize-h'); const mapBefore = JSON.stringify(Tracks.getPosMap()), linkBefore = linkPath();
    handle.dispatchEvent(mouse('mousedown', 100, 100)); document.dispatchEvent(mouse('mousemove', mode === 'v' ? 124 : 100, mode === 'h' ? 124 : 100));
    expect(JSON.stringify(Tracks.getPosMap()) !== mapBefore && linkPath() !== linkBefore && track[keyName] === originalSize && Store.exportWorkspaceJSON() === before && localStorage.getItem(key) === raw && !Store.canUndo(), mode + ' ' + zoom + ': track preview changes geometry and links only');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); document.dispatchEvent(mouse('mouseup', 124, 124));
    expect(JSON.stringify(Tracks.getPosMap()) === mapBefore && linkPath() === linkBefore && Store.exportWorkspaceJSON() === before && !Store.canUndo(), mode + ' ' + zoom + ': canceled track restores exact map and link');

    // Zoom around the real viewport centre; old and new UI use the same policy.
    const protectedBefore = protectedFile(), centre = sc.getBoundingClientRect();
    const centreX = centre.left + sc.clientWidth / 2, centreY = centre.top + sc.clientHeight / 2, unitBefore = Timeline.unitFromClient(centreX, centreY);
    document.querySelector('#tl-zoom-in').click();
    // Chromium quantizes native scroll offsets; keep the anchor within one CSS pixel.
    expect(near(Timeline.zoom(), zoom * 1.2) && Math.abs(Timeline.unitFromClient(centreX, centreY) - unitBefore) * Timeline.pxPerUnit() <= 1, mode + ' ' + zoom + ': zoom preserves viewport anchor within native scroll precision');
    expect(protectedFile() === protectedBefore && !Store.canUndo(), mode + ' ' + zoom + ': zoom preserves all other fields and manual layout');
  }
  expect(Store.save() && localStorage.getItem(key) === JSON.stringify(Store.workspace()), 'final geometry save retains format');
  return { checks: checks.length };
}
app.whenReady().then(async () => {
  const consoleErrors = [], pageErrors = [];
  win = new BrowserWindow({ show: false, width: 900, height: 640, webPreferences: { contextIsolation: false, nodeIntegration: false } });
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 2) consoleErrors.push(message); }); win.webContents.on('render-process-gone', (_e, d) => pageErrors.push(d.reason)); win.webContents.on('did-fail-load', (_e, c, d) => pageErrors.push(c + ': ' + d));
  try {
    await win.loadFile(path.join(__dirname, '..', 'index.html'));
    // Optional characterization of the old production queries on the real DOM.
    if (process.argv.includes('--before')) {
      for (const name of ['timeline', 'tracks']) await win.webContents.executeJavaScript(fs.readFileSync(path.join(__dirname, '../.maintenance-backups/2026-09-17/R021/js/' + name + '.js'), 'utf8') + ';void 0;');
    }
    await win.webContents.executeJavaScript("window.addEventListener('error', e => console.error('PAGE_ERROR: ' + e.message)); window.addEventListener('unhandledrejection', e => console.error('PAGE_REJECTION: ' + e.reason));");
    const result = await win.webContents.executeJavaScript('(' + renderer.toString() + ')(' + JSON.stringify(fixture) + ')', true);
    if (consoleErrors.length || pageErrors.length) throw Error(JSON.stringify({ result, consoleErrors, pageErrors }));
    finish(0, 'GEOMETRY ENTRY PASSED (' + result.checks + ' assertions, horizontal/vertical x two zooms)');
  } catch (error) { finish(1, 'GEOMETRY ENTRY FAILED: ' + (error.stack || error) + '\n' + JSON.stringify({ consoleErrors, pageErrors })); }
});
