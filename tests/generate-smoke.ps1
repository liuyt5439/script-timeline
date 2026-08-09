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
    document.getElementById('tl-add-beat').click();
    await sleep(120);
    if (Store.beats().length !== beats0 + 1) throw new Error('插入节点失败');
    const poss = Store.beats().map(b=>b.pos);
    const even = poss.every((p,i)=> i===0 || Math.abs(p - poss[i-1] - 1) < 1e-6);
    if (!even) throw new Error('插入后未自动均分: ' + poss.join(','));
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
