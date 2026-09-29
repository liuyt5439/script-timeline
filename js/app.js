/* ============================================================
   应用入口 app.js
   - 启动装配、标签切换、事件块编辑弹窗、文档页
   - 导入导出、撤销重做、快捷键、顺序浏览、状态栏
   ============================================================ */
'use strict';

window.App = (function () {
  const timelineViews = window.TimelineRenderCoordinator.create({
    layout: () => Timeline.ensureLayoutDOM(),
    ruler: () => Timeline.renderRuler(),
    tracks: () => Tracks.render(),
    flow: frameKind => Flow.render({ preview: frameKind === 'preview' }),
    playhead: () => Timeline.renderPlayhead(),
    refreshed: () => Store.emit('timeline-refreshed'),
  });
  Timeline.setRenderCoordinator(timelineViews);
  Tracks.setRenderCoordinator(timelineViews);
  const $ = U.$;
  let modalBlockId = null;
  let orderIdx = -1;
  let docLoaded = false;
  let currentTags = [];
  let currentRefs = [];
  let modalBeatId = null;
  let modalTrackId = null;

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
      const protectionText = '保存已暂停 · 原档加载失败';
      if (Store.workspaceLoadFailure()) $('#status-save').textContent = protectionText;
      else if ($('#status-save').textContent === protectionText) $('#status-save').textContent = '';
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

  /* ---------------- 引擎切换（MATLAB 工具箱式） ---------------- */
  function activateEngine() {
    const eng = Store.engineOf(Store.activeFile());
    const escape = eng === 'escape';
    U.$$('.tab-btn').forEach(b => { b.hidden = (b.dataset.engine === 'escape') !== escape; });
    U.$$('.tab').forEach(t => { if (t.dataset.engine) t.hidden = (t.dataset.engine === 'escape') !== escape; });
    if (escape) {
      switchTab('escape-play');
    } else {
      switchTab('timeline');
    }
  }

  /* ---------------- 标签切换 ---------------- */
  function switchTab(name) {
    U.$$('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    U.$$('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + name));
    if (name.indexOf('escape-') === 0) {
      if (window.Escape) Escape.show(name);
      return;
    }
    if (name === 'document') loadDocumentIntoPage();
    if (name === 'notes') Notes.render();
    if (name === 'timeline') timelineViews.full();
    if (name === 'library') Library.render();
    if (name === 'outline') Outline.render();
    if (window.Projects && Projects.renderContent) Projects.renderContent(Store.workspace());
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
    const trackSel = $('#f-track');
    trackSel.innerHTML = '';
    Store.tracks().forEach(t => {
      const o = document.createElement('option');
      o.value = t.id;
      o.textContent = t.name || '未命名剧情线';
      trackSel.appendChild(o);
    });
    modalTrackId = b.trackId || (trackSel.options[0] ? trackSel.options[0].value : null);
    trackSel.value = modalTrackId;
    $('#f-color').value = Store.blockColor(b);
    const beatSel = $('#f-beat');
    beatSel.innerHTML = '';
    Store.beats().slice().sort((x, y) => x.pos - y.pos).forEach(be => {
      const o = document.createElement('option');
      o.value = be.id;
      o.textContent = be.label + '  (位置 ' + be.pos + ')';
      beatSel.appendChild(o);
    });
    modalBeatId = b.beatId || (beatSel.options[0] ? beatSel.options[0].value : null);
    beatSel.value = modalBeatId;
    $('#f-start').value = b.start;
    $('#f-end').value = b.end;
    $('#f-bh').value = U.isNum(b.bh) ? b.bh : '';
    $('#f-note').value = b.note || '';
    currentTags = (b.tags || []).slice();
    renderTagChips();
    currentRefs = (b.refs || []).slice();
    renderRefChips();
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
    const bhVal = parseFloat($('#f-bh').value);
    const applied = Store.blockEdits.applyEditor(modalBlockId, {
      title: $('#f-title').value,
      type: $('#f-type').value,
      trackId: modalTrackId,
      color: $('#f-color').value,
      note: $('#f-note').value,
      html: $('#block-rt').innerHTML,
      tags: currentTags.slice(), refs: currentRefs.slice(),
      start, end, beatId: modalBeatId,
      bh: U.isNum(bhVal) && bhVal >= 30 ? bhVal : null,
    });
    if (!applied) { U.toast('事件块未保存，请检查当前文件和输入', 'err'); return; }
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

  /* ---------------- 弹窗：关联资料 ---------------- */
  function renderRefChips() {
    const wrap = $('#f-refs-chips');
    if (!wrap) return;
    wrap.innerHTML = '';
    currentRefs.forEach(id => {
      const e = Store.libEntryById(id);
      const name = e ? e.name : id;
      const c = document.createElement('span');
      c.className = 'tag-chip ref-chip';
      c.textContent = (e ? (Store.libEntryCategory(e).icon || '') + ' ' : '') + name;
      const x = document.createElement('b');
      x.textContent = '×';
      x.title = '移除关联';
      x.addEventListener('click', () => {
        currentRefs = currentRefs.filter(v => v !== id);
        renderRefChips();
      });
      c.appendChild(x);
      wrap.appendChild(c);
    });
    const dl = $('#ref-suggestions');
    dl.innerHTML = '';
    const l = Store.library();
    if (l) l.entries.forEach(e => {
      const o = document.createElement('option');
      o.value = e.name;
      dl.appendChild(o);
    });
  }

  function addRefFromInput() {
    const inp = $('#f-refs');
    const v = inp.value.trim();
    if (v) {
      const l = Store.library();
      const target = l ? l.entries.find(e => e.name === v) : null;
      if (target) {
        if (!currentRefs.includes(target.id)) currentRefs.push(target.id);
      } else {
        U.toast('资料库中找不到「' + v + '」，可先去资料库页创建', 'err');
      }
    }
    inp.value = '';
    renderRefChips();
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

  function updateLinkButton() {
    const mode = Store.state.beatMode || 'ripple';
    const b = $('#tl-beat-link');
    if (!b) return;
    const map = { ripple: '↪ 波纹', linked: '🔗 联动', independent: '↔ 独立' };
    b.classList.toggle('active', mode !== 'independent');
    b.textContent = map[mode] || '↪ 波纹';
    b.title = '时间点拖动模式：波纹（后点整体平移）→ 联动（左右邻居不动）→ 独立；Shift 临时切换，L 循环切换';
  }

  function updateMultiSelectButton() {
    const on = !!Store.state.multiSelectMode;
    const b = $('#tl-multi-select');
    if (!b) return;
    b.classList.toggle('active', on);
    b.textContent = on ? '🖱 多选（开）' : '🖱 多选';
  }

  function updateCalendarButton() {
    const f = Store.activeFile();
    const cal = f && f.timeline && f.timeline.dateMode === 'calendar';
    const b = $('#tl-calendar');
    if (!b) return;
    b.classList.toggle('active', !!cal);
    b.textContent = cal ? '📅 日期（开）' : '📅 日期';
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
    const loadFailure = Store.workspaceLoadFailure();
    if (loadFailure) {
      U.showMenu(x, y, [
        { label: '🛟 导出加载失败的原始存档', action: () => {
          try {
            U.download('原始存档_' + stamp + '.json', Store.exportFailedWorkspaceText(), 'application/json');
          } catch (error) { U.toast(error.message, 'err'); }
        } },
        { label: '🗂️ 导出当前临时工作区（原档仍受保护）', action: () => {
          U.download('临时工作区_' + stamp + '.json', Store.exportWorkspaceJSON(), 'application/json');
        } },
      ]);
      return;
    }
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
      { label: '📚 导出整个项目（含资料库 / 大纲）', action: () => {
        Store.save();
        const json = Store.exportProjectJSON();
        if (!json) { U.toast('没有可导出的项目', 'err'); return; }
        U.download(title + '_项目.json', json, 'application/json');
        U.toast('项目已导出（含资料库与大纲）', 'ok');
      } },
      { label: '📦 导出本次编辑的修改（修改包）' + sessionStartLabel(), action: () => {
        Store.save();
        const json = Store.exportChangePackageJSON();
        if (!json) { U.toast('本次还没有修改内容，先编辑点什么吧', 'err'); return; }
        U.download('修改包_' + stamp + '.json', json, 'application/json');
        U.toast('本次修改已导出（共 ' + packageCountLabel() + ' 项），可发给协作者导入', 'ok');
      } },
      { label: '↺ 重新记录本次修改起点（从此刻开始算）', action: () => {
        Store.resetSessionBaseline();
        U.toast('已重新记录修改起点，之后的编辑将计入下次导出的修改包', 'ok');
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
      { label: '📦 导入修改包（应用修改并出总结）', action: () => Projects.pickChangePackage() },
    ]);
  }

  function sessionStartLabel() {
    const t = Store.sessionBaselineAt();
    if (!t) return '';
    const d = new Date(t);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return '（起点 ' + hh + ':' + mm + '）';
  }

  function packageCountLabel() {
    const pkg = JSON.parse(Store.exportChangePackageJSON() || 'null');
    if (!pkg) return 0;
    let n = 0;
    Object.keys(pkg.files || {}).forEach(fid => {
      const fd = pkg.files[fid];
      ['beats', 'tracks', 'blocks', 'links', 'notes'].forEach(k => {
        if (fd[k]) n += (fd[k].added || []).length + (fd[k].modified || []).length + (fd[k].removed || []).length;
      });
      if (fd.document) n++;
      if (fd.escape) n++;
      if (fd.addedFile || fd.removed) n++;
    });
    if (pkg.library) {
      ['categories', 'entries'].forEach(k => {
        if (pkg.library[k]) n += (pkg.library[k].added || []).length + (pkg.library[k].modified || []).length + (pkg.library[k].removed || []).length;
      });
    }
    if (pkg.outline && pkg.outline.nodes) {
      n += (pkg.outline.nodes.added || []).length + (pkg.outline.nodes.modified || []).length + (pkg.outline.nodes.removed || []).length;
    }
    return n;
  }

  /* ---------------- 导入总结弹窗 ---------------- */
  function showImportSummary(report) {
    const mask = $('#summary-mask');
    const body = $('#summary-body');
    body.innerHTML = '';
    const total = report.applied.length + report.conflicts.length;
    const sec = (title, cls, items) => {
      if (!items.length) return;
      const d = document.createElement('div');
      d.className = 'sum-sec';
      d.innerHTML = '<div class="sum-sec-title">' + title + '（' + items.length + '）</div>';
      const ul = document.createElement('ul');
      items.forEach(it => {
        const li = document.createElement('li');
        li.className = cls;
        li.textContent = it;
        ul.appendChild(li);
      });
      d.appendChild(ul);
      body.appendChild(d);
    };
    if (!total) {
      body.innerHTML = '<div class="sum-empty">这个修改包在当前项目中没有产生实际变更（内容可能已经一致）。</div>';
    }
    sec('✅ 已应用', 'sum-ok', report.applied);
    sec('⚠️ 冲突（以导入内容覆盖）', 'sum-warn', report.conflicts);
    sec('⏭️ 跳过', 'sum-err', report.skipped);
    if (!report.applied.length && report.conflicts.length) {
      body.appendChild(Object.assign(document.createElement('div'), { className: 'sum-warn', textContent: '没有新增/删除操作，但存在覆盖性修改，请留意。' }));
    }
    mask.hidden = false;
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

    if (ctrl && e.key === 's') { e.preventDefault(); if (Store.save()) U.toast('已保存', 'ok'); return; }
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
      if (!$('#summary-mask').hidden) { $('#summary-mask').hidden = true; return; }
      if (!$('#out-note').hidden) { $('#out-note').hidden = true; return; }
      if (window.Library && !$('#ref-panel').hidden) { Library.hideRefPanel(); return; }
      if (Store.state.linkFrom) { Flow.cancelLink(); return; }
      U.hideMenu();
      Store.select(null);
      return;
    }

    if (editable || inInput) return;

    if (e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      Store.cycleBeatMode();
      const map = { ripple: '波纹模式：拖时间点 / 事件块 = 该点及后面所有点整体平移（PR 式 ripple）', linked: '联动模式：时间点只在左右邻居之间移动（roll）', independent: '独立模式：只移动选中对象' };
      U.toast(map[Store.state.beatMode] || '', 'ok');
      return;
    }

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
      Store.blockEdits.setSpan(b.id, ns, ns + dur, { label: '微调事件块' });
      return;
    }
    if (e.key === 'F2') {
      if (sel && sel.type === 'block') openBlockEditor(sel.id);
    }
  }

  /* ---------------- 内置说明（使用说明 / 更新日志 / AI 维护规范） ---------------- */
  function showManual() {
    const d = document.createElement('div');
    d.className = 'help-mask';
    d.innerHTML =
      '<div class="help-panel manual-panel">' +
      '<div class="help-head"><b>📖 使用说明与更新日志</b><button class="help-close">×</button></div>' +
      '<div class="help-body">' +
      '<div class="manual-tabs">' +
      '<button class="manual-tab active" data-pane="usage">🧭 使用说明</button>' +
      '<button class="manual-tab" data-pane="changelog">📋 更新日志</button>' +
      '<button class="manual-tab" data-pane="ai">🤖 AI 维护规范</button>' +
      '</div>' +
      '<div class="manual-pane" data-pane="usage">' +
      '<h4>0. 这个工具是什么</h4><p>面向剧本 / 小说写作的可视化工作台：时间轴像 PR，事件块、时间点、连线；同一界面按文件切换引擎（时间轴 / 密室逃脱）。</p>' +
      '<h4>1. 时间轴核心</h4><p>时间点不是孤立坐标，而是相邻间隔 gap 的端点：<code>pos[i+1]=pos[i]+gap[i]</code>。移动一个点 = 改它前面的 gap，后面所有点自然跟随。</p>' +
      '<p>事件块锚定到时间点；调整块的范围不会自动推移后续时间点；波纹移动锚点仍会带动后续时间点。</p>' +
      '<h4>2. 拖动三模式（顶栏 / L / Shift）</h4><p><b>↪ 波纹</b>（默认）：拖 B，B 及后面所有点整体平移。<br><b>🔗 联动</b>：只重分配 B 前后两段，左右邻居不动。<br><b>↔ 独立</b>：只动选中对象。</p>' +
      '<h4>3. 局部均分 / 分组</h4><p>Ctrl/Shift 多选时间点 → 工具栏「均分所选」；「设置所选间距…」固定首点并统一整段 gap；右键「按比例均分…」输入 1:2:3；「设置与下一节点间距…」只改一段。</p>' +
      '<p>多选节点右键「把所选节点建为分组…」→ 标尺色带：拖色带整体平移、双击色带组内拉伸、右键锁定 / 解散。</p>' +
      '<h4>4. 播放头双向</h4><p>选中事件块后可点“播放头到所选块”并居中；“定位播放头”会强制居中。右键事件块仍可用：▶ 事件块头对齐播放头 / 播放头移到这里。</p>' +
      '<h4>5. 纵向间距 / 轨道比例 / 日历</h4><p>🖱 多选后上下拖动 = 1:2:3 等距拉开；时间重叠自动避让。<br>轨道表头 ×N = 单轨独立时间比例。<br>📅 日期 = 日历模式，节点右键设日期。</p>' +
      '<h4>6. 密室逃脱引擎</h4><p>escape 文件切到 ▶ 试玩 / 🧩 谜题设计 / 📝 数据；每次进试玩重新开局，可存档读档。</p>' +
      '<h4>7. 存档加载保护</h4><p>原始存档加载失败时暂停保存，页面显示临时工作区。请从导出菜单保全原始存档，再导入有效工作区；有效导入后恢复保存。</p>' +
      '<h4>8. 轨道尺寸调整</h4><p>横向拖动轨道底边调整行高，纵向拖动右边调整列宽；松开提交一次，Escape 或窗口失焦取消。零位移和拖回原尺寸不产生撤销记录。</p>' +
      '<h4>9. 左侧内容导航</h4><p>“时间轴 / 项目资料库 / 文档”是平行入口；点文档文件一次直达正文。“文件管理”继续负责文件夹、改名、标签和删除；谜题文件仍走独立引擎。</p>' +
      '</div>' +
      '<div class="manual-pane" data-pane="changelog" hidden>' +
      '<h4>2026-09-18（本地）时间轴刷新编排内部重构</h4><p>时间轴完整刷新、事件块预览和轨道尺寸预览通过显式视图编排入口执行；保留同步事件时序、原横纵显示和取消行为。</p>' +
      '<h4>2026-09-18（本地）大纲编辑内部重构</h4><p>已有大纲节点的文本、注释、移动与着色集中到独立模型和命令；树形与卡片墙保留原操作、输入保存与撤销政策。撤销重做后继续按当前节点编辑。</p>' +
      '<h4>2026-09-18（本地）事件块编辑内部重构与说明校正</h4><p>事件块范围、锚定及时间与手工位置的复合移动集中到独立模型和命令；原操作与事务方式保留。修正说明：普通块尾越界不会自动推移后续时间点，波纹移动锚点仍带动后续点。</p>' +
      '<h4>2026-09-17（本地）时间轴几何内部重构</h4><ul><li>横纵坐标、缩放换算与事件块尺寸查询集中，保留原显示和操作；复验播放头、滚动、缩放、尺寸预览取消和连线位置。</li><li>排道、避让与手工布局规则保持不变。</li></ul>' +
      '<h4>2026-09-17（本地）资料编辑内部重构</h4><ul><li>资料编辑保留原操作、静默输入与撤销方式；撤销重做后继续编辑当前资料。</li><li>复验分类筛选、搜索结果、定位与返回编辑位置；作品格式和删除规则不变。</li></ul>' +
      '<h4>2026-09-17（本地）时间点与分组编辑</h4><ul><li>时间点与分组变换统一提交一次；无实际变化、无效参数或锁定分组的变换不新增撤销记录，保留重做分支。</li><li>原点分组或最小间距处的色带无法移动时，松开恢复实际位置；时间、锚定与手工布局规则不变。</li></ul>' +
      '<h4>2026-09-17（本地）安全修复</h4><ul><li>存档加载失败后暂停保存，增加原始存档导出及恢复提示。</li><li>导入在写入存档前完成结构与活动文件准备，异常导入保持原工作区与历史。</li><li>编辑异常恢复作品及撤销/重做历史；新增和删除的文件扩展字段可正确撤销。</li><li>轨道行高/列宽预览不写作品，松开提交一次，Escape/失焦取消，零位移不记历史。</li></ul>' +
      '<h4>v1.5.0（本地）时间轴核心重构</h4><ul>' +
      '<li><b>2026-09-22</b>：手工连线标注在事件块或路径改变后继续跟随所属连线；预览取消、撤销重做和旧位置保持兼容。</li>' +
      '<li><b>2026-09-22</b>：新增“设置所选间距…”，固定首点并统一所选区间 gap；原均分与比例均分不变。</li>' +
      '<li><b>2026-09-22</b>：新增“播放头到所选块”；“定位播放头”每次强制居中，播放头仍是临时状态。</li>' +
      '<li><b>2026-09-22</b>：左侧新增时间轴、项目资料库、文档平行内容入口；文件管理与 escape 独立引擎保持不变。</li>' +
      '<li><b>2026-09-22</b>：修复大纲树行空目标报错、卡片 drop 冒泡误提交及取消后的残留标记。</li>' +
      '<li><b>2026-09-22</b>：事件块编辑弹窗的内容、轨道、尺寸、标签/关联和时间改为一次原子提交；取消与非法输入零写。</li>' +
      '<li><b>2026-09-22</b>：轨道改名、颜色、顺序、比例和尺寸提交统一按当前 ID 执行；跨文件延迟回调不串写。</li>' +
      '<li>gap 为真值、pos 派生；波纹 / 联动 / 独立三模式</li>' +
      '<li>块范围调整保留后续时间点；事件块头对齐播放头</li>' +
      '<li>所选区间均分 / 比例分配 / 单段 gap</li>' +
      '<li>时间点分组色带（平移 / 拉伸 / 锁定）</li>' +
      '<li>单轨独立时间比例、日历日期模式、拖动数值气泡、双击节点面板</li>' +
      '</ul>' +
      '<h4>v1.4.4</h4><p>修复 Ctrl/Shift 多选；新增 🖱 多选开关。</p>' +
      '<h4>v1.4.3</h4><p>Hanan 网格 + A* 正交寻路；🖊 自由轨迹模式。</p>' +
      '<h4>v1.4.2</h4><p>连线自动避障；yOff 纵向间距与多选等距拉开。</p>' +
      '<h4>v1.4.1</h4><p>修复虚线残留；浮动锚点多退少补。</p>' +
      '<h4>v1.4.0</h4><p>新增密室逃脱引擎与谜题A书房。</p>' +
      '<h4>v1.3.1 及更早</h4><p>通用修复、资料小窗、协作修改包、资料库 / 大纲 / 项目面板 / 首版。</p>' +
      '</div>' +
      '<div class="manual-pane" data-pane="ai" hidden>' +
      '<h4>任何 AI 修改本工具前必读（AGENTS.md）</h4><ul>' +
      '<li>每次改动必须同步更新：docs/CHANGELOG.md、docs/使用说明.md、本弹窗、AGENTS.md。</li>' +
      '<li>用户没让提交 / 推送时，禁止任何 git commit / push。</li>' +
      '<li>先读 README + docs/时间轴核心重构设计.md，禁止补丁式修改。</li>' +
      '<li>核心不变量：gap 真值 / pos 派生；ripple 只改前 gap；块范围与时间点间距分别编辑；同轨重叠块纵向避让。</li>' +
      '<li>改完跑 Node 单测 + tests/_smoke*.html 冒烟。</li>' +
      '</ul>' +
      '</div>' +
      '</div></div>';
    document.body.appendChild(d);
    d.addEventListener('mousedown', e => { if (e.target === d) d.remove(); });
    d.querySelector('.help-close').addEventListener('click', () => d.remove());
    d.querySelectorAll('.manual-tab').forEach(t => {
      t.addEventListener('click', () => {
        d.querySelectorAll('.manual-tab').forEach(x => x.classList.toggle('active', x === t));
        d.querySelectorAll('.manual-pane').forEach(p => { p.hidden = p.dataset.pane !== t.dataset.pane; });
      });
    });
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
      '<div class="help-sec"><h4>🧩 密室逃脱引擎</h4><ul>' +
      '<li>每个文件带 <b>engine</b> 字段：timeline（时间轴）/ escape（密室逃脱）。左侧项目面板点不同文件，顶部标签自动切换——同一界面、不同工具箱</li>' +
      '<li><b>▶ 试玩</b>：调查（两层菜单）→ 分析（只弹实际找到的内容）→ 解谜 → 离开 / 再看看；选项数字编号，查过/分析过有标记；每次进入试玩从当前谜题开头开始，门开后的弹窗会标注隐藏内容已找到 / 尚未找到</li>' +
      '<li><b>🧩 谜题设计</b>：菜单树 + 选项编辑器；类型、出现条件 when、输出文本、二次触发、动态出现、add 标记</li>' +
      '<li><b>📝 数据</b>：同一份 JSON（file.escape），可校验、导出</li>' +
      '<li>谜题A · 书房已按《谜题A_书房_设计规格.md》完整实现：四要素静默解锁分析、摩斯密码 426、空心书壳二次触发、第一片博士记录、全局「开门离开」</li>' +
      '</ul></div>' +
      '<div class="help-sec"><h4>📑 剧情线与事件块（流程图）</h4><ul>' +
      '<li>每条<b>剧情线（轨道）</b>代表一条故事线，同一时间多条线并行 = 平行发生的事件</li>' +
      '<li><b>＋ 事件块</b>：在播放头处新建；拖动移动、拖左右边缘改变时长</li>' +
      '<li><b>双击事件块</b>：编辑标题、类型、颜色、时间与详细内容（富文本）</li>' +
      '<li><b>事件块标注到时间点</b>：每个事件块都归属一个具体时间点（编辑弹窗里可改「标注时间点」），<b>时间点对齐块的中央</b>，位置由时间点自动定位，不会越拖越乱</li>' +
      '<li><b>🔗 联动</b>（默认开启）：拖动事件块或时间点＝<b>整体移动</b>——它标注的时间点带着同时间点的所有事件一起走，<b>时间点永远不会互相跨越</b>；<b>按住 Shift 拖动</b>＝只移动选中的对象（改动具体内容时用）；<b>方向键</b>＝独立微调；<b>L</b>＝切换联动 / 独立</li>' +
      '<li>重叠的事件块会自动分道堆叠；<b>上下拖动</b>可拉远单个事件块；点工具栏「🖱 多选」后直接点击即可多选（或 Ctrl/Shift 点击临时多选），再上下拖动会从被拖块开始按比例等距拉开</li>' +
      '<li>右键事件块：复制 / 删除 / 连线</li>' +
      '<li><b>连线</b>：每个事件块四边正中都有「挂钩」。选中源块 → 点「连线」→ 选<b>起点方向</b> → 点目标块 → 选<b>终点方向</b>，自动路由会绕开事件块；点<b>「🖊 自由轨迹」</b>则先点空白加折点、再点目标块，折点严格按你点的位置走</li>' +
      '<li><b>连线标注</b>：<b>双击标注</b>可改内容，<b>拖动标注</b>可移动位置；右键连线还可设颜色、改起点/终点方向、重置标注位置、恢复自动轨迹</li>' +
      '<li><b>块高</b>：编辑事件块时可自定义块高（像素），文字再多也放得下</li>' +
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
      '<div class="help-sec"><h4>📚 资料库（世界观 / 角色 / 地点 / 物品）</h4><ul>' +
      '<li>挂在<b>项目</b>下，全项目共享：分类树（世界设定 / 角色 / 地点 / 物品 / 组织 / 术语 / 研究 / 灵感）+ 自由分类</li>' +
      '<li>条目支持<b>模板卡片</b>：角色卡（外貌/性格/背景/目标/动机/关系/弧光）、地点卡、物品卡、设定卡，字段可增删改名</li>' +
      '<li>每个条目有富文本正文、标签、状态、摘要，可互相<b>引用（@提及）</b></li>' +
      '<li>给时间轴事件块添加「关联资料」后，事件块右上角出现 📚：<b>鼠标悬停预览</b>，<b>点击会在时间轴内打开资料小窗</b>（可切换多个关联、一键跳到资料库页，不打断创作）</li>' +
      '<li>条目页会自动列出「出现在哪些时间轴事件 / 被哪些条目引用」，点条目可直接跳回时间轴</li>' +
      '<li>顶部搜索框可<b>全局检索</b>：资料库、时间轴事件、文档、便签</li>' +
      '<li>文档 / 正文里的 <b>@引用</b> 可以直接<b>点击跳转到资料库</b>对应条目（选中链接文字时不跳转，方便修改）</li>' +
      '</ul></div>' +
      '<div class="help-sec"><h4>🗂️ 大纲（前提 → 幕 → 章节 → 节拍）</h4><ul>' +
      '<li><b>树形</b>：拖拽节点调整层级 / 顺序，点 📝 编辑每层梗概，＋ 新建子节点</li>' +
      '<li><b>🗒️ 每小节注释</b>：选中任一节点（或点行上的 🗒️），底部会出现富文本注释面板，可针对这一小节写扩展内容、备注、设定细节等，自动保存；有注释的节点会带 🗒️ 标记</li>' +
      '<li><b>卡片墙</b>：按幕分列着色，章节卡片可拖到其它幕，节拍以小卡片列在章节内</li>' +
      '<li>右键节点可重命名 / 新建子节点 / 删除；幕色可自定义，子节点自动继承</li>' +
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
      '<div class="help-sec"><h4>💾 数据 / 🤝 多人协作</h4><p>所有内容自动保存在浏览器本地；建议定期用「导出 → 项目 JSON」备份，之后可随时「导入」恢复。项目文件是纯文本 JSON，方便你用其他工具处理或迁移。</p><ul>' +
      '<li><b>修改包</b>：打开项目后会自动记录「本次修改的起点」；导出菜单点「导出本次编辑的修改」即可把这段时间内的改动打包（时间轴 / 文档 / 资料库 / 大纲），发给协作者</li>' +
      '<li>对方在「导入」菜单选「导入修改包」即可把改动合并进当前项目，并弹出<b>中文总结</b>：新增 / 修改 / 删除了什么、哪些是冲突覆盖、哪些被跳过</li>' +
      '<li>建议协作时以同一份项目文件为基线（先导出 / 导入一次项目），双方 id 一致合并最干净；即使不一致也会按文件名匹配并提示</li>' +
      '<li>「↺ 重新记录本次修改起点」可随时开启一段新的记录区间</li>' +
      '</ul></div>' +
      '</div></div>';
    document.body.appendChild(d);
    d.addEventListener('mousedown', e => { if (e.target === d) d.remove(); });
    d.querySelector('.help-close').addEventListener('click', () => d.remove());
  }

  /* ---------------- 启动 ---------------- */
  function bindToolbar() {
    $('#btn-undo').addEventListener('click', () => Store.undo());
    $('#btn-redo').addEventListener('click', () => Store.redo());
    $('#btn-save').addEventListener('click', () => { if (Store.save()) U.toast('已保存', 'ok'); });
    $('#btn-export').addEventListener('click', e => {
      exportMenu(e.clientX, e.clientY);
    });
    $('#btn-import').addEventListener('click', e => importMenu(e.clientX, e.clientY));
    $('#btn-help').addEventListener('click', showHelp);
    $('#btn-manual').addEventListener('click', showManual);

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
    const multiBtn = $('#tl-multi-select');
    if (multiBtn) multiBtn.addEventListener('click', () => {
      Store.setMultiSelectMode(!Store.state.multiSelectMode);
      U.toast(Store.state.multiSelectMode
        ? '多选已开启：直接点击事件块即可加入 / 移出多选；上下拖动可等距拉开'
        : '多选已关闭：恢复普通单击选择（仍可 Ctrl/Shift 点击临时多选）', 'ok');
    });
    $('#ts-exit').addEventListener('click', () => Store.setTrackTag(null));
    $('#tl-beat-link').addEventListener('click', () => {
      Store.cycleBeatMode();
      const map = { ripple: '波纹模式：拖时间点 / 事件块 = 该点及后面所有点整体平移（PR 式 ripple）', linked: '联动模式：时间点只在左右邻居之间移动（roll）', independent: '独立模式：只移动选中对象' };
      U.toast(map[Store.state.beatMode] || '', 'ok');
    });
    $('#tl-layout').addEventListener('click', () => {
      Store.setLayout(Store.state.layout === 'v' ? 'h' : 'v');
      U.toast(Store.state.layout === 'v' ? '已切换为纵向时间轴' : '已切换为横向时间轴', 'ok');
      fillAxisIfEmpty();
    });
    $('#f-tags').addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTagFromInput(); }
    });
    $('#f-tags').addEventListener('blur', addTagFromInput);
    $('#f-track').addEventListener('change', () => { modalTrackId = $('#f-track').value; });
    $('#f-refs').addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addRefFromInput(); }
    });
    $('#f-refs').addEventListener('blur', addRefFromInput);
    $('#f-beat').addEventListener('change', () => {
      const be = Store.beatById($('#f-beat').value);
      if (!be) return;
      modalBeatId = be.id;
      const s = parseFloat($('#f-start').value);
      const e = parseFloat($('#f-end').value);
      const dur = (U.isNum(s) && U.isNum(e) && e > s) ? e - s : 0.8;
      $('#f-start').value = be.pos - dur / 2;
      $('#f-end').value = be.pos + dur / 2;
    });

    U.$$('.tab-btn').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
    $('#modal-apply').addEventListener('click', applyBlockEditor);
    $('#modal-cancel').addEventListener('click', closeModal);
    $('#modal-mask').addEventListener('mousedown', e => { if (e.target === $('#modal-mask')) closeModal(); });
    $('#summary-close').addEventListener('click', () => { $('#summary-mask').hidden = true; });
    $('#summary-mask').addEventListener('mousedown', e => { if (e.target === $('#summary-mask')) $('#summary-mask').hidden = true; });
  }

  function init() {
    Store.init();
    bindDocument();
    Timeline.init();
    Flow.init();
    Notes.init();
    Projects.init();
    Library.init();
    Outline.init();
    if (window.Escape) Escape.init();
    bindToolbar();

    Store.on('change', data => {
      timelineViews.change(data, Store.engineOf(Store.activeFile()) === 'timeline');
      renderTagSummary();
      updateLayoutButton();
      updateLinkButton();
      updateMultiSelectButton();
      updateCalendarButton();
      Status.update();
      updateUndoRedo();
    });
    Store.on('saved', () => Status.saved());
    Store.on('load-status', () => Status.update());
    Store.on('project', () => {
      docLoaded = false;
      closeModal();
      loadDocumentIntoPage();
      if (window.Escape) Escape.onProject();
      timelineViews.full();
      Notes.render();
      updateTitle();
      Status.update();
      updateUndoRedo();
      activateEngine();
    });
    Store.on('workspace', () => Status.update());
    Store.on('selection', () => {
      U.$$('.block.selected').forEach(el => el.classList.remove('selected'));
      Store.selectedBlockIds().forEach(id => {
        const el = U.$('.block[data-id="' + id + '"]');
        if (el) el.classList.add('selected');
      });
      U.$$('.beat-marker.selected, .vbeat-marker.selected').forEach(el => el.classList.remove('selected'));
      Store.selectedBeatIds().forEach(id => {
        const el = U.$('.beat-marker[data-id="' + id + '"], .vbeat-marker[data-id="' + id + '"]');
        if (el) el.classList.add('selected');
      });
    });
    Store.on('edit-block', (id, opts) => openBlockEditor(id, opts));
    // Keep the synchronous event observer, including its second Flow pass.
    Store.on('timeline-refreshed', () => timelineViews.linksPreview());

    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', U.debounce(() => timelineViews.full(), 200));

    Editor.buildToolbar($('#block-rt-toolbar'));
    loadDocumentIntoPage();
    timelineViews.full();
    fillAxisIfEmpty();
    updateTitle();
    Status.update();
    updateUndoRedo();
    updateLinkButton();
    updateMultiSelectButton();
    updateCalendarButton();
    activateEngine();
    U.toast('欢迎使用剧本时间轴！按 ? 或点击右上角帮助查看功能', 'ok', 3600);
  }

  document.addEventListener('DOMContentLoaded', init);

  return { init, switchTab, openBlockEditor, timelineViews };
})();
