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
    const blocks2 = document.querySelectorAll('.block');
    blocks2[3].dispatchEvent(new MouseEvent('click', {bubbles:true}));
    await sleep(120);
    if (Store.links().length !== 4) throw new Error('连线创建失败 links=' + Store.links().length);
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
  await sleep(400);
  try {
    if (Store.state.linkedMode !== true) throw new Error('默认应为联动模式');
    if (!document.getElementById('tl-beat-link')) throw new Error('联动模式按钮缺失');
    // 重置为受控时间线，并给事件块明确标注时间点
    Store.mutateSilent(p => {
      p.timeline.beats = [
        {id:'b1', pos:0, label:'T0'},
        {id:'b2', pos:1, label:'T1'},
        {id:'b3', pos:2, label:'T2'},
        {id:'b4', pos:3, label:'T3'},
      ];
      p.tracks = [{id:'t1', name:'线1', color:'#4f8cff', laneH:52, laneW:170}];
      p.blocks = [
        {id:'x1', trackId:'t1', type:'event', title:'X1', html:'', beatId:'b3', offset:0, duration:0.4, start:2, end:2.4, color:'', note:'', tags:[], refs:[]},
        {id:'x2', trackId:'t1', type:'event', title:'X2', html:'', beatId:'b3', offset:0, duration:0.3, start:2, end:2.3, color:'', note:'', tags:[], refs:[]},
        {id:'x3', trackId:'t1', type:'event', title:'X3', html:'', beatId:'b2', offset:0, duration:0.3, start:1, end:1.3, color:'', note:'', tags:[], refs:[]},
        {id:'x4', trackId:'t1', type:'event', title:'X4', html:'', beatId:'b4', offset:0.2, duration:0.4, start:3.2, end:3.6, color:'', note:'', tags:[], refs:[]},
      ];
      p.links = [];
    }, {skipRefresh:true});
    Store.resyncBlocks();
    Timeline.refresh();
    await sleep(120);
    // 1. 拖动 x1（标注在 T2）→ T2、x1、x2 一起移动；x3（T1）、x4（T3）不动
    drag($('.block[data-id="x1"]'), 60, 0);
    await sleep(150);
    const b3 = Store.beatById('b3'), b4 = Store.beatById('b4');
    if (!near(b3.pos, 2.55, 0.03)) throw new Error('拖动事件块应带动其时间点: b3=' + b3.pos);
    if (!near(Store.blockById('x1').start, b3.pos, 0.03)) throw new Error('块应自动定位到时间点: x1=' + Store.blockById('x1').start);
    if (!near(Store.blockById('x2').start, b3.pos, 0.03)) throw new Error('同一时间点的另一事件应一起移动: x2=' + Store.blockById('x2').start);
    if (!near(Store.blockById('x3').start, 1, 0.02)) throw new Error('其它时间点的事件不应移动: x3=' + Store.blockById('x3').start);
    if (!near(Store.blockById('x4').start, 3.2, 0.02)) throw new Error('其它时间点的事件不应移动: x4=' + Store.blockById('x4').start);
    if (!(b3.pos < b4.pos)) throw new Error('时间点不应跨越相邻节点');
    // 2. 大幅拖动：T2 被卡在 T3 之前，永不跨越；块仍自动定位
    drag($('.block[data-id="x1"]'), 300, 0);
    await sleep(150);
    const b3p2 = Store.beatById('b3').pos;
    if (!(b3p2 < Store.beatById('b4').pos)) throw new Error('大幅拖动后时间点跨越了相邻节点');
    if (!near(Store.blockById('x1').start, b3p2, 0.03)) throw new Error('大幅拖动后块未跟随时间点');
    // 3. Shift 拖动 = 独立：只移动 x2，时间点与其它块不动
    const b3p3 = Store.beatById('b3').pos, x1s3 = Store.blockById('x1').start, x2s3 = Store.blockById('x2').start;
    drag($('.block[data-id="x2"]'), -40, 0, true);
    await sleep(150);
    if (Math.abs(Store.blockById('x2').start - x2s3) < 0.2) throw new Error('Shift 独立拖动未生效');
    if (Store.beatById('b3').pos !== b3p3) throw new Error('Shift 独立拖动不应改变时间点');
    if (Store.blockById('x1').start !== x1s3) throw new Error('Shift 独立拖动不应带动其它事件');
    // 4. 拖动时间点本身（抓柄）→ 它标注的事件块一起走
    const b2g = document.querySelector('.beat-marker[data-id="b2"] .beat-grabber');
    if (!b2g) throw new Error('找不到时间点抓柄');
    const b2p0 = Store.beatById('b2').pos;
    drag(b2g, 55, 0);
    await sleep(150);
    const b2p = Store.beatById('b2').pos;
    if (!near(b2p, b2p0 + 0.5, 0.05)) throw new Error('拖动时间点未移动: b2=' + b2p);
    if (!near(Store.blockById('x3').start, b2p, 0.03)) throw new Error('时间点上的事件应跟随: x3=' + Store.blockById('x3').start);
    if (!near(Store.blockById('x1').start, Store.beatById('b3').pos, 0.03)) throw new Error('其它时间点事件不应移动');
    // 5. L 键切换独立模式：拖动只移动块，时间点不动
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'l', bubbles:true}));
    await sleep(80);
    if (Store.state.linkedMode !== false) throw new Error('L 键切换失败');
    const b3p5 = Store.beatById('b3').pos, x1s5 = Store.blockById('x1').start;
    drag($('.block[data-id="x1"]'), 40, 0);
    await sleep(150);
    if (Math.abs(Store.blockById('x1').start - x1s5) < 0.15) throw new Error('独立模式拖动未生效');
    if (Store.beatById('b3').pos !== b3p5) throw new Error('独立模式拖动不应改变时间点');
    // 6. 按钮切回联动
    document.getElementById('tl-beat-link').click();
    await sleep(80);
    if (Store.state.linkedMode !== true) throw new Error('按钮切换联动失败');
    // 7. 方向键微调 = 始终独立
    const b3p7 = Store.beatById('b3').pos, x1s7 = Store.blockById('x1').start;
    Store.select({type:'block', id:'x1'});
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true}));
    await sleep(120);
    if (Store.blockById('x1').start === x1s7) throw new Error('方向键微调未生效');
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
    if (!near(x1b9.start, Store.beatById('b2').pos, 0.02)) throw new Error('改标注后块未定位到新时间点');
    // 9. 均分后块自动重新定位到自己的时间点
    Timeline.evenBeats();
    await sleep(120);
    const nb = Store.beats().slice().sort((a,c)=>a.pos-c.pos);
    if (!(nb.every((be,i)=> i===0 || Math.abs(be.pos - nb[i-1].pos - 1) < 1e-6))) throw new Error('均分失败');
    const x1b = Store.blockById('x1');
    if (!near(x1b.start, Store.beatById(x1b.beatId).pos + (x1b.offset||0), 0.03)) throw new Error('均分后块未自动定位到时间点');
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
