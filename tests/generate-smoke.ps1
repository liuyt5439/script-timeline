# 从最新 index.html 重新生成冒烟测试页面（保持与真实页面一致）
# 用法：powershell -File tests/generate-smoke.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$src = Get-Content (Join-Path $root 'index.html') -Encoding UTF8 -Raw

$tests = @{
  '_smoke.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const errs = [];
  window.addEventListener('error', e => errs.push(e.message));
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  await sleep(400);
  try {
    document.querySelector('[data-tab="notes"]').click();
    await sleep(150);
    if (document.querySelectorAll('.sticky-note').length < 2) throw new Error('便签未渲染');
    document.getElementById('notes-add').click();
    await sleep(150);
    if (document.querySelectorAll('.sticky-note').length !== 3) throw new Error('新建便签失败');
    document.querySelector('[data-tab="timeline"]').click();
    await sleep(150);
    const ntr = document.querySelectorAll('.track-row').length;
    document.getElementById('tl-add-track').click();
    await sleep(150);
    if (document.querySelectorAll('.track-row').length !== ntr + 1) throw new Error('新增轨道失败');
    const lastRow = document.querySelectorAll('#tl-sidebar .track-row')[document.querySelectorAll('#tl-sidebar .track-row').length - 1];
    if (lastRow && lastRow.getBoundingClientRect().height < 30) throw new Error('新轨道高度异常（不可见/无法操作）');
    const nb0 = document.querySelectorAll('.block').length;
    document.getElementById('tl-add-block').click();
    await sleep(150);
    if (document.getElementById('modal-mask').hidden) throw new Error('弹窗未打开');
    document.getElementById('f-title').value = '测试块';
    document.getElementById('f-start').value = '1.2';
    document.getElementById('f-end').value = '2.0';
    document.getElementById('modal-apply').click();
    await sleep(150);
    if (document.querySelectorAll('.block').length !== nb0 + 1) throw new Error('新建事件块失败');
    document.getElementById('btn-undo').click();
    await sleep(100);
    document.getElementById('btn-undo').click();
    await sleep(100);
    if (document.querySelectorAll('.block').length !== nb0) throw new Error('撤销失败');
    document.getElementById('btn-redo').click();
    await sleep(100);
    document.getElementById('btn-redo').click();
    await sleep(100);
    if (document.querySelectorAll('.block').length !== nb0 + 1) throw new Error('重做失败');
    const z0 = document.getElementById('tl-zoom-label').textContent;
    document.getElementById('tl-zoom-in').click();
    await sleep(80);
    if (z0 === document.getElementById('tl-zoom-label').textContent) throw new Error('缩放失败');
    document.getElementById('tl-fit').click();
    const firstBlock = document.querySelector('.block');
    firstBlock.dispatchEvent(new MouseEvent('click', {bubbles:true}));
    document.getElementById('tl-link-mode').click();
    await sleep(80);
    const dirS = document.querySelectorAll('.dir-picker button');
    if (dirS.length !== 4) throw new Error('起点方向选择器未出现');
    dirS[0].dispatchEvent(new MouseEvent('click', {bubbles:true}));
    await sleep(80);
    if (!Store.state.linkFrom) throw new Error('连线模式未进入');
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
    if (Store.state.linkFrom) throw new Error('Esc 取消连线失败');
    document.querySelector('[data-tab="document"]').click();
    await sleep(150);
    if (!document.getElementById('doc-page').innerHTML.includes('雨夜来信')) throw new Error('文档内容缺失');
    const res = document.createElement('div'); res.id='smoke-result';
    res.textContent = 'SMOKE PASS' + (errs.length ? ' | WARN: ' + errs.join(' ;; ') : '');
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result';
    res.textContent = 'SMOKE FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke2.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  await sleep(400);
  try {
    const beats0 = Store.beats().length;
    const beforeIds = new Set(Store.beats().map(b=>b.id));
    document.getElementById('tl-add-beat').click();
    await sleep(120);
    if (Store.beats().length !== beats0 + 1) throw new Error('插入节点失败');
    const newBeat = Store.beats().find(b => !beforeIds.has(b.id));
    if (!newBeat) throw new Error('找不到新插入的节点');
    if (newBeat.pos !== beats0) throw new Error('无播放头时新节点应插到末尾, 实际 pos=' + newBeat.pos);
    const poss = Store.beats().map(b=>b.pos);
    const even = poss.every((p,i)=> i===0 || Math.abs(p - poss[i-1] - 1) < 1e-6);
    if (!even) throw new Error('插入后未自动均分: ' + poss.join(','));
    // 「在此节点后插入」应插在指定节点之后（回归：曾跑到最前面）
    Timeline.insertBeatAfter('b2');
    await sleep(120);
    const sortedNow = Store.beats().slice().sort((a,b)=>a.pos-b.pos);
    const b2Idx = sortedNow.findIndex(b=>b.id==='b2');
    const afterB2 = sortedNow[b2Idx+1];
    if (!afterB2 || afterB2.label !== '新节点') throw new Error('insertBeatAfter 未插在目标节点之后');
    Store.mutate('清理测试节点', () => {
      const bs = Store.beats();
      const i = bs.findIndex(b => b.id === afterB2.id);
      if (i >= 0) bs.splice(i, 1);
      bs.forEach((b, k) => { b.pos = k; });
    });
    document.getElementById('tl-even-beats').click();
    await sleep(80);
    const lbl = document.querySelector('.beat-label');
    lbl.value = '第0天 00:00';
    lbl.dispatchEvent(new Event('change', {bubbles:true}));
    await sleep(120);
    if (Store.beats()[0].label !== '第0天 00:00') throw new Error('标签编辑失败');
    const b0 = document.querySelector('.block');
    b0.dispatchEvent(new MouseEvent('click', {bubbles:true}));
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'d', ctrlKey:true, bubbles:true}));
    await sleep(120);
    if (document.querySelectorAll('.block').length !== 9) throw new Error('Ctrl+D 复制失败');
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'Delete', bubbles:true}));
    await sleep(120);
    if (document.querySelectorAll('.block').length !== 8) throw new Error('Delete 删除失败');
    const dragBlock = document.querySelector('.block');
    const id0 = dragBlock.dataset.id;
    const start0 = Store.blockById(id0).start;
    const rect = dragBlock.getBoundingClientRect();
    const sx = rect.left + rect.width/2, sy = rect.top + rect.height/2;
    dragBlock.dispatchEvent(new MouseEvent('mousedown', {bubbles:true, clientX:sx, clientY:sy, button:0}));
    document.dispatchEvent(new MouseEvent('mousemove', {bubbles:true, clientX:sx+120, clientY:sy}));
    document.dispatchEvent(new MouseEvent('mouseup', {bubbles:true, clientX:sx+120, clientY:sy}));
    await sleep(120);
    const start1 = Store.blockById(id0).start;
    if (Math.abs(start1 - start0) < 0.5) throw new Error('拖动未生效 ' + start0 + '->' + start1);
    const json = JSON.parse(Store.exportJSON());
    if (!Array.isArray(json.blocks)) throw new Error('导出 JSON 无效');
    const blocks = document.querySelectorAll('.block');
    blocks[0].dispatchEvent(new MouseEvent('click', {bubbles:true}));
    document.getElementById('tl-link-mode').click();
    await sleep(80);
    const dirS = document.querySelectorAll('.dir-picker button');
    if (dirS.length !== 4) throw new Error('起点方向选择器未出现');
    dirS[0].dispatchEvent(new MouseEvent('click', {bubbles:true}));
    await sleep(80);
    if (!Store.state.linkFrom) throw new Error('选方向后未进入连线模式');
    const blocks2 = document.querySelectorAll('.block');
    blocks2[3].dispatchEvent(new MouseEvent('click', {bubbles:true}));
    await sleep(120);
    const dirE = document.querySelectorAll('.dir-picker button');
    if (dirE.length !== 4) throw new Error('终点方向选择器未出现');
    dirE[0].dispatchEvent(new MouseEvent('click', {bubbles:true}));
    await sleep(120);
    if (Store.links().length !== 4) throw new Error('连线创建失败 links=' + Store.links().length);
    if (document.querySelectorAll('#tl-links .link-temp').length !== 0) throw new Error('连线完成后临时虚线残留');
    const newLink = Store.links()[3];
    if (newLink.from !== 'k1' || newLink.to !== blocks2[3].dataset.id) throw new Error('连线端点错误');
    Store.select({type:'link', id: newLink.id});
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'Delete', bubbles:true}));
    await sleep(120);
    if (Store.links().length !== 3) throw new Error('连线删除失败');
    if (!document.querySelector('.rt-file-label')) throw new Error('插入文件按钮缺失');
    document.getElementById('tl-order').click();
    await sleep(80);
    if (Store.state.playhead == null) throw new Error('顺序浏览未设置播放头');
    document.getElementById('tl-focus').click();
    if (!Store.state.focusTrack) throw new Error('聚焦失败');
    document.getElementById('tl-focus').click();
    if (Store.state.focusTrack) throw new Error('取消聚焦失败');
    const res = document.createElement('div'); res.id='smoke-result2';
    res.textContent = 'SMOKE2 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result2';
    res.textContent = 'SMOKE2 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke3.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  await sleep(400);
  try {
    document.getElementById('tl-tag-btn').click();
    await sleep(80);
    if (document.getElementById('context-menu').hidden) throw new Error('标签菜单未打开');
    const tagItem = Array.from(document.querySelectorAll('#context-menu .cm-item')).find(b => b.textContent.includes('主角'));
    if (!tagItem) throw new Error('菜单中没有「主角」标签');
    tagItem.click();
    await sleep(150);
    if (Store.state.trackTag !== '主角') throw new Error('标签追踪未生效');
    if (document.querySelectorAll('.block').length !== 5) throw new Error('追踪主角后应显示 5 个块');
    if (document.getElementById('tag-summary').hidden) throw new Error('专属时间线摘要条未显示');
    if (document.querySelectorAll('#ts-chips .ts-chip').length !== 5) throw new Error('摘要条块数不对');
    document.getElementById('tl-add-block').click();
    await sleep(120);
    document.getElementById('modal-apply').click();
    await sleep(120);
    if (document.querySelectorAll('.block').length !== 6) throw new Error('追踪下新建块后应显示 6 个块');
    const lastBlock = Store.blocks()[Store.blocks().length - 1];
    if (!lastBlock.tags.includes('主角')) throw new Error('新建块未自动带上「主角」标签');
    document.getElementById('ts-exit').click();
    await sleep(120);
    if (Store.state.trackTag) throw new Error('退出追踪失败');
    if (document.querySelectorAll('.block').length !== 9) throw new Error('退出后应显示 9 个块');
    if (!document.querySelector('.b-tag') && !document.querySelector('.b-tag-count')) throw new Error('块上未显示标签');
    document.getElementById('tl-layout').click();
    await sleep(150);
    if (Store.state.layout !== 'v') throw new Error('未切换到纵向');
    if (document.getElementById('tl-vaxis').hidden) throw new Error('纵向时间轴未显示');
    if (!document.getElementById('tl-ruler').hidden) throw new Error('横向标尺未隐藏');
    if (document.querySelectorAll('#tl-vtracks .block').length !== 9) throw new Error('纵向模式下块数不对');
    if (!document.querySelector('#tl-vheader .tv-header-col')) throw new Error('纵向表头未渲染');
    const vtop = document.getElementById('tl-vtop').getBoundingClientRect();
    const srect = document.getElementById('tl-scroll').getBoundingClientRect();
    if (Math.abs(vtop.top - srect.top) > 2 || Math.abs(vtop.left - srect.left) > 2) throw new Error('纵向表头未固定在左上角');
    const vBlock = document.querySelector('#tl-vtracks .block');
    const vid = vBlock.dataset.id;
    const vstart0 = Store.blockById(vid).start;
    const vrect = vBlock.getBoundingClientRect();
    const vx = vrect.left + vrect.width/2, vy = vrect.top + vrect.height/2;
    vBlock.dispatchEvent(new MouseEvent('mousedown', {bubbles:true, clientX:vx, clientY:vy, button:0}));
    document.dispatchEvent(new MouseEvent('mousemove', {bubbles:true, clientX:vx, clientY:vy+120}));
    document.dispatchEvent(new MouseEvent('mouseup', {bubbles:true, clientX:vx, clientY:vy+120}));
    await sleep(120);
    if (Math.abs(Store.blockById(vid).start - vstart0) < 0.5) throw new Error('纵向拖动未生效');
    const vb0 = Store.beats().length;
    document.getElementById('tl-add-beat').click();
    await sleep(120);
    if (Store.beats().length !== vb0 + 1) throw new Error('纵向模式下插入节点失败');
    document.getElementById('tl-layout').click();
    await sleep(150);
    if (Store.state.layout !== 'h') throw new Error('未切回横向');
    const hb = document.querySelector('#tl-tracks .block');
    hb.dispatchEvent(new MouseEvent('dblclick', {bubbles:true}));
    await sleep(120);
    const inp = document.getElementById('f-tags');
    inp.value = '测试标签';
    inp.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true}));
    await sleep(80);
    if (!document.querySelector('.tag-chip')) throw new Error('标签胶囊未添加');
    document.getElementById('modal-apply').click();
    await sleep(120);
    if (!Store.blockById(hb.dataset.id).tags.includes('测试标签')) throw new Error('弹窗保存标签失败');
    const res = document.createElement('div'); res.id='smoke-result3';
    res.textContent = 'SMOKE3 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result3';
    res.textContent = 'SMOKE3 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke4.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  await sleep(400);
  try {
    // 横向：拖动第一条剧情线的行高手柄
    const t1 = Store.trackOf('t1');
    const laneH0 = t1.laneH;
    const h0 = document.querySelector('.track-area').getBoundingClientRect().height;
    const hr = document.querySelector('.track-resize-h');
    const hrRect = hr.getBoundingClientRect();
    const hx = hrRect.left + hrRect.width / 2, hy = hrRect.top + hrRect.height / 2;
    hr.dispatchEvent(new MouseEvent('mousedown', {bubbles:true, clientX:hx, clientY:hy, button:0}));
    document.dispatchEvent(new MouseEvent('mousemove', {bubbles:true, clientX:hx, clientY:hy+40}));
    document.dispatchEvent(new MouseEvent('mouseup', {bubbles:true, clientX:hx, clientY:hy+40}));
    await sleep(120);
    if (!(t1.laneH >= laneH0 + 30)) throw new Error('横向行高未调整: ' + t1.laneH);
    const h1 = document.querySelector('.track-area').getBoundingClientRect().height;
    if (h1 <= h0) throw new Error('横向行高未体现在渲染上');
    // 撤销一次应恢复
    document.getElementById('btn-undo').click();
    await sleep(120);
    const t1b = Store.trackOf('t1');
    if (t1b.laneH !== laneH0) throw new Error('行高调整未进入撤销历史');
    // 纵向：拖动第一条剧情线的列宽手柄
    document.getElementById('tl-layout').click();
    await sleep(150);
    const laneW0 = t1b.laneW;
    const vr = document.querySelector('#tl-vtracks .track-resize-v');
    const vrRect = vr.getBoundingClientRect();
    const vx = vrRect.left + vrRect.width / 2, vy = vrRect.top + vrRect.height / 2;
    vr.dispatchEvent(new MouseEvent('mousedown', {bubbles:true, clientX:vx, clientY:vy, button:0}));
    document.dispatchEvent(new MouseEvent('mousemove', {bubbles:true, clientX:vx+40, clientY:vy}));
    document.dispatchEvent(new MouseEvent('mouseup', {bubbles:true, clientX:vx+40, clientY:vy}));
    await sleep(120);
    if (!(t1b.laneW >= laneW0 + 30)) throw new Error('纵向列宽未调整: ' + t1b.laneW);
    const colW = document.querySelector('#tl-vtracks .track-col').getBoundingClientRect().width;
    if (colW <= 170) throw new Error('纵向列宽未体现在渲染上');
    const res = document.createElement('div'); res.id='smoke-result4';
    res.textContent = 'SMOKE4 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result4';
    res.textContent = 'SMOKE4 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke5.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  await sleep(400);
  try {
    const ws0 = Store.workspace();
    if (ws0.projects.length !== 1) throw new Error('示例工作区项目数不对: ' + ws0.projects.length);
    const ap0 = Store.activeProject();
    if (ap0.files.length !== 2) throw new Error('示例文件数不对: ' + ap0.files.length);
    if (document.querySelectorAll('#pp-project-list .pp-project').length !== 1) throw new Error('项目列表未渲染');
    if (document.querySelectorAll('#pp-file-tree .pp-file').length !== 2) throw new Error('文件树未渲染: ' + document.querySelectorAll('#pp-file-tree .pp-file').length);
    const p2 = Store.createProject('第二项目');
    if (Store.workspace().projects.length !== 2) throw new Error('新建项目失败');
    if (Store.activeProject().id !== p2.id) throw new Error('未自动切换到新项目');
    if (document.querySelectorAll('#pp-project-list .pp-project').length !== 2) throw new Error('面板未刷新项目数');
    const fd = Store.createFolder(Store.activeProject().id, '分镜');
    const nf = Store.createFile(Store.activeProject().id, '第一场', fd.id);
    if (Store.activeFile().id !== nf.id) throw new Error('新建文件未打开');
    if (nf.folderId !== fd.id) throw new Error('文件未放入文件夹');
    Store.setFileTags(nf.id, ['分镜A', '分镜B']);
    const tags = Store.allFileTags();
    if (!tags.some(t => t.name === '分镜A')) throw new Error('文件标签未生效');
    Store.setActiveFile('f1', 'p1');
    if (Store.activeFile().id !== 'f1') throw new Error('切换文件失败');
    if (Store.state.project.blocks.length !== 8) throw new Error('切换后时间轴数据不对');
    const oldJson = JSON.stringify({ version:1, meta:{title:'旧剧本'}, timeline:{beats:[{id:'b1',pos:0,label:'开始'},{id:'b2',pos:1,label:'结束'}],zoom:1}, tracks:[], blocks:[], links:[], document:{html:''}, notes:[] });
    Store.importJSON(oldJson);
    if (Store.workspace().projects.length !== 3) throw new Error('导入项目失败');
    if (Store.activeFile().meta.title !== '旧剧本') throw new Error('导入后未打开新文件');
    const wsJson = JSON.parse(Store.exportWorkspaceJSON());
    if (!Array.isArray(wsJson.projects) || wsJson.projects.length !== 3) throw new Error('工作区导出无效');
    document.querySelector('#pp-project-list .pp-project').dispatchEvent(new MouseEvent('click', {bubbles:true}));
    await sleep(150);
    if (Store.activeProject().id !== 'p1') throw new Error('面板点击切换项目失败');
    if (document.getElementById('tag-summary')) {}  // 面板存在性
    const res = document.createElement('div'); res.id='smoke-result5';
    res.textContent = 'SMOKE5 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result5';
    res.textContent = 'SMOKE5 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke6.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  const drag = (el, dx, dy) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width/2, y = r.top + r.height/2;
    el.dispatchEvent(new MouseEvent('mousedown', {bubbles:true, clientX:x, clientY:y, button:0}));
    document.dispatchEvent(new MouseEvent('mousemove', {bubbles:true, clientX:x+dx, clientY:y+dy}));
    document.dispatchEvent(new MouseEvent('mouseup', {bubbles:true, clientX:x+dx, clientY:y+dy}));
  };
  await sleep(400);
  try {
    const t1 = Store.trackOf('t1');
    // 1. 横向：拖侧边栏行底手柄
    const h0 = t1.laneH;
    drag(document.querySelector('.track-row .track-resize-h'), 0, 30);
    await sleep(120);
    if (!(t1.laneH >= h0 + 20)) throw new Error('侧边栏手柄拖动无效: ' + t1.laneH);
    // 2. 横向：拖轨道区底部手柄
    drag(document.querySelector('.track-area .track-resize-h'), 0, 30);
    await sleep(120);
    if (!(t1.laneH >= h0 + 40)) throw new Error('轨道区手柄拖动无效: ' + t1.laneH);
    // 3. 纵向：拖表头右缘手柄
    document.getElementById('tl-layout').click();
    await sleep(150);
    const laneW0 = t1.laneW;
    drag(document.querySelector('#tl-vheader .track-resize-v'), 30, 0);
    await sleep(120);
    if (!(t1.laneW >= laneW0 + 20)) throw new Error('表头手柄拖动无效: ' + t1.laneW);
    // 4. 纵向：拖列右缘手柄
    drag(document.querySelector('#tl-vtracks .track-resize-v'), 30, 0);
    await sleep(120);
    if (!(t1.laneW >= laneW0 + 40)) throw new Error('列手柄拖动无效: ' + t1.laneW);
    // 回到横向
    document.getElementById('tl-layout').click();
    await sleep(150);
    if (Store.state.layout !== 'h') throw new Error('未能回到横向');
    // 5. 自动填满：内容很小时切换方向应自动放大
    Store.mutateSilent(p => {
      p.timeline.beats = [{id:'b1',pos:0,label:'开始'},{id:'b2',pos:1,label:'结束'}];
      p.tracks = []; p.blocks = []; p.links = [];
    }, {skipRefresh:true});
    Timeline.refresh();
    const z0 = Timeline.zoom();
    document.getElementById('tl-layout').click();   // 纵向
    await sleep(200);
    if (!(Timeline.zoom() > z0)) throw new Error('切换纵向未自动放大填满: ' + z0 + ' -> ' + Timeline.zoom());
    document.getElementById('tl-layout').click();   // 横向
    await sleep(200);
    if (Store.state.layout !== 'h') throw new Error('切回横向失败');
    const res = document.createElement('div'); res.id='smoke-result6';
    res.textContent = 'SMOKE6 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result6';
    res.textContent = 'SMOKE6 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke7.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  const uerrs = [];
  window.addEventListener('error', e => uerrs.push(e.message));
  await sleep(400);
  try {
    // 资料库：数据模型
    const lib0 = Store.library();
    if (!lib0 || !Array.isArray(lib0.entries)) throw new Error('资料库数据未初始化');
    if (lib0.entries.length < 6) throw new Error('示例资料库条目数不对: ' + lib0.entries.length);
    if (lib0.categories.length < 8) throw new Error('示例分类数不对: ' + lib0.categories.length);
    if (!Store.libEntryById('e1')) throw new Error('示例条目 e1 缺失');
    if (!Store.libEntryById('e5')) throw new Error('示例条目 e5 缺失');
    if (!Store.LIB_TEMPLATES.character || Store.LIB_TEMPLATES.character.fields.length !== 7) throw new Error('角色卡模板字段缺失');
    if (Store.blocks().some(b => !Array.isArray(b.refs))) throw new Error('示例事件块缺少 refs');
    const sr = Store.searchProject('雨伞');
    if (!sr.entries.length || !sr.blocks.length) throw new Error('全局检索未命中: ' + JSON.stringify({e:sr.entries.length,b:sr.blocks.length}));
    // 打开资料库页
    document.querySelector('[data-tab="library"]').click();
    await sleep(200);
    if (document.querySelectorAll('#lib-cats .lib-cat').length < 10) throw new Error('分类树未渲染');
    if (document.querySelectorAll('#lib-list .lib-entry').length < 6) throw new Error('条目列表未渲染');
    // 打开一条条目
    const first = document.querySelector('#lib-list .lib-entry');
    first.dispatchEvent(new MouseEvent('click', {bubbles:true}));
    await sleep(150);
    if (!$('#le-name')) throw new Error('条目编辑器未打开');
    if (!$('#le-template')) throw new Error('模板选择缺失');
    if ($('#le-fields .le-field') === null) throw new Error('字段区缺失');
    if (first.dataset.id === 'e2' && !document.querySelector('.le-blk')) throw new Error('反向链接区未渲染');
    if (typeof Library.showBlockRefs !== 'function' || typeof Library.openEntry !== 'function') throw new Error('资料库跳转工具缺失');
    Library.openEntry('e5');
    await sleep(150);
    if (!$('#le-name') || $('#le-name').value.indexOf('旧雨伞') < 0) throw new Error('openEntry 跳转失败');
    // 新建条目 + 切换为角色卡
    const n0 = Store.library().entries.length;
    document.getElementById('lib-new-entry').click();
    await sleep(150);
    if (Store.library().entries.length !== n0 + 1) throw new Error('新建条目失败 n0=' + n0 + ' now=' + Store.library().entries.length + ' (uerr: ' + uerrs.join(' ;; ') + ')');
    const tmpl = document.getElementById('le-template');
    tmpl.value = 'character';
    tmpl.dispatchEvent(new Event('change', {bubbles:true}));
    await sleep(150);
    if (document.querySelectorAll('#le-fields .le-field').length !== 7) throw new Error('切换角色卡后应有 7 个字段, 实际 ' + document.querySelectorAll('#le-fields .le-field').length);
    // 添加标签
    const tagInp = document.getElementById('le-tags-input');
    if (!tagInp) throw new Error('标签输入框缺失');
    tagInp.value = '测试标签';
    tagInp.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true}));
    await sleep(150);
    const added = Store.library().entries[Store.library().entries.length - 1];
    if (!document.querySelector('.le-chip')) throw new Error('标签胶囊未添加 tags=' + JSON.stringify(added.tags) + ' (uerr: ' + uerrs.join(' ;; ') + ')');
    if (!added.tags.includes('测试标签')) throw new Error('标签未保存');
    if (added.template !== 'character') throw new Error('模板未保存');
    // 删除刚建的条目
    Store.deleteLibEntry(added.id);
    if (Store.library().entries.length !== n0) throw new Error('删除条目失败');
    // 事件块弹窗关联资料
    document.querySelector('[data-tab="timeline"]').click();
    await sleep(150);
    const b = document.querySelector('.block');
    if (!b || !b.querySelector('.b-refs')) throw new Error('事件块缺少 📚 关联标记');
    b.dispatchEvent(new MouseEvent('dblclick', {bubbles:true}));
    await sleep(120);
    if (!$('#f-refs')) throw new Error('弹窗缺少关联资料输入');
    const refInp = document.getElementById('f-refs');
    refInp.value = '旧雨伞';
    refInp.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true}));
    await sleep(120);
    if (document.querySelectorAll('#f-refs-chips .ref-chip').length < 1) throw new Error('关联资料胶囊未添加');
    document.getElementById('modal-apply').click();
    await sleep(120);
    if (!Store.blockById(b.dataset.id).refs.includes('e5')) throw new Error('事件块关联资料未保存');
    const res = document.createElement('div'); res.id='smoke-result7';
    res.textContent = 'SMOKE7 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result7';
    res.textContent = 'SMOKE7 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke8.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  const uerrs = [];
  window.addEventListener('error', e => uerrs.push(e.message));
  await sleep(400);
  try {
    const o0 = Store.outline();
    if (!o0 || !Array.isArray(o0.nodes) || o0.nodes.length < 8) throw new Error('示例大纲未初始化: ' + (o0 && o0.nodes.length));
    // 打开大纲页（树形）
    document.querySelector('[data-tab="outline"]').click();
    await sleep(200);
    if (document.querySelectorAll('#out-tree .out-row').length !== o0.nodes.length) throw new Error('树形行数不对: ' + document.querySelectorAll('#out-tree .out-row').length);
    // 新建幕 → 可撤销/重做
    const n0 = Store.outline().nodes.length;
    document.getElementById('out-add-act').click();
    await sleep(150);
    if (Store.outline().nodes.length !== n0 + 1) throw new Error('新建幕失败');
    document.getElementById('btn-undo').click();
    await sleep(120);
    if (Store.outline().nodes.length !== n0) throw new Error('大纲撤销失败: ' + Store.outline().nodes.length);
    document.getElementById('btn-redo').click();
    await sleep(120);
    if (Store.outline().nodes.length !== n0 + 1) throw new Error('大纲重做失败');
    // 删除刚建的幕（保持示例干净）
    const last = Store.outline().nodes[Store.outline().nodes.length - 1];
    Store.deleteOutlineNode(last.id);
    if (Store.outline().nodes.length !== n0) throw new Error('删除幕失败');
    // 层级查询
    const o2 = Store.outlineNodeById('o2');
    if (!o2 || Store.outlineChildren('o2').length !== 2) throw new Error('章节子节点查询失败');
    // 移动节点：把 o6 章节移入第二幕 o2
    Store.moveOutlineNode('o6', 'o2', 'inside');
    await sleep(120);
    if (Store.outlineNodeById('o6').parent !== 'o2') throw new Error('移动节点到其它幕失败');
    Store.moveOutlineNode('o6', 'o5', 'inside'); // 移回
    if (Store.outlineNodeById('o6').parent !== 'o5') throw new Error('移回失败');
    // 幕色继承
    Store.setOutlineColor('o5', '#22c55e');
    if (Store.outlineEffectiveColor(Store.outlineNodeById('o6')) !== '#22c55e') throw new Error('幕色未被子节点继承');
    // 卡片墙
    const topBefore = Store.outlineTop().map(n => n.id + ':' + n.type).join(',');
    const allNodes = Store.outline().nodes.map(n => n.id + '[' + n.type + ',p=' + n.parent + ']').join(' ');
    document.getElementById('out-view-board').click();
    await sleep(150);
    const colN = document.querySelectorAll('#out-board .out-col').length;
    if (colN < 2) throw new Error('卡片墙列数不对: ' + colN + ' top=' + topBefore + ' all=' + allNodes + ' (uerr: ' + uerrs.join(' ;; ') + ')');
    if (!document.querySelector('#out-board .out-premise')) throw new Error('前提横幅未渲染');
    if (document.querySelectorAll('#out-board .out-card').length < 3) throw new Error('卡片墙卡片未渲染');
    // 静默更新梗概
    Store.mutateLibSilent((lib, ol) => {
      const t = ol.nodes.find(x => x.id === 'o3');
      if (t) t.summary = '测试梗概';
    }, {skipRefresh:true});
    if (Store.outlineNodeById('o3').summary !== '测试梗概') throw new Error('梗概更新失败');
    const res = document.createElement('div'); res.id='smoke-result8';
    res.textContent = 'SMOKE8 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result8';
    res.textContent = 'SMOKE8 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke9.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  const drag = (el, dx, dy, shift) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width/2, y = r.top + r.height/2;
    el.dispatchEvent(new MouseEvent('mousedown', {bubbles:true, clientX:x, clientY:y, button:0, shiftKey:!!shift}));
    document.dispatchEvent(new MouseEvent('mousemove', {bubbles:true, clientX:x+dx, clientY:y+dy, shiftKey:!!shift}));
    document.dispatchEvent(new MouseEvent('mouseup', {bubbles:true, clientX:x+dx, clientY:y+dy, shiftKey:!!shift}));
  };
  const near = (a, b, eps) => Math.abs(a - b) < (eps == null ? 0.02 : eps);
  const center = b => (b.start + b.end) / 2;
  await sleep(400);
  try {
    if (Store.state.linkedMode !== true) throw new Error('默认应为联动模式');
    if (!document.getElementById('tl-beat-link')) throw new Error('联动模式按钮缺失');
    // 重置为受控时间线，并给事件块明确标注时间点（块中点对齐时间点）
    Store.mutateSilent(p => {
      p.timeline.beats = [
        {id:'b1', pos:0, label:'T0'},
        {id:'b2', pos:1, label:'T1'},
        {id:'b3', pos:2, label:'T2'},
        {id:'b4', pos:3, label:'T3'},
      ];
      p.tracks = [{id:'t1', name:'线1', color:'#4f8cff', laneH:52, laneW:170}];
      p.blocks = [
        {id:'x1', trackId:'t1', type:'event', title:'X1', html:'', beatId:'b3', offset:0, duration:0.4, start:1.8, end:2.2, color:'', note:'', tags:[], refs:[]},
        {id:'x2', trackId:'t1', type:'event', title:'X2', html:'', beatId:'b3', offset:0, duration:0.3, start:1.85, end:2.15, color:'', note:'', tags:[], refs:[]},
        {id:'x3', trackId:'t1', type:'event', title:'X3', html:'', beatId:'b2', offset:0, duration:0.3, start:0.85, end:1.15, color:'', note:'', tags:[], refs:[]},
        {id:'x4', trackId:'t1', type:'event', title:'X4', html:'', beatId:'b4', offset:0.2, duration:0.4, start:3, end:3.4, color:'', note:'', tags:[], refs:[]},
      ];
      p.links = [];
    }, {skipRefresh:true});
    Store.resyncBlocks();
    Timeline.refresh();
    await sleep(120);
    // 0. 居中对齐：块中点应位于其标注的时间点上
    if (!near(center(Store.blockById('x1')), Store.beatById('b3').pos, 0.02)) throw new Error('块中点未对齐时间点: x1.center=' + center(Store.blockById('x1')));
    // 1. 拖动 x1（标注在 T2）→ T2、x1、x2 一起移动；x3（T1）、x4（T3）不动
    drag($('.block[data-id="x1"]'), 60, 0);
    await sleep(150);
    const b3 = Store.beatById('b3'), b4 = Store.beatById('b4');
    if (!near(b3.pos, 2.55, 0.03)) throw new Error('拖动事件块应带动其时间点: b3=' + b3.pos);
    if (!near(center(Store.blockById('x1')), b3.pos, 0.03)) throw new Error('块中点应自动定位到时间点: x1=' + center(Store.blockById('x1')));
    if (!near(center(Store.blockById('x2')), b3.pos, 0.03)) throw new Error('同一时间点的另一事件应一起移动: x2=' + center(Store.blockById('x2')));
    if (!near(center(Store.blockById('x3')), 1, 0.02)) throw new Error('其它时间点的事件不应移动: x3=' + center(Store.blockById('x3')));
    if (!near(center(Store.blockById('x4')), 3.2, 0.02)) throw new Error('其它时间点的事件不应移动: x4=' + center(Store.blockById('x4')));
    if (!(b3.pos < b4.pos)) throw new Error('时间点不应跨越相邻节点');
    // 1.5 上下拖动 = 手动排道（时间不变）
    const b3p15 = Store.beatById('b3').pos, c15 = center(Store.blockById('x1'));
    drag($('.block[data-id="x1"]'), 0, 56);
    await sleep(150);
    if (!(Store.blockById('x1').lane >= 1)) throw new Error('上下拖动未改变排道: lane=' + Store.blockById('x1').lane);
    if (!near(center(Store.blockById('x1')), c15, 0.02)) throw new Error('排道拖动不应改变时间');
    if (Store.beatById('b3').pos !== b3p15) throw new Error('排道拖动不应改变时间点');
    // 1.6 恢复自动排道
    Store.mutate('恢复自动', () => { Store.blockById('x1').lane = null; });
    await sleep(100);
    if (Store.blockById('x1').lane != null) throw new Error('恢复自动排道失败');
    // 2. 大幅拖动：T2 被卡在 T3 之前，永不跨越；块仍自动定位
    drag($('.block[data-id="x1"]'), 300, 0);
    await sleep(150);
    const b3p2 = Store.beatById('b3').pos;
    if (!(b3p2 < Store.beatById('b4').pos)) throw new Error('大幅拖动后时间点跨越了相邻节点');
    if (!near(center(Store.blockById('x1')), b3p2, 0.03)) throw new Error('大幅拖动后块未跟随时间点');
    // 3. Shift 拖动 = 独立：只移动 x2，时间点与其它块不动
    const b3p3 = Store.beatById('b3').pos, x1c3 = center(Store.blockById('x1')), x2c3 = center(Store.blockById('x2'));
    drag($('.block[data-id="x2"]'), -40, 0, true);
    await sleep(150);
    if (Math.abs(center(Store.blockById('x2')) - x2c3) < 0.2) throw new Error('Shift 独立拖动未生效');
    if (Store.beatById('b3').pos !== b3p3) throw new Error('Shift 独立拖动不应改变时间点');
    if (Math.abs(center(Store.blockById('x1')) - x1c3) > 0.01) throw new Error('Shift 独立拖动不应带动其它事件');
    // 4. 拖动时间点本身（抓柄）→ 它标注的事件块一起走
    const b2g = document.querySelector('.beat-marker[data-id="b2"] .beat-grabber');
    if (!b2g) throw new Error('找不到时间点抓柄');
    const b2p0 = Store.beatById('b2').pos;
    drag(b2g, 55, 0);
    await sleep(150);
    const b2p = Store.beatById('b2').pos;
    if (!near(b2p, b2p0 + 0.5, 0.05)) throw new Error('拖动时间点未移动: b2=' + b2p);
    if (!near(center(Store.blockById('x3')), b2p, 0.03)) throw new Error('时间点上的事件应跟随: x3=' + center(Store.blockById('x3')));
    if (!near(center(Store.blockById('x1')), Store.beatById('b3').pos, 0.03)) throw new Error('其它时间点事件不应移动');
    // 5. L 键切换独立模式：拖动只移动块，时间点不动
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'l', bubbles:true}));
    await sleep(80);
    if (Store.state.linkedMode !== false) throw new Error('L 键切换失败');
    const b3p5 = Store.beatById('b3').pos, x1c5 = center(Store.blockById('x1'));
    drag($('.block[data-id="x1"]'), 40, 0);
    await sleep(150);
    if (Math.abs(center(Store.blockById('x1')) - x1c5) < 0.15) throw new Error('独立模式拖动未生效');
    if (Store.beatById('b3').pos !== b3p5) throw new Error('独立模式拖动不应改变时间点');
    // 6. 按钮切回联动
    document.getElementById('tl-beat-link').click();
    await sleep(80);
    if (Store.state.linkedMode !== true) throw new Error('按钮切换联动失败');
    // 7. 方向键微调 = 始终独立
    const b3p7 = Store.beatById('b3').pos, x1c7 = center(Store.blockById('x1'));
    Store.select({type:'block', id:'x1'});
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true}));
    await sleep(120);
    if (center(Store.blockById('x1')) === x1c7) throw new Error('方向键微调未生效');
    if (Store.beatById('b3').pos !== b3p7) throw new Error('方向键微调不应改变时间点');
    // 8. 弹窗里可查看 / 修改「标注时间点」，改后块自动定位
    const x1b8 = Store.blockById('x1');
    $('.block[data-id="x1"]').dispatchEvent(new MouseEvent('dblclick', {bubbles:true}));
    await sleep(120);
    const fb = document.getElementById('f-beat');
    if (!fb) throw new Error('弹窗缺少标注时间点下拉框');
    if (fb.value !== x1b8.beatId) throw new Error('弹窗标注时间点显示错误');
    fb.value = 'b2';
    fb.dispatchEvent(new Event('change', {bubbles:true}));
    document.getElementById('modal-apply').click();
    await sleep(120);
    const x1b9 = Store.blockById('x1');
    if (x1b9.beatId !== 'b2') throw new Error('标注时间点未保存');
    if (!near(center(x1b9), Store.beatById('b2').pos, 0.02)) throw new Error('改标注后块中点未定位到新时间点');
    // 9. 均分后块自动重新定位到自己的时间点
    Timeline.evenBeats();
    await sleep(120);
    const nb = Store.beats().slice().sort((a,c)=>a.pos-c.pos);
    if (!(nb.every((be,i)=> i===0 || Math.abs(be.pos - nb[i-1].pos - 1) < 1e-6))) throw new Error('均分失败');
    const x1b = Store.blockById('x1');
    if (!near(center(x1b), Store.beatById(x1b.beatId).pos + (x1b.offset||0), 0.03)) throw new Error('均分后块未自动定位到时间点');
    const res = document.createElement('div'); res.id='smoke-result9';
    res.textContent = 'SMOKE9 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result9';
    res.textContent = 'SMOKE9 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke10.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  await sleep(400);
  try {
    // 时间轴内资料小窗
    document.querySelector('[data-tab="timeline"]').click();
    await sleep(150);
    const badge = $('.block[data-id="k1"] .b-refs');
    if (!badge) throw new Error('事件块缺少 📚 角标');
    badge.dispatchEvent(new MouseEvent('click', {bubbles:true}));
    await sleep(150);
    const panel = document.getElementById('ref-panel');
    if (panel.hidden) throw new Error('资料小窗未打开');
    if (!document.getElementById('tab-timeline').classList.contains('active')) throw new Error('打开小窗不应离开时间轴');
    const chips = document.querySelectorAll('#ref-panel-chips .rp-chip');
    if (chips.length < 2) throw new Error('小窗应显示全部关联条目: ' + chips.length);
    if (!$('#rp-title') || $('#rp-title').textContent.indexOf('沈砚') < 0) throw new Error('小窗标题未显示条目名: ' + ($('#rp-title')||{}).textContent);
    // 小窗内切换到第二个关联
    chips[1].dispatchEvent(new MouseEvent('click', {bubbles:true}));
    await sleep(120);
    if ($('#rp-title').textContent.indexOf('旧雨伞') < 0) throw new Error('小窗内切换关联失败');
    // 小窗内点资料库中的引用 → 在小窗内继续切换
    const inRef = $('#ref-panel-body .rp-html a.lib-ref') || $('#ref-panel-body .rp-refs .rp-chip');
    if (inRef) {
      inRef.dispatchEvent(new MouseEvent('click', {bubbles:true}));
      await sleep(120);
      if (panel.hidden) throw new Error('小窗内引用切换不应关闭小窗');
    }
    // 打开资料库：跳转到资料库页并打开该条目
    document.getElementById('rp-open-lib').click();
    await sleep(150);
    if (!panel.hidden) throw new Error('打开资料库后小窗应关闭');
    if (!document.getElementById('tab-library').classList.contains('active')) throw new Error('未跳转到资料库页');
    if (!$('#le-name') || $('#le-name').value.indexOf('旧雨伞') < 0) throw new Error('资料库未打开对应条目');
    // 文档里的 @引用 点击 → 跳转资料库
    document.querySelector('[data-tab="document"]').click();
    await sleep(150);
    const doc = document.getElementById('doc-page');
    doc.innerHTML = '<p>测试：点击 <a class="lib-ref" data-ref="e1">@沈砚（主角）</a> 应跳转资料库。</p>';
    doc.querySelector('a.lib-ref').dispatchEvent(new MouseEvent('click', {bubbles:true}));
    await sleep(150);
    if (!document.getElementById('tab-library').classList.contains('active')) throw new Error('文档 @引用 点击未跳转到资料库');
    if (!$('#le-name') || $('#le-name').value.indexOf('沈砚') < 0) throw new Error('文档 @引用 未打开对应条目');
    const res = document.createElement('div'); res.id='smoke-result10';
    res.textContent = 'SMOKE10 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result10';
    res.textContent = 'SMOKE10 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke11.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  await sleep(400);
  try {
    if (!Store.sessionBaselineAt()) throw new Error('会话起点未记录');
    const origDoc = Store.state.project.document.html;
    // 1. 做一批修改
    Store.mutate('测试新增块', () => {
      Store.blocks().push({id:'tblk', trackId:'t1', type:'event', title:'修改包测试块', html:'<p>x</p>', start:0.2, end:0.6, color:'', note:'', tags:[], refs:[], beatId:'b1', offset:0, duration:0.4});
    });
    Store.mutate('测试改节点', () => { Store.beatById('b1').label = '第1天 08:30'; });
    Store.mutateSilent(p => { p.document.html = '<p>修改包测试文档</p>'; }, {skipRefresh:true});
    Store.mutateLib('测试资料条目', lib => {
      lib.entries.push({id:'te1', categoryId:null, name:'修改包条目', template:'', fields:[], html:'', tags:[], refs:[], status:'草稿', summary:'', createdAt:new Date().toISOString(), updatedAt:new Date().toISOString()});
    });
    Store.mutateLib('测试大纲节点', (lib, ol) => {
      ol.nodes.push({id:'to1', parent:null, type:'premise', title:'修改包前提', summary:'', color:'', sort:99});
    });
    await sleep(100);
    // 2. 导出修改包并验证内容
    const pkg = JSON.parse(Store.exportChangePackageJSON());
    if (!pkg || pkg.type !== 'change-package') throw new Error('修改包导出无效');
    const fd = pkg.files && pkg.files.f1;
    if (!fd) throw new Error('修改包缺少文件 f1 的修改');
    if (!(fd.blocks.added||[]).some(b => b.id === 'tblk')) throw new Error('修改包缺少新增事件块');
    if (!(fd.beats.modified||[]).some(m => m.id === 'b1')) throw new Error('修改包缺少节点修改');
    if (!fd.document || fd.document.new.indexOf('修改包测试文档') < 0) throw new Error('修改包缺少文档修改');
    if (!(pkg.library && (pkg.library.entries.added||[]).some(e => e.id === 'te1'))) throw new Error('修改包缺少资料库条目');
    if (!(pkg.outline && (pkg.outline.nodes.added||[]).some(n => n.id === 'to1'))) throw new Error('修改包缺少大纲节点');
    // 3. 撤销这些修改（模拟接收者的干净副本）
    Store.mutate('撤销测试', () => {
      const bs = Store.blocks(); const i = bs.findIndex(b => b.id === 'tblk'); if (i>=0) bs.splice(i,1);
      Store.beatById('b1').label = '第1天 08:00';
    });
    Store.mutateSilent(p => { p.document.html = origDoc; }, {skipRefresh:true});
    Store.mutateLib('撤销资料', lib => { const i = lib.entries.findIndex(e => e.id === 'te1'); if (i>=0) lib.entries.splice(i,1); });
    Store.mutateLib('撤销大纲', (lib, ol) => { const i = ol.nodes.findIndex(n => n.id === 'to1'); if (i>=0) ol.nodes.splice(i,1); });
    Store.resetSessionBaseline();
    // 4. 应用修改包并验证
    const report = Store.applyChangePackage(pkg);
    if (!report.applied.some(s => s.indexOf('新增事件块') >= 0)) throw new Error('导入未应用新增事件块');
    if (!report.applied.some(s => s.indexOf('修改时间节点') >= 0)) throw new Error('导入未应用节点修改');
    if (!report.applied.some(s => s.indexOf('更新文档') >= 0)) throw new Error('导入未应用文档修改');
    if (!report.applied.some(s => s.indexOf('新增资料库条目') >= 0)) throw new Error('导入未应用资料库条目');
    if (!report.applied.some(s => s.indexOf('新增大纲节点') >= 0)) throw new Error('导入未应用大纲节点');
    if (!Store.blockById('tblk')) throw new Error('导入后事件块缺失');
    if (Store.beatById('b1').label !== '第1天 08:30') throw new Error('导入后节点标签未更新');
    if (Store.state.project.document.html.indexOf('修改包测试文档') < 0) throw new Error('导入后文档未更新');
    if (!Store.libEntryById('te1')) throw new Error('导入后资料条目缺失');
    if (!Store.outlineNodeById('to1')) throw new Error('导入后大纲节点缺失');
    // 5. 冲突检测：本地内容被改过，再导入应提示冲突并覆盖
    Store.mutateSilent(p => { p.document.html = '<p>本地改过的内容</p>'; }, {skipRefresh:true});
    const report2 = Store.applyChangePackage(pkg);
    if (!report2.conflicts.some(s => s.indexOf('冲突') >= 0 || s.indexOf('覆盖') >= 0)) throw new Error('冲突未提示');
    if (Store.state.project.document.html.indexOf('修改包测试文档') < 0) throw new Error('冲突后未覆盖为导入内容');
    const res = document.createElement('div'); res.id='smoke-result11';
    res.textContent = 'SMOKE11 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result11';
    res.textContent = 'SMOKE11 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke12.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  await sleep(400);
  try {
    // 打开大纲页
    document.querySelector('[data-tab="outline"]').click();
    await sleep(150);
    // 选中一个节点 → 注释面板出现
    const row = document.querySelector('.out-row[data-id="o2"]');
    if (!row) throw new Error('找不到大纲节点 o2');
    row.dispatchEvent(new MouseEvent('click', {bubbles:true}));
    await sleep(120);
    const panel = document.getElementById('out-note');
    if (panel.hidden) throw new Error('选中节点后注释面板未出现');
    if ($('#on-title').textContent.indexOf('第一幕') < 0) throw new Error('注释面板标题未更新');
    // 写入注释
    const body = document.getElementById('on-body');
    body.innerHTML = '<p>第一幕的扩展注释内容</p>';
    body.dispatchEvent(new Event('input', {bubbles:true}));
    await sleep(450);
    if (Store.outlineNodeById('o2').note.indexOf('扩展注释') < 0) throw new Error('注释未保存');
    // 🗒️ 标记点亮
    const badge = row.querySelector('.out-note-badge');
    if (!badge || !badge.classList.contains('on')) throw new Error('注释标记未点亮');
    // 用 🗒️ 按钮切换节点：面板更新并聚焦编辑器
    const btn = document.querySelector('.out-row[data-id="o3"] .out-ops button[title^="写注释"]');
    if (!btn) throw new Error('找不到注释按钮');
    btn.dispatchEvent(new MouseEvent('click', {bubbles:true}));
    await sleep(120);
    if ($('#on-title').textContent.indexOf('发现信件') < 0) throw new Error('切换节点后注释面板未更新');
    if (document.activeElement !== document.getElementById('on-body')) throw new Error('注释编辑器未聚焦');
    // 关闭
    document.getElementById('on-close').click();
    if (!document.getElementById('out-note').hidden) throw new Error('关闭注释面板失败');
    // 修改包应包含大纲节点的注释修改
    const pkg = JSON.parse(Store.exportChangePackageJSON());
    if (!pkg || !pkg.outline || !(pkg.outline.nodes.modified || []).some(m => m.id === 'o2')) throw new Error('修改包未包含大纲注释');
    const res = document.createElement('div'); res.id='smoke-result12';
    res.textContent = 'SMOKE12 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result12';
    res.textContent = 'SMOKE12 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke13.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  const addViaToolbar = async () => {
    document.getElementById('tl-add-block').click();
    await sleep(120);
    if (document.getElementById('modal-mask').hidden) throw new Error('新建事件块弹窗未打开');
    document.getElementById('modal-apply').click();
    await sleep(120);
  };
  await sleep(400);
  try {
    // 1. 选中 t2 上的事件块后新建 → 应加入 t2
    Store.select({type:'block', id:'k5'});
    await addViaToolbar();
    const nb1 = Store.blocks()[Store.blocks().length-1];
    if (nb1.trackId !== 't2') throw new Error('选中事件块后新建应加入其所在线: ' + nb1.trackId);
    // 2. 选中剧情线 t3 后新建 → 应加入 t3
    Store.select({type:'track', id:'t3'});
    await addViaToolbar();
    const nb2 = Store.blocks()[Store.blocks().length-1];
    if (nb2.trackId !== 't3') throw new Error('选中剧情线后新建应加入该线: ' + nb2.trackId);
    // 3. 聚焦 t1（且无选中）后新建 → 应加入 t1
    Store.select(null);
    Store.state.focusTrack = 't1';
    Timeline.refresh();
    await addViaToolbar();
    const nb3 = Store.blocks()[Store.blocks().length-1];
    if (nb3.trackId !== 't1') throw new Error('聚焦线后新建应加入聚焦线: ' + nb3.trackId);
    Store.state.focusTrack = null;
    // 4. 弹窗内可直接切换剧情线
    const kb = document.querySelector('.block[data-id="k1"]');
    kb.dispatchEvent(new MouseEvent('dblclick', {bubbles:true}));
    await sleep(120);
    const ts = document.getElementById('f-track');
    if (!ts) throw new Error('弹窗缺少剧情线下拉框');
    if (ts.options.length < 3) throw new Error('剧情线下拉选项不足');
    ts.value = 't3';
    ts.dispatchEvent(new Event('change', {bubbles:true}));
    document.getElementById('modal-apply').click();
    await sleep(120);
    if (Store.blockById('k1').trackId !== 't3') throw new Error('弹窗切换剧情线失败');
    const res = document.createElement('div'); res.id='smoke-result13';
    res.textContent = 'SMOKE13 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result13';
    res.textContent = 'SMOKE13 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke14.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  await sleep(400);
  try {
    // 1. 事件块弹窗内容过高时可滚动到底部（批注可见）
    const first = document.querySelector('.block');
    first.dispatchEvent(new MouseEvent('dblclick', {bubbles:true}));
    await sleep(120);
    const fTags = document.getElementById('f-tags');
    for (let i = 0; i < 25; i++) {
      fTags.value = '滚动标签' + i;
      fTags.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true}));
    }
    document.getElementById('f-note').value = '很长的批注用于撑高弹窗内容\n'.repeat(30);
    await sleep(200);
    const mb = document.getElementById('modal-body');
    if (!(mb.scrollHeight > mb.clientHeight + 20)) throw new Error('弹窗内容过高时未出现滚动: client=' + mb.clientHeight + ' scroll=' + mb.scrollHeight);
    mb.scrollTop = mb.scrollHeight;
    await sleep(120);
    const modal = document.getElementById('modal');
    const mr = modal.getBoundingClientRect();
    const note = document.getElementById('modal-note').getBoundingClientRect();
    if (note.bottom > mr.bottom + 2) throw new Error('滚动到底后批注仍不可见');
    document.getElementById('modal-cancel').click();
    await sleep(120);
    // 2. 左侧面板文件多时可滚动到标签区
    const ap = Store.activeProject();
    for (let i = 0; i < 25; i++) Store.createFile(ap.id, '滚动文件' + i, null);
    await sleep(200);
    const panel = document.getElementById('project-panel');
    if (!(panel.scrollHeight > panel.clientHeight + 20)) throw new Error('面板未随内容变长: ' + panel.scrollHeight + ' vs ' + panel.clientHeight);
    panel.scrollTop = panel.scrollHeight;
    await sleep(120);
    const tagList = document.getElementById('pp-tag-list');
    const tr = tagList.getBoundingClientRect();
    const pr = panel.getBoundingClientRect();
    if (!(tr.top < pr.bottom + 2)) throw new Error('滚动面板后标签区仍不可达');
    const res = document.createElement('div'); res.id='smoke-result14';
    res.textContent = 'SMOKE14 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result14';
    res.textContent = 'SMOKE14 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke15.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  await sleep(400);
  try {
    // 同时间上下排列的两块 + 一条连线
    Store.mutateSilent(p => {
      p.timeline.beats = [
        {id:'b1', pos:0, label:'T0'}, {id:'b2', pos:1, label:'T1'}, {id:'b3', pos:2, label:'T2'}
      ];
      p.tracks = [
        {id:'t1', name:'主线', color:'#4f8cff', laneH:56, laneW:170},
        {id:'t2', name:'分支', color:'#e879f9', laneH:56, laneW:170}
      ];
      p.blocks = [
        {id:'a1', trackId:'t1', type:'event', title:'上方块', html:'<p></p>', start:1.0, end:1.8, color:'', note:'', tags:[], refs:[], beatId:'b2', offset:0.4, duration:0.8},
        {id:'a2', trackId:'t2', type:'event', title:'下方块', html:'<p></p>', start:1.0, end:1.6, color:'', note:'', tags:[], refs:[], beatId:'b2', offset:0.3, duration:0.6}
      ];
      p.links = [{id:'lk1', from:'a1', to:'a2', fromSide:'bottom', toSide:'left', label:''}];
    }, {skipRefresh:true});
    Timeline.refresh();
    await sleep(250);
    // 默认块高 48
    const h1 = document.querySelector('.block[data-id="a1"]').getBoundingClientRect().height;
    if (Math.round(h1) !== 60) throw new Error('默认块高应为 60，实际 ' + Math.round(h1));
    // 连线：起点在源块正下方、终点在目标左侧中点
    const d = document.querySelector('#tl-links .link-path').getAttribute('d');
    const pm = Tracks.getPosMap();
    const pa = pm.a1, pb = pm.a2;
    const startXY = d.replace(/^M /, '').split(' L ')[0].split(' ').map(Number);
    const endXY = d.trim().split(' ').slice(-2).map(Number);
    if (Math.abs(startXY[0] - (pa.x + pa.w / 2)) > 1 || Math.abs(startXY[1] - (pa.y + pa.h)) > 1) {
      throw new Error('起点不在源块正下方: ' + startXY);
    }
    if (Math.abs(endXY[0] - pb.x) > 1 || Math.abs(endXY[1] - (pb.y + pb.h / 2)) > 1) {
      throw new Error('终点不在目标左侧: ' + endXY);
    }
    // 自定义块高
    Store.mutate('设块高', () => { Store.blockById('a2').bh = 80; });
    await sleep(150);
    const h2 = document.querySelector('.block[data-id="a2"]').getBoundingClientRect().height;
    if (Math.round(h2) !== 80) throw new Error('自定义块高未生效: ' + Math.round(h2));
    // 新块应跟随前面的时间点（而不是后面的）
    Store.mutateSilent(p => {
      p.timeline.beats = [
        {id:'db1', pos:0, label:'9月4日'},
        {id:'db2', pos:1, label:'9月6日'}
      ];
      p.tracks = [{id:'dt1', name:'线', color:'#4f8cff', laneH:68, laneW:170}];
      p.blocks = []; p.links = []; p.document = { html: '' }; p.notes = [];
    }, {skipRefresh:true});
    Timeline.refresh();
    await sleep(120);
    Tracks.addBlock();
    await sleep(150);
    const nb = Store.blocks()[Store.blocks().length - 1];
    if (nb.beatId !== 'db1') throw new Error('新块应跟随前面的时间点: ' + nb.beatId);
    document.getElementById('modal-cancel').click();
    await sleep(80);
    const res = document.createElement('div'); res.id='smoke-result15';
    res.textContent = 'SMOKE15 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result15';
    res.textContent = 'SMOKE15 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
  '_smoke16.html' = @'
(async function(){
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  await sleep(400);
  try {
    Store.mutateSilent(p => {
      p.timeline.beats = [
        {id:'b1', pos:0, label:'T0'}, {id:'b2', pos:1, label:'T1'}, {id:'b3', pos:2, label:'T2'}
      ];
      p.tracks = [
        {id:'t1', name:'主线', color:'#4f8cff', laneH:68, laneW:170},
        {id:'t2', name:'分支', color:'#e879f9', laneH:68, laneW:170}
      ];
      p.blocks = [
        {id:'a1', trackId:'t1', type:'event', title:'上方块', html:'<p></p>', start:1.0, end:1.8, color:'', note:'', tags:[], refs:[], beatId:'b2', offset:0.4, duration:0.8},
        {id:'a2', trackId:'t2', type:'event', title:'下方块', html:'<p></p>', start:1.0, end:1.6, color:'', note:'', tags:[], refs:[], beatId:'b2', offset:0.3, duration:0.6}
      ];
      p.links = [];
    }, {skipRefresh:true});
    Timeline.refresh();
    await sleep(200);
    const pm = Tracks.getPosMap();
    // 1. 锚点方向 bottom → left
    Store.mutate('加线', () => {
      Store.links().push({id:'L1', from:'a1', to:'a2', fromSide:'bottom', toSide:'left', label:'测试标注', color:''});
    });
    await sleep(150);
    const d = document.querySelector('#tl-links .link-path').getAttribute('d');
    const start = d.replace(/^M /,'').split(' L ')[0].split(' ').map(Number);
    const end = d.trim().split(' ').slice(-2).map(Number);
    const A = [pm.a1.x + pm.a1.w/2, pm.a1.y + pm.a1.h];
    const B = [pm.a2.x, pm.a2.y + pm.a2.h/2];
    if (Math.abs(start[0]-A[0])>1 || Math.abs(start[1]-A[1])>1) throw new Error('起点不在下方挂钩: ' + start);
    if (Math.abs(end[0]-B[0])>1 || Math.abs(end[1]-B[1])>1) throw new Error('终点不在左侧挂钩: ' + end);
    // 2. 自定义轨迹严格生效
    Store.mutate('自定义轨迹', () => {
      const l = Store.linkById('L1');
      l.path = [[420, 200], [280, 200], [280, 240]];
    });
    await sleep(150);
    const d2 = document.querySelectorAll('#tl-links .link-path')[0].getAttribute('d');
    if (d2.indexOf(' 420 200 ') < 0) throw new Error('自定义折点未生效: ' + d2);
    // 3. 标注自定义位置
    Store.mutate('标注位置', () => { Store.linkById('L1').labelPos = {x: 350, y: 150}; });
    await sleep(150);
    const lbl = document.querySelector('#tl-links .link-label');
    if (!lbl || Math.abs(parseFloat(lbl.getAttribute('x')) - 350) > 1 || Math.abs(parseFloat(lbl.getAttribute('y')) - 150) > 1) {
      throw new Error('标注自定义位置未生效');
    }
    // 4. 编辑标注内容
    Store.mutate('编辑标注', () => { Store.linkById('L1').label = '改后的标注'; });
    await sleep(150);
    const lbl2 = document.querySelector('#tl-links .link-label');
    if (!lbl2 || lbl2.textContent !== '改后的标注') throw new Error('标注内容未更新');
    const res = document.createElement('div'); res.id='smoke-result16';
    res.textContent = 'SMOKE16 PASS';
    document.body.appendChild(res);
  } catch(e) {
    const res = document.createElement('div'); res.id='smoke-result16';
    res.textContent = 'SMOKE16 FAIL: ' + e.message;
    document.body.appendChild(res);
  }
})();
'@
}

foreach ($name in $tests.Keys) {
  $out = $src -replace '</body>', ('<script>' + $tests[$name] + '</script>' + "`n</body>")
  $outPath = Join-Path $PSScriptRoot $name
  [System.IO.File]::WriteAllText($outPath, $out, [System.Text.Encoding]::UTF8)
  $c = Get-Content $outPath -Encoding UTF8 -Raw
  $c = $c -replace '(href|src)="(css|js|vendor)/', '$1="../$2/'
  [System.IO.File]::WriteAllText($outPath, $c, [System.Text.Encoding]::UTF8)
  Write-Output "generated $name"
}
