'use strict';

// 真实入口回归：由 Electron 加载仓库根目录 index.html，不复制页面。
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';

const tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'script-timeline-index-test-'));
app.setPath('userData', tempUserData);
function cleanupTempUserData() {
  const tempRoot = path.resolve(os.tmpdir());
  const target = path.resolve(tempUserData);
  if (target.startsWith(tempRoot + path.sep) && path.basename(target).startsWith('script-timeline-index-test-')) {
    try { fs.rmSync(target, { recursive: true, force: true }); } catch (_) { /* best effort */ }
  }
}

const root = path.join(__dirname, '..');
const fixture = name => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const checks = {
  valid: fixture('workspace-current-valid.json'),
  unknown: fixture('workspace-current-unknown-fields.json'),
  empty: fixture('workspace-invalid-empty-projects.json'),
  shape: fixture('workspace-invalid-project-shape.json'),
  project: fixture('project-import-project.json'), legacy: fixture('project-import-legacy-file.json'), projectBad: fixture('project-import-invalid-shape.json'),
  changeValid: fixture('change-package-valid.json'), changeMidFailure: fixture('change-package-mid-failure.json'), changeEnvelopeBad: fixture('change-package-envelope-invalid.json'),
};

function fail(message) { throw new Error(message); }

app.disableHardwareAcceleration();
const timeout = setTimeout(() => { console.error('REAL INDEX IMPORT TEST TIMEOUT'); app.exit(1); }, 20000);
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { contextIsolation: false, nodeIntegration: false } });
  const consoleErrors = [], pageErrors = [];
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 2) consoleErrors.push(message); });
  win.webContents.on('render-process-gone', (_e, details) => pageErrors.push(details.reason || 'render-process-gone'));
  win.webContents.on('did-fail-load', (_e, code, description) => pageErrors.push(code + ': ' + description));
  await win.loadFile(path.join(root, 'index.html'));
  const script = `(() => {
    const fixtures = ${JSON.stringify(checks)};
    const establishHistory = () => { Store.mutate('test history 1', p => { p.__testHistory = 'one'; }); Store.mutate('test history 2', p => { p.__testHistory = 'two'; }); Store.undo(); Store.save(); };
    establishHistory();
    const before = { raw: localStorage.getItem('script-timeline-workspace-v2'), exported: Store.exportWorkspaceJSON(), undo: Store.canUndo(), redo: Store.canRedo(), file: Store.activeFile().id };
    const attempt = (text, failSave) => {
      const old = localStorage.setItem;
      if (failSave) localStorage.setItem = () => { throw new Error('forced storage failure'); };
      try { Store.importWorkspaceJSON(text); return { ok: true }; }
      catch (e) { return { ok: false, error: String(e.message || e) }; }
      finally { localStorage.setItem = old; }
    };
    const unchanged = () => before.raw === localStorage.getItem('script-timeline-workspace-v2') && before.exported === Store.exportWorkspaceJSON() && before.undo === Store.canUndo() && before.redo === Store.canRedo() && before.file === Store.activeFile().id;
    const result = {};
    result.parse = attempt('{', false); result.parseUnchanged = unchanged();
    result.empty = attempt(fixtures.empty, false); result.emptyUnchanged = unchanged();
    result.shape = attempt(fixtures.shape, false); result.shapeUnchanged = unchanged();
    result.save = attempt(fixtures.valid, true); result.saveUnchanged = unchanged();
    result.nestedFailures = [];
    for (const inactive of [false, true]) {
      for (const kind of ['beat', 'timeline', 'track', 'block', 'note', 'tags', 'meta']) {
        const candidate = JSON.parse(fixtures.valid), project = candidate.projects[0];
        const file = inactive ? JSON.parse(JSON.stringify(project.files[0])) : project.files[0];
        if (inactive) { file.id = 'inactive-invalid'; project.files.push(file); }
        if (kind === 'beat') file.timeline.beats = [null];
        if (kind === 'timeline') file.timeline = 'invalid';
        if (kind === 'track') file.tracks = [null];
        if (kind === 'block') file.blocks = [null];
        if (kind === 'note') file.notes = [null];
        if (kind === 'tags') file.tags = [123];
        if (kind === 'meta') file.meta = 'invalid';
        const trial = attempt(JSON.stringify(candidate), false);
        result.nestedFailures.push({ kind, inactive, ok: !trial.ok && unchanged() });
      }
    }
    result.valid = attempt(fixtures.valid, false);
    result.validHistoryCleared = result.valid.ok && !Store.canUndo() && !Store.canRedo();
    result.validFile = Store.activeFile().id;
    result.validBody = Store.activeFile().blocks[0].html;
    result.validPersistedEqual = localStorage.getItem('script-timeline-workspace-v2') === JSON.stringify(Store.workspace());
    const missingFiles = JSON.parse(fixtures.valid); delete missingFiles.projects[0].files;
    result.missingFiles = attempt(JSON.stringify(missingFiles), false);
    result.missingFilesNormalized = result.missingFiles.ok && Array.isArray(Store.workspace().projects[0].files) && Store.workspace().projects[0].files.length > 0;
    result.unknown = attempt(fixtures.unknown, false);
    result.unknownKept = !!(Store.workspace().unknownWorkspace && Store.workspace().projects[0].unknownProject === 42 && Store.activeFile().unknownFile === 'keep' && Store.activeFile().timeline.beats[0].mystery === 7 && Store.activeFile().blocks[0].unknownBlock);
    establishHistory();
    const projectBefore = { raw: localStorage.getItem('script-timeline-workspace-v2'), exported: Store.exportWorkspaceJSON(), file: Store.activeFile().id, projects: Store.workspace().projects.length, undo: Store.canUndo(), redo: Store.canRedo() };
    const projectUnchanged = () => projectBefore.raw === localStorage.getItem('script-timeline-workspace-v2') && projectBefore.exported === Store.exportWorkspaceJSON() && projectBefore.file === Store.activeFile().id && projectBefore.projects === Store.workspace().projects.length && projectBefore.undo === Store.canUndo() && projectBefore.redo === Store.canRedo();
    const projectAttempt = (text, failSave) => { const old = localStorage.setItem; if (failSave) localStorage.setItem = () => { throw new Error('forced project storage failure'); }; try { Store.importJSON(text); return { ok: true }; } catch (e) { return { ok: false, error: String(e.message || e) }; } finally { localStorage.setItem = old; } };
    result.projectParse = projectAttempt('{', false); result.projectParseUnchanged = projectUnchanged();
    result.projectBad = projectAttempt(fixtures.projectBad, false); result.projectBadUnchanged = projectUnchanged();
    result.projectSave = projectAttempt(fixtures.project, true); result.projectSaveUnchanged = projectUnchanged();
    result.project = projectAttempt(fixtures.project, false); result.projectSuccess = result.project.ok && Store.workspace().projects.length === projectBefore.projects + 1 && Store.activeFile().id === 'import-file' && Store.activeFile().blocks[0].html === '<p>项目正文</p>' && Store.activeFile().blocks[0].yOff === 17 && !Store.canUndo() && !Store.canRedo();
    const legacyBefore = Store.workspace().projects.length; result.legacy = projectAttempt(fixtures.legacy, false); result.legacySuccess = result.legacy.ok && Store.workspace().projects.length === legacyBefore + 1 && Store.activeFile().blocks[0].html === '<p>旧正文</p>' && !Store.canUndo() && !Store.canRedo();
    // 修改包事务：失败不得改变完整工作区、历史或存储；成功只提交已持久化候选。
    Store.setWorkspace(JSON.parse(fixtures.valid));
    establishHistory();
    // 直接制造本地漂移，不新增历史项，保留导入前同时存在的 undo/redo。
    Store.activeFile().blocks[0].html = '<p>本地冲突</p>';
    Store.save();
    const packageBefore = { raw: localStorage.getItem('script-timeline-workspace-v2'), exported: Store.exportWorkspaceJSON(), undo: Store.canUndo(), redo: Store.canRedo(), file: Store.activeFile().id };
    const packageUnchanged = () => packageBefore.raw === localStorage.getItem('script-timeline-workspace-v2') && packageBefore.exported === Store.exportWorkspaceJSON() && packageBefore.undo === Store.canUndo() && packageBefore.redo === Store.canRedo() && packageBefore.file === Store.activeFile().id;
    const packageAttempt = (text, failSave) => { const old = localStorage.setItem; if (failSave) localStorage.setItem = () => { throw new Error('forced change-package storage failure'); }; try { return { ok: true, report: Store.applyChangePackageFromText(text) }; } catch (e) { return { ok: false, error: String(e.message || e) }; } finally { localStorage.setItem = old; } };
    result.changeEnvelopeBad = packageAttempt(fixtures.changeEnvelopeBad, false); result.changeEnvelopeBadUnchanged = packageUnchanged();
    result.changeMidFailure = packageAttempt(fixtures.changeMidFailure, false); result.changeMidFailureUnchanged = packageUnchanged();
    result.changeSave = packageAttempt(fixtures.changeValid, true); result.changeSaveUnchanged = packageUnchanged();
    result.changeSuccess = packageAttempt(fixtures.changeValid, false);
    result.changeSuccessValid = result.changeSuccess.ok && result.changeSuccess.report.conflicts.length > 0 && JSON.stringify(result.changeSuccess.report.addedFiles) === JSON.stringify(['pkg-file']) && Store.activeProject().files.some(f => f.id === 'pkg-file' && f.document.html === '<p>新增文件正文</p>') && Store.activeFile().id === 'fixture-file' && Store.activeFile().blocks[0].html === '<p>导入正文</p>' && Store.activeFile().document.html === '<p>导入文档</p>' && Store.activeFile().timeline.beats[0].label === '导入节拍' && Store.activeProject().library.entries.some(e => e.id === 'pkg-entry') && Store.activeProject().outline.nodes.some(n => n.id === 'pkg-outline') && Store.canUndo() && Store.canRedo();
    return result;
  })()`;
  try {
    const result = await win.webContents.executeJavaScript(script, true);
    const bad = ['parse','empty','shape','save','projectParse','projectBad','projectSave','changeEnvelopeBad','changeMidFailure','changeSave'].some(k => result[k].ok) || !result.parseUnchanged || !result.emptyUnchanged || !result.shapeUnchanged || !result.saveUnchanged || !result.valid.ok || !result.validHistoryCleared || result.validFile !== 'fixture-file' || result.validBody !== '<p>固定正文</p>' || !result.missingFilesNormalized || !result.unknown.ok || !result.unknownKept || !result.projectParseUnchanged || !result.projectBadUnchanged || !result.projectSaveUnchanged || !result.projectSuccess || !result.legacySuccess || !result.changeEnvelopeBadUnchanged || !result.changeMidFailureUnchanged || !result.changeSaveUnchanged || !result.changeSuccessValid;
    if (bad) fail(JSON.stringify(result));
    if (!result.validPersistedEqual || result.nestedFailures.some(trial => !trial.ok)) fail('nested activation safety: ' + JSON.stringify(result));
    if (consoleErrors.length || pageErrors.length) fail('console/page errors: ' + JSON.stringify({ consoleErrors, pageErrors }));
    console.log('REAL INDEX IMPORT TEST PASSED');
    clearTimeout(timeout);
    cleanupTempUserData();
    app.exit(0);
  } catch (e) {
    console.error('REAL INDEX IMPORT TEST FAILED:', e.stack || e);
    clearTimeout(timeout);
    cleanupTempUserData();
    app.exit(1);
  }
});
