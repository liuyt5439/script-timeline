/* ============================================================
   大纲视图 outline.js
   - 分层大纲：前提 → 幕 → 章节 → 节拍
   - 两种形态：树形（可拖拽调整层级/顺序）+ 卡片墙（按幕着色、拖拽排布）
   ============================================================ */
'use strict';

window.Outline = (function () {
  const $ = U.$;
  let view = 'tree';          // 'tree' | 'board'
  let sel = null;             // 选中的节点 id
  let noteFocus = false;      // 渲染后自动聚焦注释编辑器
  const collapsed = new Set(); // 折叠的节点
  const sumOpen = new Set();   // 展开摘要编辑的节点
  let dropSession;

  function createDropSession(options) {
    let source = null, target = null, pos = null;
    function clear() {
      source = null; target = null; pos = null;
      options.clear();
    }
    return {
      start(id) { clear(); source = id || null; return !!source; },
      mark(id, position) { target = id || null; pos = position || null; return { source, target, pos }; },
      snapshot() { return { source, target, pos }; },
      cancel() { clear(); },
      consume(sourceId) {
        const intent = { source: sourceId || source, target, pos };
        clear();
        if (!intent.source || !intent.target || !intent.pos || intent.source === intent.target) return false;
        options.move(intent.source, intent.target, intent.pos);
        return true;
      },
    };
  }

  /* ---------------- 工具 ---------------- */
  function depthOf(n) {
    let d = 0, cur = n;
    const seen = new Set();
    while (cur && cur.parent) {
      if (seen.has(cur.id)) break;
      seen.add(cur.id);
      d++;
      cur = Store.outlineNodeById(cur.parent);
    }
    return d;
  }

  function typeName(n) {
    return Store.outlineTypeById(n.type);
  }

  function rowHtml(n, color) {
    const t = typeName(n);
    return '<span class="out-arrow">' + (hasKids(n) ? (collapsed.has(n.id) ? '▶' : '▼') : '·') + '</span>' +
      '<span class="out-dot" style="background:' + (color || '#888') + '"></span>' +
      '<span class="out-type">' + t.icon + ' ' + t.name + '</span>' +
      '<span class="out-title">' + U.escapeHtml(n.title || '未命名') + '</span>' +
      '<span class="out-note-badge" title="该小节有注释">🗒️</span>';
  }

  function hasKids(n) {
    return Store.outlineChildren(n.id).length > 0;
  }

  function moveNode(id, targetId, pos) {
    Store.outlineEdits.moveFromUI(id, targetId, pos);
    render();
  }

  function renameNode(n) {
    const v = prompt('节点名称：', n.title);
    if (v && v.trim()) {
      Store.outlineEdits.setText(n.id, 'title', v.trim());
      render();
    }
  }

  function editSummary(n) {
    // 卡片墙视图用弹窗编辑梗概
    if (view === 'board') {
      const v = prompt('「' + n.title + '」的梗概：', n.summary || '');
      if (v != null) {
        Store.outlineEdits.setText(n.id, 'summary', v);
        render();
      }
      return;
    }
    if (sumOpen.has(n.id)) sumOpen.delete(n.id); else sumOpen.add(n.id);
    render();
  }

  /* ---------------- 树形视图 ---------------- */
  function renderTree() {
    const box = $('#out-tree');
    if (!box) return;
    box.innerHTML = '';
    const top = Store.outlineTop();
    if (!top.length) {
      box.innerHTML = '<div class="out-empty">还没有大纲<br>点「＋ 前提」「＋ 幕」开始搭建故事结构</div>';
      return;
    }
    top.forEach(n => box.appendChild(treeRow(n)));
  }

  function treeRow(n) {
    const color = Store.outlineEffectiveColor(n);
    const wrap = document.createElement('div');
    wrap.className = 'out-node' + (sel === n.id ? ' sel' : '');
    wrap.dataset.id = n.id;

    const row = document.createElement('div');
    row.className = 'out-row';
    row.draggable = true;
    row.dataset.id = n.id;
    row.style.paddingLeft = (depthOf(n) * 20 + 6) + 'px';
    row.innerHTML = rowHtml(n, color);
    const noteBadge = U.$('.out-note-badge', row);
    if (noteBadge) noteBadge.classList.toggle('on', !!(n.note && U.stripHtml(n.note).trim()));

    const kids = Store.outlineChildren(n.id);
    const canChild = Store.outlineChildTypes(n.type);

    // 标题点击 → 行内编辑
    const titleEl = U.$('.out-title', row);
    titleEl.addEventListener('click', e => {
      e.stopPropagation();
      inlineTitleEdit(row, n);
    });
    // 箭头折叠
    U.$('.out-arrow', row).addEventListener('click', e => {
      e.stopPropagation();
      if (collapsed.has(n.id)) collapsed.delete(n.id); else collapsed.add(n.id);
      render();
    });
    row.addEventListener('click', e => {
      if (e.target.closest('.out-arrow') || e.target.closest('.out-ops') || e.target.closest('.out-title')) return;
      sel = n.id;
      U.$$('#out-tree .out-node').forEach(x => x.classList.toggle('sel', x.dataset.id === n.id));
      renderNotePanel();
    });

    // 操作按钮
    const ops = document.createElement('span');
    ops.className = 'out-ops';
    if (canChild.length) {
      const add = document.createElement('button');
      add.textContent = '＋';
      add.title = '新建子节点（' + Store.outlineTypeById(canChild[0]).name + '）';
      add.addEventListener('click', e => {
        e.stopPropagation();
        const child = Store.createOutlineNode(n.id, canChild[0]);
        if (child) { sel = child.id; render(); }
      });
      ops.appendChild(add);
    }
    const noteBtn = document.createElement('button');
    noteBtn.textContent = '🗒️';
    noteBtn.title = '写注释 / 扩展内容';
    noteBtn.addEventListener('click', e => {
      e.stopPropagation();
      sel = n.id;
      noteFocus = true;
      render();
    });
    ops.appendChild(noteBtn);
    const sumBtn = document.createElement('button');
    sumBtn.textContent = '📝';
    sumBtn.title = '编辑梗概';
    sumBtn.addEventListener('click', e => { e.stopPropagation(); editSummary(n); });
    ops.appendChild(sumBtn);

    const up = document.createElement('button');
    up.textContent = '↑'; up.title = '上移';
    up.addEventListener('click', e => {
      e.stopPropagation();
      const sibs = Store.outlineChildren(n.parent);
      const i = sibs.findIndex(x => x.id === n.id);
      if (i > 0) Store.outlineEdits.move(n.id, sibs[i - 1].id, 'before');
    });
    ops.appendChild(up);

    const down = document.createElement('button');
    down.textContent = '↓'; down.title = '下移';
    down.addEventListener('click', e => {
      e.stopPropagation();
      const sibs = Store.outlineChildren(n.parent);
      const i = sibs.findIndex(x => x.id === n.id);
      if (i >= 0 && i < sibs.length - 1) Store.outlineEdits.move(n.id, sibs[i + 1].id, 'after');
    });
    ops.appendChild(down);

    const del = document.createElement('button');
    del.textContent = '×'; del.title = '删除（含所有子节点）'; del.className = 'danger';
    del.addEventListener('click', e => {
      e.stopPropagation();
      if (confirm('删除大纲节点「' + n.title + '」及其所有子节点？')) {
        Store.deleteOutlineNode(n.id);
        if (sel === n.id) sel = null;
      }
    });
    ops.appendChild(del);
    row.appendChild(ops);
    wrap.appendChild(row);

    // 梗概编辑
    if (sumOpen.has(n.id)) {
      const sum = document.createElement('div');
      sum.className = 'out-sum';
      const ta = document.createElement('textarea');
      ta.rows = 2; ta.placeholder = '这一层的梗概…';
      ta.value = n.summary || '';
      ta.addEventListener('input', () => {
        Store.outlineEdits.setText(n.id, 'summary', ta.value);
      });
      sum.appendChild(ta);
      wrap.appendChild(sum);
    }

    // 子节点
    if (kids.length && !collapsed.has(n.id)) {
      const body = document.createElement('div');
      body.className = 'out-children';
      kids.forEach(k => body.appendChild(treeRow(k)));
      wrap.appendChild(body);
    }

    bindRowDnD(row, n);
    return wrap;
  }

  function inlineTitleEdit(row, n) {
    const t = U.$('.out-title', row);
    const input = document.createElement('input');
    input.className = 'out-inline-title';
    input.value = n.title || '';
    t.replaceWith(input);
    input.focus(); input.select();
    let done = false;
    const commit = ok => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      if (ok && v && v !== n.title) {
        Store.outlineEdits.setText(n.id, 'title', v);
      }
      render();
    };
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); commit(true); }
      if (e.key === 'Escape') { e.preventDefault(); commit(false); }
    });
    input.addEventListener('blur', () => commit(true));
    input.addEventListener('mousedown', e => e.stopPropagation());
  }

  /* ---------------- 树形拖拽 ---------------- */
  function bindRowDnD(row, n) {
    row.addEventListener('dragstart', e => {
      e.dataTransfer.setData('text/plain', n.id);
      e.dataTransfer.effectAllowed = 'move';
      dropSession.start(n.id);
      row.classList.add('dragging');
    });
    row.addEventListener('dragend', () => {
      row.classList.remove('dragging');
      dropSession.cancel();
    });
    row.addEventListener('dragover', e => {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      const r = row.getBoundingClientRect();
      const y = e.clientY - r.top;
      const pos = y < r.height * 0.3 ? 'before' : (y > r.height * 0.7 ? 'after' : 'inside');
      const state = dropSession.snapshot();
      if (state.target === n.id && state.pos === pos) return;
      clearDropMarks();
      dropSession.mark(n.id, pos);
      row.classList.add('drop-' + pos);
    });
    row.addEventListener('dragleave', () => {
      if (dropSession.snapshot().target === n.id) dropSession.cancel();
    });
    row.addEventListener('drop', e => {
      e.preventDefault();
      e.stopPropagation();
      const id = e.dataTransfer.getData('text/plain');
      dropSession.consume(id);
    });
  }

  function clearDropMarks() {
    U.$$('#out-tree .out-row').forEach(r => r.classList.remove('drop-before', 'drop-after', 'drop-inside'));
    U.$$('#out-board .out-col').forEach(c => c.classList.remove('drop-over'));
    U.$$('#out-board .out-card').forEach(c => c.classList.remove('drop-before', 'drop-after', 'drop-inside'));
  }
  dropSession = createDropSession({ move: moveNode, clear: clearDropMarks });

  /* ---------------- 卡片墙视图 ---------------- */
  function renderBoard() {
    const box = $('#out-board');
    if (!box) return;
    box.innerHTML = '';
    const top = Store.outlineTop();
    const premise = top.find(n => n.type === 'premise');
    // 所有幕（前提下的幕 + 顶层幕），按树序排列
    const acts = Store.outline().nodes.filter(n => n.type === 'act').sort((a, b) => {
      const pa = (a.parent || '') + a.id;
      const pb = (b.parent || '') + b.id;
      return pa < pb ? -1 : pa > pb ? 1 : (a.sort || 0) - (b.sort || 0);
    });
    const ungrouped = Store.outlineChildren(null).filter(n => n.type === 'chapter' || n.type === 'beat');

    if (!top.length) {
      box.innerHTML = '<div class="out-empty">还没有大纲，切到「树形」视图或点「＋ 幕」开始</div>';
      return;
    }

    // 前提横幅
    if (premise) box.appendChild(premiseBanner(premise));
    // 幕 → 列
    acts.forEach(a => box.appendChild(boardColumn(a)));
    if (ungrouped.length) box.appendChild(boardUngrouped(ungrouped));
  }

  /* ---------------- 小节注释面板 ---------------- */
  function renderNotePanel() {
    const panel = $('#out-note');
    if (!panel) return;
    const n = sel ? Store.outlineNodeById(sel) : null;
    if (!n) { panel.hidden = true; return; }
    panel.hidden = false;
    $('#on-title').textContent = '🗒️ 注释 · ' + (n.title || '未命名');
    const body = $('#on-body');
    if (body.innerHTML !== n.note) body.innerHTML = n.note || '<p></p>';
    if (noteFocus) {
      noteFocus = false;
      body.focus();
      const range = document.createRange();
      range.selectNodeContents(body);
      range.collapse(false);
      const selObj = window.getSelection();
      selObj.removeAllRanges();
      selObj.addRange(range);
    }
  }

  function premiseBanner(p) {
    const banner = document.createElement('div');
    banner.className = 'out-premise';
    banner.innerHTML =
      '<div class="op-ic">⭐</div>' +
      '<div class="op-main">' +
      '<div class="op-title">' + U.escapeHtml(p.title || '前提') + '</div>' +
      (p.summary ? '<div class="op-sum">' + U.escapeHtml(p.summary) + '</div>' : '') +
      '</div>' +
      '<div class="op-ops"><button data-a="rn" title="重命名">✏️</button>' +
      '<button data-a="sum" title="编辑梗概">📝</button>' +
      '<button data-a="add" title="新建一幕">＋ 幕</button></div>';
    banner.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const a = b.dataset.a;
      if (a === 'rn') renameNode(p);
      if (a === 'sum') editSummary(p);
      if (a === 'add') {
        const child = Store.createOutlineNode(p.id, 'act', '第' + (Store.outlineChildren(p.id).length + 1) + '幕');
        if (child) { sel = child.id; render(); }
      }
    });
    return banner;
  }

  function boardColumn(act) {
    const color = act.color || Store.outlineEffectiveColor(act);
    const col = document.createElement('div');
    col.className = 'out-col';
    col.dataset.id = act.id;
    col.style.setProperty('--ac', color);

    const head = document.createElement('div');
    head.className = 'out-col-head';
    head.style.background = color;
    head.innerHTML = '<span class="t">' + U.escapeHtml(act.title || '未命名') + '</span>' +
      '<span class="ops"><button title="重命名" data-a="rn">✏️</button>' +
      '<button title="编辑梗概" data-a="sum">📝</button>' +
      '<button title="换幕色" data-a="color">🎨</button>' +
      '<button title="删除" data-a="del">×</button></span>';
    head.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const a = b.dataset.a;
      if (a === 'rn') renameNode(act);
      if (a === 'sum') editSummary(act);
      if (a === 'del') {
        if (confirm('删除「' + act.title + '」及其所有子节点？')) Store.deleteOutlineNode(act.id);
      }
      if (a === 'color') showColorPicker(e.clientX, e.clientY, act);
    });
    col.appendChild(head);

    const body = document.createElement('div');
    body.className = 'out-col-body';

    const cards = Store.outlineChildren(act.id);
    if (!cards.length) {
      const hint = document.createElement('div');
      hint.className = 'out-col-empty';
      hint.textContent = '拖章节卡片到这里，或点下方 ＋';
      body.appendChild(hint);
    }
    cards.forEach(c => body.appendChild(boardCard(c, false)));
    const add = document.createElement('button');
    add.className = 'out-col-add';
    add.textContent = '＋ 章节';
    add.addEventListener('click', () => {
      const child = Store.createOutlineNode(act.id, 'chapter');
      if (child) { sel = child.id; render(); }
    });
    body.appendChild(add);

    // 拖放目标
    body.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      dropSession.mark(act.id, 'inside');
      col.classList.add('drop-over');
    });
    body.addEventListener('dragleave', () => {
      col.classList.remove('drop-over');
      const state = dropSession.snapshot();
      if (state.target === act.id && state.pos === 'inside') dropSession.cancel();
    });
    body.addEventListener('drop', e => {
      e.preventDefault();
      e.stopPropagation();
      const id = e.dataTransfer.getData('text/plain');
      dropSession.consume(id);
    });

    col.appendChild(body);
    return col;
  }

  function boardUngrouped(nodes) {
    const col = document.createElement('div');
    col.className = 'out-col';
    col.style.setProperty('--ac', '#64748b');
    col.innerHTML = '<div class="out-col-head" style="background:#64748b"><span class="t">未分组</span></div>';
    const body = document.createElement('div');
    body.className = 'out-col-body';
    nodes.forEach(n => body.appendChild(boardCard(n, false)));
    col.appendChild(body);
    return col;
  }

  function boardCard(n, isPremise) {
    const color = Store.outlineEffectiveColor(n);
    const card = document.createElement('div');
    card.className = 'out-card' + (sel === n.id ? ' sel' : '');
    card.dataset.id = n.id;
    if (!isPremise) card.draggable = true;
    card.style.setProperty('--ac', isPremise ? '#64748b' : color);
    card.innerHTML =
      '<div class="oc-head">' +
      '<span class="oc-type">' + typeName(n).icon + '</span>' +
      '<span class="oc-title">' + U.escapeHtml(n.title || '未命名') + '</span>' +
      '<span class="out-note-badge" title="该小节有注释">🗒️</span>' +
      '</div>' +
      (n.summary ? '<div class="oc-sum">' + U.escapeHtml(n.summary) + '</div>' : '');
    const cardBadge = U.$('.out-note-badge', card);
    if (cardBadge) cardBadge.classList.toggle('on', !!(n.note && U.stripHtml(n.note).trim()));

    // 节拍子节点
    const beats = Store.outlineChildren(n.id);
    if (beats.length) {
      const bl = document.createElement('div');
      bl.className = 'oc-beats';
      beats.forEach(b => {
        const chip = document.createElement('div');
        chip.className = 'oc-beat';
        chip.innerHTML = '<span class="b">' + typeName(b).icon + '</span><span class="t">' + U.escapeHtml(b.title) + '</span>';
        chip.addEventListener('click', e => {
          e.stopPropagation();
          sel = b.id; render();
        });
        bl.appendChild(chip);
      });
      card.appendChild(bl);
    }

    const foot = document.createElement('div');
    foot.className = 'oc-ops';
    if (Store.outlineChildTypes(n.type).length) {
      const add = document.createElement('button');
      add.textContent = '＋' + Store.outlineTypeById(Store.outlineChildTypes(n.type)[0]).name;
      add.addEventListener('click', e => {
        e.stopPropagation();
        const child = Store.createOutlineNode(n.id, Store.outlineChildTypes(n.type)[0]);
        if (child) { sel = child.id; render(); }
      });
      foot.appendChild(add);
    }
    const rn = document.createElement('button');
    rn.textContent = '✏️'; rn.title = '重命名';
    rn.addEventListener('click', e => { e.stopPropagation(); renameNode(n); });
    foot.appendChild(rn);
    const sm = document.createElement('button');
    sm.textContent = '📝'; sm.title = '编辑梗概';
    sm.addEventListener('click', e => { e.stopPropagation(); editSummary(n); });
    foot.appendChild(sm);
    const nt = document.createElement('button');
    nt.textContent = '🗒️'; nt.title = '写注释 / 扩展内容';
    nt.addEventListener('click', e => {
      e.stopPropagation();
      sel = n.id;
      noteFocus = true;
      render();
    });
    foot.appendChild(nt);
    const up = document.createElement('button');
    up.textContent = '↑'; up.title = '上移';
    up.addEventListener('click', e => {
      e.stopPropagation();
      const sibs = Store.outlineChildren(n.parent);
      const i = sibs.findIndex(x => x.id === n.id);
      if (i > 0) Store.outlineEdits.move(n.id, sibs[i - 1].id, 'before');
    });
    foot.appendChild(up);
    const down = document.createElement('button');
    down.textContent = '↓'; down.title = '下移';
    down.addEventListener('click', e => {
      e.stopPropagation();
      const sibs = Store.outlineChildren(n.parent);
      const i = sibs.findIndex(x => x.id === n.id);
      if (i >= 0 && i < sibs.length - 1) Store.outlineEdits.move(n.id, sibs[i + 1].id, 'after');
    });
    foot.appendChild(down);
    const del = document.createElement('button');
    del.textContent = '×'; del.className = 'danger'; del.title = '删除（含子节点）';
    del.addEventListener('click', e => {
      e.stopPropagation();
      if (confirm('删除「' + n.title + '」及其所有子节点？')) {
        Store.deleteOutlineNode(n.id);
        if (sel === n.id) sel = null;
      }
    });
    foot.appendChild(del);
    card.appendChild(foot);

    card.addEventListener('click', () => {
      sel = n.id;
      U.$$('#out-board .out-card').forEach(c => c.classList.toggle('sel', c.dataset.id === n.id));
      renderNotePanel();
    });
    card.addEventListener('contextmenu', e => {
      e.preventDefault();
      e.stopPropagation();
      sel = n.id;
      U.showMenu(e.clientX, e.clientY, [
        { label: '✏️ 重命名', action: () => renameNode(n) },
        { label: '📝 编辑梗概', action: () => editSummary(n) },
        ...(Store.outlineChildTypes(n.type).length ? [{
          label: '＋ 新建子节点', action: () => {
            const child = Store.createOutlineNode(n.id, Store.outlineChildTypes(n.type)[0]);
            if (child) { sel = child.id; render(); }
          },
        }] : []),
        { sep: true },
        { label: '删除（含子节点）', danger: true, action: () => {
          if (confirm('删除「' + n.title + '」及其所有子节点？')) Store.deleteOutlineNode(n.id);
        } },
      ]);
    });

    // 卡片拖拽（章节）
    if (!isPremise) {
      card.addEventListener('dragstart', e => {
        e.dataTransfer.setData('text/plain', n.id);
        e.dataTransfer.effectAllowed = 'move';
        dropSession.start(n.id);
        card.classList.add('dragging');
      });
      card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        dropSession.cancel();
      });
      card.addEventListener('dragover', e => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'move';
        const r = card.getBoundingClientRect();
        const pos = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
        clearDropMarks();
        dropSession.mark(n.id, pos);
        card.classList.add('drop-' + pos);
      });
      card.addEventListener('dragleave', () => {
        if (dropSession.snapshot().target === n.id) dropSession.cancel();
      });
      card.addEventListener('drop', e => {
        e.preventDefault();
        e.stopPropagation();
        const id = e.dataTransfer.getData('text/plain');
        dropSession.consume(id);
      });
    }
    return card;
  }

  /* ---------------- 幕色选择器 ---------------- */
  function showColorPicker(x, y, n) {
    const box = document.createElement('div');
    box.className = 'out-color-picker';
    Store.OUTLINE_COLORS.forEach(c => {
      const b = document.createElement('button');
      b.style.background = c;
      b.addEventListener('click', () => { Store.outlineEdits.setColor(n.id, c); box.remove(); });
      box.appendChild(b);
    });
    const clear = document.createElement('button');
    clear.className = 'clear'; clear.textContent = '清除';
    clear.addEventListener('click', () => { Store.outlineEdits.setColor(n.id, ''); box.remove(); });
    box.appendChild(clear);
    document.body.appendChild(box);
    const r = box.getBoundingClientRect();
    box.style.left = U.clamp(x, 4, window.innerWidth - r.width - 4) + 'px';
    box.style.top = U.clamp(y, 4, window.innerHeight - r.height - 4) + 'px';
    const close = e => {
      if (!box.contains(e.target)) { box.remove(); document.removeEventListener('mousedown', close); }
    };
    setTimeout(() => document.addEventListener('mousedown', close), 0);
  }

  /* ---------------- 渲染入口 ---------------- */
  function render() {
    dropSession.cancel();
    const o = Store.outline();
    if (!o) return;
    const tb = $('#out-view-tree'); if (tb) tb.classList.toggle('active', view === 'tree');
    const bb = $('#out-view-board'); if (bb) bb.classList.toggle('active', view === 'board');
    const tree = $('#out-tree');
    const board = $('#out-board');
    if (tree) tree.hidden = view !== 'tree';
    if (board) board.hidden = view !== 'board';
    if (view === 'tree') renderTree(); else renderBoard();
    renderNotePanel();
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    $('#out-add-premise').addEventListener('click', () => {
      const n = Store.createOutlineNode(null, 'premise', '前提');
      if (n) { sel = n.id; render(); }
    });
    $('#out-add-act').addEventListener('click', () => {
      const premise = Store.outlineTop().find(n => n.type === 'premise');
      const n = Store.createOutlineNode(premise ? premise.id : null, 'act', '第' + (Store.outlineChildren(premise ? premise.id : null).length + 1) + '幕');
      if (n) { sel = n.id; render(); }
    });
    $('#out-view-tree').addEventListener('click', () => { view = 'tree'; render(); });
    $('#out-view-board').addEventListener('click', () => { view = 'board'; render(); });
    $('#out-toggle-project').addEventListener('click', () => Projects.togglePanel());

    // 注释面板
    Editor.buildToolbar($('#on-toolbar'));
    $('#on-close').addEventListener('click', () => { $('#out-note').hidden = true; });
    $('#on-clear').addEventListener('click', () => {
      const n = sel ? Store.outlineNodeById(sel) : null;
      if (n && confirm('清空「' + n.title + '」的注释？')) {
        Store.outlineEdits.clearNote(n.id);
      }
    });
    $('#on-body').addEventListener('input', U.debounce(() => {
      const n = sel ? Store.outlineNodeById(sel) : null;
      if (!n) return;
      Store.outlineEdits.setText(n.id, 'note', $('#on-body').innerHTML);
      // 实时更新节点上的 🗒️ 标记
      const has = !!($('#on-body').innerHTML && U.stripHtml($('#on-body').innerHTML).trim());
      U.$$('.out-row[data-id="' + n.id + '"] .out-note-badge, .out-card[data-id="' + n.id + '"] .out-note-badge').forEach(b => {
        b.classList.toggle('on', has);
      });
    }, 300));

    Store.on('lib', data => {
      if (data && data.silent) return; // 打字类不重建
      if (sel && !Store.outlineNodeById(sel)) sel = null;
      render();
    });
    let lastProject = null;
    Store.on('workspace', () => {
      const ap = Store.activeProject();
      if (ap && ap.id !== lastProject) {
        lastProject = ap.id;
        sel = null;
        collapsed.clear();
        sumOpen.clear();
        render();
      } else if (ap) {
        render();
      }
    });
    render();
  }

  return { init, render, setView: v => { view = v; render(); }, _test: { createDropSession } };
})();
