/* ============================================================
   应用入口 app.js
   - 启动装配、标签切换、事件块编辑弹窗、文档页
   - 导入导出、撤销重做、快捷键、顺序浏览、状态栏
   ============================================================ */
'use strict';

window.App = (function () {
  const $ = U.$;
  let modalBlockId = null;
  let orderIdx = -1;
  let docLoaded = false;
  let currentTags = [];

  /* ---------------- 状态栏 ---------------- */
  const Status = {
    update() {
      const ap = Store.activeProject();
      const file = Store.activeFile();
      $('#status-project').textContent = (ap ? ap.name : '') + (file ? ' / ' + file.name : '');
      const pct = Math.round(Timeline.zoom() * 100) + '%';
      $('#status-zoom').textContent = '缩放 ' + pct;
      $('#tl-zoom-label').textContent = pct;
      const ph = Store.state.playhead;
      $('#status-playhead').textContent = ph != null ? '播放头 ' + U.niceTime(ph) : '播放头 未设置';
    },
    saved() {
      const t = new Date();
      const hh = String(t.getHours()).padStart(2, '0');
      const mm = String(t.getMinutes()).padStart(2, '0');
      const ss = String(t.getSeconds()).padStart(2, '0');
      $('#status-save').textContent = '已保存 ' + hh + ':' + mm + ':' + ss;
    },
  };

  function updateUndoRedo() {
    $('#btn-undo').disabled = !Store.canUndo();
    $('#btn-redo').disabled = !Store.canRedo();
  }

  function updateTitle() {
    const file = Store.activeFile();
    const ap = Store.activeProject();
    document.title = '剧本时间轴' + (ap ? ' · ' + ap.name : '') + (file ? ' / ' + file.name : '');
  }

  // 时间轴内容比可视区域小的时候，自动放大填满（避免“堆在上面、下面一大块空白”）
  function fillAxisIfEmpty() {
    const sc = $('#tl-scroll');
    const isV = Store.state.layout === 'v';
    const avail = isV
      ? sc.clientHeight - Timeline.HEADER_H
      : sc.clientWidth - Timeline.SIDEBAR_W;
    if (Timeline.contentWidth() < avail - 6) Timeline.fit();
  }

  /* ---------------- 标签切换 ---------------- */
  function switchTab(name) {
    U.$$('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    U.$$('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + name));
    if (name === 'document') loadDocumentIntoPage();
    if (name === 'notes') Notes.render();
    if (name === 'timeline') Timeline.refresh();
  }

  /* ---------------- 事件块编辑弹窗 ---------------- */
  function openBlockEditor(id, opts) {
    const b = Store.blockById(id);
    if (!b) return;
    modalBlockId = id;
    $('#modal-title').textContent = '编辑事件块';
    $('#f-title').value = b.title || '';
    const typeSel = $('#f-type');
    typeSel.innerHTML = '';
    Store.TYPES.forEach(t => {
      const o = document.createElement('option');
      o.value = t.id;
      o.textContent = t.name;
      typeSel.appendChild(o);
    });
    typeSel.value = b.type;
    $('#f-color').value = Store.blockColor(b);
    $('#f-start').value = b.start;
    $('#f-end').value = b.end;
    $('#f-note').value = b.note || '';
    currentTags = (b.tags || []).slice();
    renderTagChips();
    const rt = $('#block-rt');
    rt.innerHTML = b.html || '<p></p>';
    $('#modal-mask').hidden = false;
    if (opts && opts.focusTag) $('#f-tags').focus();
    else $('#f-title').focus();
    typeSel.onchange = () => {
      const type = Store.typeById(typeSel.value);
      const cur = $('#f-color').value;
      if (!b.color || cur.toLowerCase() === Store.typeById(b.type).color.toLowerCase()) {
        $('#f-color').value = type.color;
      }
    };
  }

  function applyBlockEditor() {
    if (modalBlockId == null) return;
    const b = Store.blockById(modalBlockId);
    if (!b) { closeModal(); return; }
    const start = parseFloat($('#f-start').value);
    const end = parseFloat($('#f-end').value);
    if (!U.isNum(start) || !U.isNum(end) || start < 0 || end <= start) {
      U.toast('开始时间必须小于结束时间且不小于 0', 'err');
      return;
    }
    const title = $('#f-title').value.trim();
    const type = $('#f-type').value;
    const color = $('#f-color').value;
    const note = $('#f-note').value.trim();
    const html = $('#block-rt').innerHTML;
    Store.mutate('编辑事件块', () => {
      b.title = title;
      b.type = type;
      b.color = color.toLowerCase() === Store.typeById(type).color.toLowerCase() ? '' : color;
      b.start = start;
      b.end = end;
      b.note = note;
      b.html = html;
      b.tags = currentTags.slice();
    });
    closeModal();
    U.toast('已保存事件块', 'ok');
  }

  function closeModal() {
    $('#modal-mask').hidden = true;
    modalBlockId = null;
  }

  /* ---------------- 弹窗标签编辑 ---------------- */
  function renderTagChips() {
    const wrap = $('#f-tags-chips');
    if (!wrap) return;
    wrap.innerHTML = '';
    currentTags.forEach(t => {
      const c = document.createElement('span');
      c.className = 'tag-chip';
      c.textContent = t;
      const x = document.createElement('b');
      x.textContent = '×';
      x.title = '移除标签';
      x.addEventListener('click', () => {
        currentTags = currentTags.filter(v => v !== t);
        renderTagChips();
      });
      c.appendChild(x);
      wrap.appendChild(c);
    });
    const dl = $('#tag-suggestions');
    dl.innerHTML = '';
    Store.allTags().forEach(t => {
      const o = document.createElement('option');
      o.value = t.name;
      dl.appendChild(o);
    });
  }

  function addTagFromInput() {
    const inp = $('#f-tags');
    const v = inp.value.trim();
    if (v) {
      v.split(/[,，]/).forEach(t => {
        t = t.trim();
        if (t && !currentTags.includes(t)) currentTags.push(t);
      });
    }
    inp.value = '';
    renderTagChips();
  }

  /* ---------------- 标签追踪 ---------------- */
  function tagMenu(x, y) {
    const tags = Store.allTags();
    const cur = Store.state.trackTag;
    const items = [];
    if (!tags.length && !cur) {
      items.push({ label: '还没有标签：双击事件块，在「标签」一栏里添加', action: () => {} });
    }
    tags.forEach(t => {
      items.push({
        label: (cur === t.name ? '✓ ' : '') + t.name + '  (' + t.count + ' 个事件)',
        action: () => Store.setTrackTag(cur === t.name ? null : t.name),
      });
    });
    if (cur) {
      items.push({ sep: true });
      items.push({ label: '✕ 退出标签追踪', action: () => Store.setTrackTag(null) });
    }
    U.showMenu(x, y, items);
  }

  function renderTagSummary() {
    const tag = Store.state.trackTag;
    const el = $('#tag-summary');
    const btn = $('#tl-tag-btn');
    btn.classList.toggle('active', !!tag);
    btn.textContent = tag ? '🏷️ ' + tag : '🏷️ 标签';
    if (!tag) { el.hidden = true; return; }
    el.hidden = false;
    $('#ts-name').textContent = tag;
    const list = Store.filteredBlocks().slice().sort((a, b) => a.start - b.start);
    $('#ts-count').textContent = '共 ' + list.length + ' 个事件';
    const chips = $('#ts-chips');
    chips.innerHTML = '';
    list.forEach((b, i) => {
      const c = document.createElement('button');
      c.className = 'ts-chip' + (Store.state.selection && Store.state.selection.id === b.id ? ' active' : '');
      c.textContent = (i + 1) + '. ' + (b.title || U.stripHtml(b.html).slice(0, 14) || '未命名');
      c.addEventListener('click', () => {
        Store.select({ type: 'block', id: b.id });
        Timeline.ensureVisible(b.start, 90);
        const bl = U.$('.block[data-id="' + b.id + '"]');
        if (bl) { bl.classList.remove('order-flash'); void bl.offsetWidth; bl.classList.add('order-flash'); }
      });
      chips.appendChild(c);
    });
  }

  function updateLayoutButton() {
    const v = Store.state.layout === 'v';
    $('#tl-layout').textContent = v ? '⇆ 横向' : '⇅ 纵向';
  }

  /* ---------------- 文档页 ---------------- */
  function loadDocumentIntoPage() {
    if (docLoaded) return;
    docLoaded = true;
    const page = $('#doc-page');
    const html = Store.state.project.document.html;
    if (!html || !html.trim()) {
      page.innerHTML = '<h1>' + U.escapeHtml(Store.state.project.meta.title || '我的剧本') + '</h1><p>从这里开始写正文…</p>';
    } else {
      page.innerHTML = html;
    }
  }

  function bindDocument() {
    Editor.buildToolbar($('#doc-toolbar'));
    const page = $('#doc-page');
    page.addEventListener('input', U.debounce(() => {
      Store.mutateSilent(p => { p.document.html = page.innerHTML; }, { skipRefresh: true });
    }, 400));
  }

  /* ---------------- 导入导出 ---------------- */
  function htmlToText(html) {
    const d = document.createElement('div');
    d.innerHTML = html;
    U.$$('br', d).forEach(b => b.replaceWith('\n'));
    U.$$('p, div, h1, h2, h3, h4, li, blockquote, pre, tr', d).forEach(el => {
      el.append(document.createTextNode('\n'));
    });
    return d.textContent.replace(/\n{3,}/g, '\n\n').trim();
  }

  function exportMenu(x, y) {
    const d = new Date();
    const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    const file = Store.activeFile();
    const title = ((file && file.name) || '剧本').replace(/[\\/:*?"<>|]/g, '_');
    U.showMenu(x, y, [
      { label: '📦 导出当前文件（JSON，可再导入）', action: () => {
        Store.save();
        U.download(title + '.json', Store.exportJSON(), 'application/json');
        U.toast('当前文件已导出', 'ok');
      } },
      { label: '🗂️ 导出整个工作区（JSON）', action: () => {
        Store.save();
        U.download('工作区_' + stamp + '.json', Store.exportWorkspaceJSON(), 'application/json');
        U.toast('工作区已导出', 'ok');
      } },
      { sep: true },
      { label: '📄 导出文档（HTML）', action: () => {
        U.download(title + '_文档.html', Store.state.project.document.html, 'text/html;charset=utf-8');
      } },
      { label: '📝 导出文档（纯文本）', action: () => {
        U.download(title + '_文档.txt', htmlToText(Store.state.project.document.html), 'text/plain;charset=utf-8');
      } },
    ]);
  }

  function importMenu(x, y) {
    U.showMenu(x, y, [
      { label: '📦 导入项目文件（作为新项目加入）', action: () => Projects.pickImport(false) },
      { label: '🗂️ 导入工作区（替换全部项目）', action: () => Projects.pickImport(true) },
    ]);
  }

  /* ---------------- 顺序浏览 ---------------- */
  function orderBrowse() {
    const list = Store.filteredBlocks().slice().sort((a, b) => a.start - b.start);
    if (!list.length) { U.toast('还没有事件块'); return; }
    orderIdx = (orderIdx + 1) % list.length;
    const b = list[orderIdx];
    Store.select({ type: 'block', id: b.id });
    Timeline.setPlayhead(b.start);
    Timeline.ensureVisible(b.start, 90);
    U.toast('第 ' + (orderIdx + 1) + ' / ' + list.length + ' 个事件：' + (b.title || '未命名'), 'ok');
    const el = U.$('.block[data-id="' + b.id + '"]');
    if (el) {
      el.classList.remove('order-flash');
      void el.offsetWidth;
      el.classList.add('order-flash');
    }
  }

  /* ---------------- 快捷键 ---------------- */
  function onKey(e) {
    const editable = document.activeElement && document.activeElement.isContentEditable;
    const inInput = document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA' || document.activeElement.tagName === 'SELECT');
    const ctrl = e.ctrlKey || e.metaKey;

    if (ctrl && e.key === 's') { e.preventDefault(); Store.save(); U.toast('已保存', 'ok'); return; }
    if (ctrl && e.key === 'z') {
      if (editable) return;
      e.preventDefault();
      if (e.shiftKey) Store.redo(); else Store.undo();
      return;
    }
    if (ctrl && e.key === 'y') {
      if (editable) return;
      e.preventDefault();
      Store.redo();
      return;
    }
    if (ctrl && (e.key === 'd' || e.key === 'D')) {
      if (editable || inInput) return;
      e.preventDefault();
      const b = Store.selectedBlock();
      if (b) Tracks.duplicateBlock(b.id);
      return;
    }

    if (e.key === 'Escape') {
      if (!$('#modal-mask').hidden) { closeModal(); return; }
      if (Store.state.linkFrom) { Flow.cancelLink(); return; }
      U.hideMenu();
      Store.select(null);
      return;
    }

    if (editable || inInput) return;

    const sel = Store.state.selection;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (!sel) return;
      e.preventDefault();
      if (sel.type === 'block') Tracks.deleteBlock(sel.id);
      else if (sel.type === 'link') Flow.deleteLink(sel.id);
      else if (sel.type === 'beat') Timeline.deleteBeat(sel.id);
      return;
    }
    if (e.key.startsWith('Arrow')) {
      if (!sel || sel.type !== 'block') return;
      const b = Store.blockById(sel.id);
      if (!b) return;
      e.preventDefault();
      const step = e.shiftKey ? 0.25 : 0.05;
      let dx = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      if (e.key === 'ArrowRight') dx = step;
      if (e.key === 'ArrowUp') dx = 0;   // 预留：未来可支持换轨道
      if (e.key === 'ArrowDown') dx = 0;
      if (!dx) return;
      const dur = b.end - b.start;
      const ns = U.clamp(b.start + dx, 0, Store.timelineExtent() + 2 - dur);
      Store.mutate('微调事件块', () => { b.start = ns; b.end = ns + dur; });
      return;
    }
    if (e.key === 'F2') {
      if (sel && sel.type === 'block') openBlockEditor(sel.id);
    }
  }

  /* ---------------- 帮助 ---------------- */
  function showHelp() {
    const d = document.createElement('div');
    d.className = 'help-mask';
    d.innerHTML =
      '<div class="help-panel">' +
      '<div class="help-head"><b>剧本时间轴 · 使用帮助</b><button class="help-close">×</button></div>' +
      '<div class="help-body">' +
      '<div class="help-sec"><h4>🗂️ 项目面板（左侧）</h4><ul>' +
      '<li>支持<b>多项目</b>管理：新建项目、导入项目，每个项目内可细分<b>文件夹 / 文件 / 标签</b></li>' +
      '<li>双击项目 / 文件夹 / 文件可直接重命名；右键有更多操作（新建、删除、编辑标签…）</li>' +
      '<li>「标签」区点击某个标签可按它筛选文件；导出菜单可分别导出当前文件或整个工作区</li>' +
      '</ul></div>' +
      '<div class="help-sec"><h4>🎬 时间轴（像视频剪辑软件）</h4><ul>' +
      '<li><b>滚轮</b>：以鼠标为中心放大 / 缩小时间线，精细调整</li>' +
      '<li><b>拖动空白处</b>（或按住中键）：平移视图；侧边滚动条也可用</li>' +
      '<li><b>⇅ 纵向 / ⇆ 横向</b>：一键切换时间轴方向（时间横着走或竖着走）</li>' +
      '<li><b>点击节点下方的文字</b>：直接修改时间标签；拖动节点上的 <b>⠿</b> 微调位置</li>' +
      '<li><b>＋ 节点</b>：插入时间节点并自动均分；<b>均分</b>按钮可随时恢复整齐排列</li>' +
      '<li><b>点击标尺</b>：放置红色播放头，拖动可移动</li>' +
      '</ul></div>' +
      '<div class="help-sec"><h4>📑 剧情线与事件块（流程图）</h4><ul>' +
      '<li>每条<b>剧情线（轨道）</b>代表一条故事线，同一时间多条线并行 = 平行发生的事件</li>' +
      '<li><b>＋ 事件块</b>：在播放头处新建；拖动移动、拖左右边缘改变时长</li>' +
      '<li><b>双击事件块</b>：编辑标题、类型、颜色、时间与详细内容（富文本）</li>' +
      '<li>右键事件块：复制 / 删除 / 连线；重叠的事件块会自动分道堆叠</li>' +
      '<li><b>连线</b>：选中一个块后点击工具栏「连线」，再点目标块，画出因果箭头</li>' +
      '<li><b>▶ 顺序</b>：按时间顺序逐个浏览所有事件；<b>聚焦</b>：只看一条剧情线</li>' +
      '</ul></div>' +
      '<div class="help-sec"><h4>🏷️ 标签与专属时间线</h4><ul>' +
      '<li>双击事件块 → 「标签」栏输入角色 / 物品 / 关键词（回车添加，可多个）</li>' +
      '<li>点工具栏「🏷️ 标签」选择一个标签，即可<b>只追踪与该标签相关的时间轴</b>（如某角色、某物品的完整故事线）</li>' +
      '<li>追踪时上方会出现该标签的时间顺序摘要条，点条目直接跳到对应事件；新建事件块会自动带上该标签</li>' +
      '</ul></div>' +
      '<div class="help-sec"><h4>📝 文档与便签</h4><ul>' +
      '<li><b>文档</b>页是一个 Word 风格的编辑器，可插入 <b>txt / md / Word(.docx) / 图片</b></li>' +
      '<li><b>便签</b>页用于随手记录灵感，可拖动、换色、置顶</li>' +
      '</ul></div>' +
      '<div class="help-sec"><h4>⌨️ 快捷键</h4><div class="help-grid">' +
      '<span><b>Ctrl+Z / Ctrl+Y</b> 撤销 / 重做</span>' +
      '<span><b>Ctrl+D</b> 复制选中事件块</span>' +
      '<span><b>Delete</b> 删除选中对象</span>' +
      '<span><b>方向键</b> 微调选中事件块</span>' +
      '<span><b>F2</b> 编辑选中事件块</span>' +
      '<span><b>Esc</b> 关闭 / 取消</span>' +
      '<span><b>Ctrl+S</b> 立即保存</span>' +
      '<span><b>Alt+滚轮</b> 垂直滚动</span>' +
      '</div></div>' +
      '<div class="help-sec"><h4>💾 数据</h4><p>所有内容自动保存在浏览器本地；建议定期用「导出 → 项目 JSON」备份，之后可随时「导入」恢复。项目文件是纯文本 JSON，方便你用其他工具处理或迁移。</p></div>' +
      '</div></div>';
    document.body.appendChild(d);
    d.addEventListener('mousedown', e => { if (e.target === d) d.remove(); });
    d.querySelector('.help-close').addEventListener('click', () => d.remove());
  }

  /* ---------------- 启动 ---------------- */
  function bindToolbar() {
    $('#btn-undo').addEventListener('click', () => Store.undo());
    $('#btn-redo').addEventListener('click', () => Store.redo());
    $('#btn-save').addEventListener('click', () => { Store.save(); U.toast('已保存', 'ok'); });
    $('#btn-export').addEventListener('click', e => {
      exportMenu(e.clientX, e.clientY);
    });
    $('#btn-import').addEventListener('click', e => importMenu(e.clientX, e.clientY));
    $('#btn-help').addEventListener('click', showHelp);

    $('#tl-add-track').addEventListener('click', () => Tracks.addTrack());
    $('#tl-add-block').addEventListener('click', () => Tracks.addBlock());
    $('#tl-focus').addEventListener('click', () => {
      const sel = Store.state.selection;
      const tid = sel && sel.type === 'track' ? sel.id : (sel && sel.type === 'block' ? Store.blockById(sel.id).trackId : null);
      if (tid) Tracks.toggleFocus(tid);
      else U.toast('请先选中一个剧情线或事件块');
    });
    $('#tl-order').addEventListener('click', orderBrowse);
    $('#tl-tag-btn').addEventListener('click', e => tagMenu(e.clientX, e.clientY));
    $('#ts-exit').addEventListener('click', () => Store.setTrackTag(null));
    $('#tl-layout').addEventListener('click', () => {
      Store.setLayout(Store.state.layout === 'v' ? 'h' : 'v');
      U.toast(Store.state.layout === 'v' ? '已切换为纵向时间轴' : '已切换为横向时间轴', 'ok');
      fillAxisIfEmpty();
    });
    $('#f-tags').addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTagFromInput(); }
    });
    $('#f-tags').addEventListener('blur', addTagFromInput);

    U.$$('.tab-btn').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
    $('#modal-apply').addEventListener('click', applyBlockEditor);
    $('#modal-cancel').addEventListener('click', closeModal);
    $('#modal-mask').addEventListener('mousedown', e => { if (e.target === $('#modal-mask')) closeModal(); });
  }

  function init() {
    Store.init();
    bindDocument();
    Timeline.init();
    Flow.init();
    Notes.init();
    Projects.init();
    bindToolbar();

    Store.on('change', data => {
      if (!data || !data.skipRefresh) {
        Timeline.refresh();
      }
      renderTagSummary();
      updateLayoutButton();
      Status.update();
      updateUndoRedo();
    });
    Store.on('saved', () => Status.saved());
    Store.on('project', () => {
      docLoaded = false;
      closeModal();
      loadDocumentIntoPage();
      Timeline.refresh();
      Notes.render();
      updateTitle();
      Status.update();
      updateUndoRedo();
    });
    Store.on('workspace', () => Status.update());
    Store.on('selection', () => {
      const b = Store.selectedBlock();
      if (b && Store.state.focusTrack !== b.trackId && !Store.state.orderMode) {
        // 选中块时不自动聚焦，仅更新高亮
      }
      U.$$('.block.selected').forEach(el => el.classList.remove('selected'));
      if (b) {
        const el = U.$('.block[data-id="' + b.id + '"]');
        if (el) el.classList.add('selected');
      }
    });
    Store.on('edit-block', (id, opts) => openBlockEditor(id, opts));
    Store.on('timeline-refreshed', () => Flow.render());

    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', U.debounce(() => Timeline.refresh(), 200));

    Editor.buildToolbar($('#block-rt-toolbar'));
    loadDocumentIntoPage();
    Timeline.refresh();
    fillAxisIfEmpty();
    updateTitle();
    Status.update();
    updateUndoRedo();
    U.toast('欢迎使用剧本时间轴！按 ? 或点击右上角帮助查看功能', 'ok', 3600);
  }

  document.addEventListener('DOMContentLoaded', init);

  return { init, switchTab, openBlockEditor };
})();
