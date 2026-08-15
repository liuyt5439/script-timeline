/* ============================================================
   资料库 library.js（World Bible / Codex）
   - 分类树：世界观设定 / 角色 / 地点 / 物品 / 组织 / 术语 / 研究 / 灵感
   - 条目卡片：模板（角色卡 / 地点卡 / 物品卡 / 设定卡）+ 自由文本
   - 条目编辑器：预设字段（可增删改字段名）、富文本正文、标签、关联条目
   - 纽带：条目 ↔ 事件块互相引用、反向链接、全局检索、悬停提示
   ============================================================ */
'use strict';

window.Library = (function () {
  const $ = U.$;
  const ALL = '__all__';
  const NONE = '__none__';

  const ui = {
    catFilter: ALL,    // ALL / NONE / categoryId
    editingId: null,   // 当前打开的条目 id
    search: '',
  };

  /* ---------------- 分类树 ---------------- */
  function renderCats() {
    const box = $('#lib-cats');
    if (!box) return;
    const l = Store.library();
    box.innerHTML = '';
    if (!l) return;

    const counts = {};
    l.entries.forEach(e => {
      const k = e.categoryId || NONE;
      counts[k] = (counts[k] || 0) + 1;
    });

    const catEl = (id, name, icon, count) => {
      const el = document.createElement('div');
      el.className = 'lib-cat' + (ui.catFilter === id ? ' active' : '');
      el.dataset.cat = id;
      el.innerHTML = '<span class="ic">' + (icon || '📁') + '</span>' +
        '<span class="nm">' + U.escapeHtml(name) + '</span>' +
        '<span class="cnt">' + count + '</span>';
      el.addEventListener('click', () => { ui.catFilter = id; ui.search = ''; const si = $('#lib-search'); if (si) si.value = ''; render(); });
      return el;
    };

    box.appendChild(catEl(ALL, '全部条目', '🗂️', l.entries.length));
    l.categories.forEach(c => {
      box.appendChild(catEl(c.id, c.name, c.icon, counts[c.id] || 0));
    });
    box.appendChild(catEl(NONE, '未分类', '📥', counts[NONE] || 0));

    // 新建 / 重命名 / 删除分类
    const foot = document.createElement('div');
    foot.className = 'lib-cat-ops';
    foot.innerHTML = '<button id="lib-cat-add" title="新建分类">＋ 分类</button>';
    box.appendChild(foot);
    $('#lib-cat-add').addEventListener('click', () => {
      const name = prompt('新分类名称：', '新分类');
      if (name && name.trim()) {
        const c = Store.createLibCategory(name.trim());
        if (c) { ui.catFilter = c.id; render(); }
      }
    });

    // 右键：重命名 / 删除分类
    U.$$('.lib-cat', box).forEach(el => {
      el.addEventListener('contextmenu', e => {
        e.preventDefault();
        e.stopPropagation();
        const id = el.dataset.cat;
        const cat = id !== ALL && id !== NONE ? Store.libCategoryById(id) : null;
        if (!cat) return;
        U.showMenu(e.clientX, e.clientY, [
          { label: '重命名分类', action: () => {
            const v = prompt('分类名称：', cat.name);
            if (v && v.trim()) Store.renameLibCategory(cat.id, v.trim());
          } },
          { sep: true },
          { label: '删除分类（条目移到未分类）', danger: true, action: () => {
            if (confirm('删除分类「' + cat.name + '」？其中的条目会移到「未分类」。')) Store.deleteLibCategory(cat.id);
          } },
        ]);
      });
    });
  }

  /* ---------------- 条目列表 ---------------- */
  function entriesForFilter() {
    const l = Store.library();
    if (!l) return [];
    let list = l.entries.slice();
    if (ui.catFilter === NONE) list = list.filter(e => !e.categoryId);
    else if (ui.catFilter !== ALL) list = list.filter(e => e.categoryId === ui.catFilter);
    return list.sort((a, b) => a.name.localeCompare(b.name, 'zh'));
  }

  function renderList() {
    const box = $('#lib-list');
    if (!box) return;
    box.innerHTML = '';
    if (ui.search.trim()) { renderSearch(box); return; }

    const list = entriesForFilter();
    const title = document.createElement('div');
    title.className = 'lib-list-head';
    const catName = ui.catFilter === ALL ? '全部条目'
      : ui.catFilter === NONE ? '未分类'
        : (Store.libCategoryById(ui.catFilter) || {}).name || '条目';
    title.innerHTML = '<b>' + U.escapeHtml(catName) + '</b><span>' + list.length + '</span>';
    box.appendChild(title);

    if (!list.length) {
      box.innerHTML += '<div class="lib-empty">还没有条目<br>点工具栏「＋ 条目」新建，或<br>右键分类可重命名 / 删除</div>';
      return;
    }
    list.forEach(e => box.appendChild(entryCard(e)));
  }

  function entryCard(e) {
    const el = document.createElement('div');
    const tmpl = Store.LIB_TEMPLATES[e.template] || Store.LIB_TEMPLATES[''];
    const cat = Store.libEntryCategory(e);
    el.className = 'lib-entry' + (ui.editingId === e.id ? ' active' : '');
    el.dataset.id = e.id;
    el.innerHTML =
      '<div class="le-ic">' + (tmpl.icon || '📄') + '</div>' +
      '<div class="le-main">' +
      '<div class="le-name">' + U.escapeHtml(e.name || '未命名') + '</div>' +
      (e.summary ? '<div class="le-summary">' + U.escapeHtml(e.summary) + '</div>' : '') +
      '<div class="le-meta">' +
      '<span class="le-cat">' + (cat.icon || '📁') + ' ' + U.escapeHtml(cat.name) + '</span>' +
      (e.tags && e.tags.length ? '<span class="le-tags">' + e.tags.slice(0, 3).map(t => '#' + U.escapeHtml(t)).join(' ') + '</span>' : '') +
      '<span class="le-status ' + 'st-' + e.status + '">' + U.escapeHtml(e.status || '草稿') + '</span>' +
      '</div></div>';
    el.addEventListener('click', () => openEntry(e.id));
    el.addEventListener('contextmenu', ev => {
      ev.preventDefault();
      ev.stopPropagation();
      U.showMenu(ev.clientX, ev.clientY, [
        { label: '打开', action: () => openEntry(e.id) },
        { label: '重命名…', action: () => {
          const v = prompt('条目名称：', e.name);
          if (v && v.trim()) renameEntry(e, v.trim());
        } },
        { label: '移动到…', action: () => moveEntryMenu(ev.clientX, ev.clientY, e) },
        { sep: true },
        { label: '删除条目', danger: true, action: () => {
          if (confirm('删除条目「' + e.name + '」？所有引用它的位置会一并清理。')) {
            Store.deleteLibEntry(e.id);
            if (ui.editingId === e.id) ui.editingId = null;
          }
        } },
      ]);
    });
    return el;
  }

  function renameEntry(e, name) {
    Store.mutateLibSilent(lib => {
      const t = lib.entries.find(x => x.id === e.id);
      if (t) t.name = name;
    }, { skipRefresh: true });
    updateListCard(e.id);
    const nameInput = $('#le-name');
    if (nameInput) nameInput.value = name;
  }

  function moveEntryMenu(x, y, e) {
    const l = Store.library();
    const items = [{ label: '移到未分类', action: () => Store.moveLibEntry(e.id, null) }];
    l.categories.forEach(c => {
      items.push({ label: (c.icon || '📁') + ' ' + c.name, action: () => Store.moveLibEntry(e.id, c.id) });
    });
    U.showMenu(x, y, items);
  }

  function updateListCard(id) {
    const card = U.$('.lib-entry[data-id="' + id + '"]');
    if (!card) return;
    const e = Store.libEntryById(id);
    if (!e) return;
    const nm = U.$('.le-name', card);
    const sm = U.$('.le-summary', card);
    if (nm) nm.textContent = e.name || '未命名';
    if (sm) sm.textContent = e.summary || '';
  }

  /* ---------------- 条目编辑器 ---------------- */
  function buildEditor() {
    const ed = $('#lib-editor');
    if (!ed) return;
    ed.innerHTML = '';
    const e = Store.libEntryById(ui.editingId);
    if (!e) {
      ed.innerHTML = '<div class="le-empty">📚 资料库<br><span>在左侧选择一条资料，或点「＋ 条目」新建。<br>支持角色卡 / 地点卡 / 物品卡 / 设定卡模板。</span></div>';
      return;
    }

    // ---- 头部：名称 / 模板 / 状态 / 分类 / 删除 ----
    const head = document.createElement('div');
    head.className = 'le-head';
    const name = document.createElement('input');
    name.id = 'le-name'; name.className = 'le-name';
    name.value = e.name || ''; name.placeholder = '条目名称';
    name.title = '条目名称（可在时间轴 / 正文中以 @提及 引用）';
    name.addEventListener('input', () => {
      Store.mutateLibSilent(lib => {
        const t = lib.entries.find(x => x.id === e.id);
        if (t) t.name = name.value;
      }, { skipRefresh: true });
      updateListCard(e.id);
    });

    const tmplSel = document.createElement('select');
    tmplSel.id = 'le-template'; tmplSel.title = '卡片模板（可随时切换，预设字段会保留）';
    Object.keys(Store.LIB_TEMPLATES).forEach(k => {
      const o = document.createElement('option');
      o.value = k; o.textContent = Store.LIB_TEMPLATES[k].icon + ' ' + Store.LIB_TEMPLATES[k].name;
      tmplSel.appendChild(o);
    });
    tmplSel.value = e.template || '';
    tmplSel.addEventListener('change', () => {
      Store.setLibEntryTemplate(e.id, tmplSel.value);
      render(); // 模板切换 → 重建字段区
    });

    const stSel = document.createElement('select');
    stSel.id = 'le-status'; stSel.title = '条目状态';
    Store.LIB_STATUSES.forEach(s => {
      const o = document.createElement('option');
      o.value = s; o.textContent = s;
      stSel.appendChild(o);
    });
    stSel.value = e.status || '草稿';
    stSel.addEventListener('change', () => {
      Store.mutateLibSilent(lib => {
        const t = lib.entries.find(x => x.id === e.id);
        if (t) t.status = stSel.value;
      }, { skipRefresh: true });
    });

    const catSel = document.createElement('select');
    catSel.id = 'le-cat'; catSel.title = '所属分类';
    catSel.appendChild(new Option('未分类', ''));
    Store.library().categories.forEach(c => catSel.appendChild(new Option((c.icon || '') + ' ' + c.name, c.id)));
    catSel.value = e.categoryId || '';
    catSel.addEventListener('change', () => Store.moveLibEntry(e.id, catSel.value || null));

    const del = document.createElement('button');
    del.id = 'le-del'; del.className = 'danger'; del.textContent = '删除';
    del.title = '删除条目';
    del.addEventListener('click', () => {
      if (confirm('删除条目「' + e.name + '」？所有引用它的位置会一并清理。')) {
        Store.deleteLibEntry(e.id);
        ui.editingId = null;
      }
    });

    head.append(name, tmplSel, stSel, catSel, del);
    ed.appendChild(head);

    // ---- 摘要 ----
    const sm = document.createElement('textarea');
    sm.id = 'le-summary'; sm.placeholder = '一句话摘要（显示在条目卡片上）…';
    sm.rows = 2; sm.value = e.summary || '';
    sm.addEventListener('input', () => {
      Store.mutateLibSilent(lib => {
        const t = lib.entries.find(x => x.id === e.id);
        if (t) t.summary = sm.value;
      }, { skipRefresh: true });
      updateListCard(e.id);
    });
    ed.appendChild(sm);

    // ---- 模板字段 ----
    const fieldsBox = document.createElement('div');
    fieldsBox.id = 'le-fields';
    ed.appendChild(fieldsBox);
    buildFields(fieldsBox, e);

    // ---- 富文本正文 ----
    const rt = document.createElement('div');
    rt.className = 'le-rt';
    const tb = document.createElement('div');
    tb.id = 'le-rt-toolbar';
    const body = document.createElement('div');
    body.id = 'le-body'; body.contentEditable = 'true'; body.spellcheck = false;
    body.innerHTML = e.html || '<p></p>';
    body.addEventListener('input', () => {
      Store.mutateLibSilent(lib => {
        const t = lib.entries.find(x => x.id === e.id);
        if (t) t.html = body.innerHTML;
      }, { skipRefresh: true });
    });
    rt.append(tb, body);
    ed.appendChild(rt);
    Editor.buildToolbar(tb);

    // ---- 标签 ----
    ed.appendChild(chipEditor('le-tags', '标签', e.tags || [], tag => addTag(tag), tag => removeTag(tag), tagSuggestionValues()));

    // ---- 关联条目（引用） ----
    ed.appendChild(chipEditor('le-refs', '关联条目（时间轴事件块 / 其它条目可引用它）', e.refs || [], ref => addRef(ref), ref => removeRef(ref), refSuggestionValues()));

    // ---- 反向链接 / 时间轴出现位置 ----
    ed.appendChild(buildBacklinks(e));
  }

  /* ---- 字段区 ---- */
  function buildFields(box, e) {
    box.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'le-fields-head';
    const tmpl = Store.LIB_TEMPLATES[e.template] || Store.LIB_TEMPLATES[''];
    head.innerHTML = '<b>卡片字段</b><span>' + tmpl.name + (e.template ? ' · 可增删字段' : ' · 自由文本') + '</span>';
    box.appendChild(head);

    if (!(e.fields || []).length) {
      const hint = document.createElement('div');
      hint.className = 'le-fields-empty';
      hint.textContent = e.template ? '点下方「＋ 添加字段」补全卡片信息' : '自由文本条目，可在下方正文里自由书写；如需结构化信息可切换模板或添加字段';
      box.appendChild(hint);
    }

    (e.fields || []).forEach(f => box.appendChild(fieldRow(e, f)));

    const addBtn = document.createElement('button');
    addBtn.className = 'le-field-add';
    addBtn.textContent = '＋ 添加字段';
    addBtn.addEventListener('click', () => {
      Store.mutateLib('添加字段', lib => {
        const t = lib.entries.find(x => x.id === e.id);
        if (t) t.fields.push({ id: U.uid('fld'), label: '新字段', value: '' });
      });
      render();
    });
    box.appendChild(addBtn);
  }

  function fieldRow(e, f) {
    const row = document.createElement('div');
    row.className = 'le-field';
    row.dataset.fid = f.id;
    const lbl = document.createElement('input');
    lbl.className = 'le-field-label'; lbl.placeholder = '字段名（可改）'; lbl.value = f.label || '';
    lbl.title = '字段名可自由修改';
    lbl.addEventListener('input', () => {
      Store.mutateLibSilent(lib => {
        const t = lib.entries.find(x => x.id === e.id);
        const ff = t && t.fields.find(x => x.id === f.id);
        if (ff) ff.label = lbl.value;
      }, { skipRefresh: true });
    });
    const val = document.createElement('textarea');
    val.className = 'le-field-value'; val.rows = 2; val.placeholder = '内容…'; val.value = f.value || '';
    val.addEventListener('input', () => {
      Store.mutateLibSilent(lib => {
        const t = lib.entries.find(x => x.id === e.id);
        const ff = t && t.fields.find(x => x.id === f.id);
        if (ff) ff.value = val.value;
      }, { skipRefresh: true });
    });
    const del = document.createElement('button');
    del.className = 'le-field-del'; del.title = '删除字段'; del.textContent = '×';
    del.addEventListener('click', () => {
      Store.mutateLib('删除字段', lib => {
        const t = lib.entries.find(x => x.id === e.id);
        if (t) t.fields = t.fields.filter(x => x.id !== f.id);
      });
      render();
    });
    row.append(lbl, val, del);
    return row;
  }

  /* ---- 标签 / 关联条目 chips ---- */
  function chipEditor(prefix, label, values, onAdd, onRemove, suggestions) {
    const wrap = document.createElement('div');
    wrap.className = 'le-chips';
    wrap.innerHTML = '<label>' + U.escapeHtml(label) + '</label>';
    const box = document.createElement('div');
    box.className = 'le-chips-box';
    const chips = document.createElement('div');
    chips.id = prefix + '-chips'; chips.className = 'le-chips-list';
    const inp = document.createElement('input');
    inp.id = prefix + '-input';
    inp.placeholder = '输入后回车添加…';
    const dl = document.createElement('datalist');
    dl.id = prefix + '-dl';
    suggestions.forEach(s => { const o = document.createElement('option'); o.value = s; dl.appendChild(o); });
    inp.setAttribute('list', dl.id);
    box.append(chips, inp, dl);
    wrap.appendChild(box);

    const renderChips = () => {
      chips.innerHTML = '';
      values.forEach(v => {
        const c = document.createElement('span');
        c.className = 'le-chip';
        if (prefix === 'le-refs') {
          const e = Store.libEntryById(v);
          c.innerHTML = (e ? (Store.libEntryCategory(e).icon || '') + ' ' : '') + U.escapeHtml(e ? e.name : v);
        } else {
          c.textContent = v;
        }
        const x = document.createElement('b');
        x.textContent = '×'; x.title = '移除';
        x.addEventListener('click', () => { onRemove(v); });
        c.appendChild(x);
        chips.appendChild(c);
      });
    };
    renderChips();

    inp.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' || ev.key === ',') {
        ev.preventDefault();
        const v = inp.value.trim();
        if (v) onAdd(v);
        inp.value = '';
      }
    });
    inp.addEventListener('blur', () => {
      const v = inp.value.trim();
      if (v) { onAdd(v); inp.value = ''; }
    });
    return wrap;
  }

  function tagSuggestionValues() {
    const set = new Set();
    const l = Store.library();
    if (l) l.entries.forEach(e => (e.tags || []).forEach(t => set.add(t)));
    return Array.from(set).slice(0, 30);
  }

  function refSuggestionValues() {
    const l = Store.library();
    if (!l) return [];
    return l.entries.filter(e => e.id !== ui.editingId).map(e => e.name);
  }

  function addTag(tag) {
    const e = Store.libEntryById(ui.editingId);
    if (!e) return;
    Store.mutateLib('添加标签', lib => {
      const t = lib.entries.find(x => x.id === e.id);
      if (t && !t.tags.includes(tag)) t.tags.push(tag);
    });
  }
  function removeTag(tag) {
    const e = Store.libEntryById(ui.editingId);
    if (!e) return;
    Store.mutateLib('移除标签', lib => {
      const t = lib.entries.find(x => x.id === e.id);
      if (t) t.tags = t.tags.filter(x => x !== tag);
    });
  }

  function addRef(name) {
    const e = Store.libEntryById(ui.editingId);
    const l = Store.library();
    if (!e || !l) return;
    const target = l.entries.find(x => x.name === name || x.id === name);
    if (!target) { U.toast('资料库中找不到「' + name + '」', 'err'); return; }
    if (target.id === e.id) { U.toast('不能引用自己', 'err'); return; }
    Store.mutateLib('添加关联', lib => {
      const t = lib.entries.find(x => x.id === e.id);
      if (t && !t.refs.includes(target.id)) t.refs.push(target.id);
    });
  }
  function removeRef(id) {
    const e = Store.libEntryById(ui.editingId);
    if (!e) return;
    Store.mutateLib('移除关联', lib => {
      const t = lib.entries.find(x => x.id === e.id);
      if (t) t.refs = t.refs.filter(x => x !== id);
    });
  }

  /* ---- 反向链接 / 时间轴出现位置 ---- */
  function buildBacklinks(e) {
    const box = document.createElement('div');
    box.className = 'le-backlinks';
    const ap = Store.activeProject();
    const l = Store.library();

    const sections = [];

    // 1. 出现在哪些事件块（时间轴）
    const blocks = [];
    if (ap) ap.files.forEach(f => (f.blocks || []).forEach(b => {
      if ((b.refs || []).includes(e.id)) blocks.push({ file: f, block: b });
    }));
    if (blocks.length) {
      const sec = document.createElement('div');
      sec.className = 'le-blk';
      sec.innerHTML = '<div class="le-blk-title">🎬 出现在时间轴（' + blocks.length + ' 个事件）</div>';
      blocks.sort((a, b) => a.block.start - b.block.start).forEach(x => {
        const row = document.createElement('button');
        row.className = 'le-blk-row';
        row.innerHTML = '<span class="f">' + U.escapeHtml(x.file.name) + '</span>' +
          '<span class="t">' + U.escapeHtml(x.block.title || U.stripHtml(x.block.html).slice(0, 20) || '未命名') + '</span>' +
          '<span class="s">' + U.niceTime(x.block.start) + '</span>';
        row.addEventListener('click', () => openBlockAt(x.file, x.block));
        sec.appendChild(row);
      });
      sections.push(sec);
    }

    // 2. 被哪些条目引用
    const byEntries = l ? l.entries.filter(x => x.id !== e.id && (x.refs || []).includes(e.id)) : [];
    if (byEntries.length) {
      const sec = document.createElement('div');
      sec.className = 'le-blk';
      sec.innerHTML = '<div class="le-blk-title">🔗 被这些条目引用（' + byEntries.length + '）</div>';
      byEntries.forEach(x => {
        const row = document.createElement('button');
        row.className = 'le-blk-row';
        row.innerHTML = '<span class="f">' + (Store.LIB_TEMPLATES[x.template] || {}).icon + '</span>' +
          '<span class="t">' + U.escapeHtml(x.name) + '</span>';
        row.addEventListener('click', () => openEntry(x.id));
        sec.appendChild(row);
      });
      sections.push(sec);
    }

    // 3. 本条目引用了哪些
    const myRefs = (e.refs || []).map(id => Store.libEntryById(id)).filter(Boolean);
    if (myRefs.length) {
      const sec = document.createElement('div');
      sec.className = 'le-blk';
      sec.innerHTML = '<div class="le-blk-title">🔗 本条目引用（' + myRefs.length + '）</div>';
      myRefs.forEach(x => {
        const row = document.createElement('button');
        row.className = 'le-blk-row';
        row.innerHTML = '<span class="f">' + (Store.LIB_TEMPLATES[x.template] || {}).icon + '</span>' +
          '<span class="t">' + U.escapeHtml(x.name) + '</span>';
        row.addEventListener('click', () => openEntry(x.id));
        sec.appendChild(row);
      });
      sections.push(sec);
    }

    if (!sections.length) {
      box.innerHTML = '<div class="le-blk-empty">还没有关联：可给时间轴事件块添加「关联资料」，或在其它条目中引用本条目。</div>';
      return box;
    }
    sections.forEach(s => box.appendChild(s));
    return box;
  }

  /* ---------------- 跳转 ---------------- */
  function openEntry(id) {
    const e = Store.libEntryById(id);
    if (!e) return;
    hideRefPanel();
    ui.search = '';
    const si = $('#lib-search'); if (si) si.value = '';
    ui.catFilter = e.categoryId || NONE;
    ui.editingId = e.id;
    if (window.App) App.switchTab('library');
    render();
    const ed = $('#lib-editor');
    if (ed) ed.scrollTop = 0;
  }

  function openBlockAt(file, block) {
    const ap = Store.activeProject();
    Store.setActiveFile(file.id, ap.id);
    if (window.App) App.switchTab('timeline');
    Store.select({ type: 'block', id: block.id });
    if (window.Timeline) {
      Timeline.setPlayhead(block.start);
      Timeline.ensureVisible(block.start, 90);
    }
  }

  /* ---------------- 全局检索 ---------------- */
  function renderSearch(box) {
    box.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'lib-list-head';
    head.innerHTML = '<b>搜索结果</b><span>' + U.escapeHtml(ui.search) + '</span>';
    box.appendChild(head);
    const r = Store.searchProject(ui.search);
    const total = r.entries.length + r.blocks.length + r.documents.length + r.notes.length + (r.escapes || []).length;
    if (!total) {
      box.innerHTML += '<div class="lib-empty">没有找到与「' + U.escapeHtml(ui.search) + '」相关的内容</div>';
      return;
    }

    if (r.entries.length) {
      const g = document.createElement('div'); g.className = 'lib-search-group';
      g.innerHTML = '<div class="lsg-title">📚 资料库条目（' + r.entries.length + '）</div>';
      r.entries.forEach(e => {
        const el = entryCard(e);
        el.querySelector('.le-summary') && el.querySelector('.le-summary').remove();
        g.appendChild(el);
      });
      box.appendChild(g);
    }
    if (r.blocks.length) {
      const g = document.createElement('div'); g.className = 'lib-search-group';
      g.innerHTML = '<div class="lsg-title">🎬 时间轴事件（' + r.blocks.length + '）</div>';
      r.blocks.forEach(x => {
        const el = document.createElement('div');
        el.className = 'lib-entry';
        el.innerHTML = '<div class="le-ic">🎬</div><div class="le-main"><div class="le-name">' +
          U.escapeHtml(x.block.title || U.stripHtml(x.block.html).slice(0, 24) || '未命名') + '</div>' +
          '<div class="le-meta"><span class="le-cat">📄 ' + U.escapeHtml(x.file.name) + '</span>' +
          '<span class="le-tags">' + U.niceTime(x.block.start) + '</span></div></div>';
        el.addEventListener('click', () => openBlockAt(x.file, x.block));
        g.appendChild(el);
      });
      box.appendChild(g);
    }
    if (r.escapes && r.escapes.length) {
      const g = document.createElement('div'); g.className = 'lib-search-group';
      g.innerHTML = '<div class="lsg-title">🧩 密室逃脱谜题（' + r.escapes.length + '）</div>';
      r.escapes.forEach(x => {
        const el = document.createElement('div');
        el.className = 'lib-entry';
        const es = x.file.escape || {};
        el.innerHTML = '<div class="le-ic">🧩</div><div class="le-main"><div class="le-name">' +
          U.escapeHtml(x.file.name + ' · ' + ((es.meta || {}).title || '谜题')) + '</div>' +
          '<div class="le-meta"><span class="le-cat">📄 ' + U.escapeHtml(x.file.name) + '</span></div></div>';
        el.addEventListener('click', () => {
          Store.setActiveFile(x.file.id, Store.activeProject().id);
          if (window.App) App.switchTab('escape-play');
        });
        g.appendChild(el);
      });
      box.appendChild(g);
    }
    if (r.documents.length) {
      const g = document.createElement('div'); g.className = 'lib-search-group';
      g.innerHTML = '<div class="lsg-title">📝 文档（' + r.documents.length + '）</div>';
      r.documents.forEach(x => {
        const el = document.createElement('div');
        el.className = 'lib-entry';
        el.innerHTML = '<div class="le-ic">📄</div><div class="le-main"><div class="le-name">' + U.escapeHtml(x.file.name) + ' · 文档</div></div>';
        el.addEventListener('click', () => {
          Store.setActiveFile(x.file.id, Store.activeProject().id);
          if (window.App) App.switchTab('document');
        });
        g.appendChild(el);
      });
      box.appendChild(g);
    }
    if (r.notes.length) {
      const g = document.createElement('div'); g.className = 'lib-search-group';
      g.innerHTML = '<div class="lsg-title">📌 便签（' + r.notes.length + '）</div>';
      r.notes.forEach(x => {
        const el = document.createElement('div');
        el.className = 'lib-entry';
        el.innerHTML = '<div class="le-ic">📌</div><div class="le-main"><div class="le-name">' +
          U.escapeHtml(U.stripHtml(x.note.html).slice(0, 30) || '便签') + '</div>' +
          '<div class="le-meta"><span class="le-cat">📄 ' + U.escapeHtml(x.file.name) + '</span></div></div>';
        el.addEventListener('click', () => {
          Store.setActiveFile(x.file.id, Store.activeProject().id);
          if (window.App) App.switchTab('notes');
        });
        g.appendChild(el);
      });
      box.appendChild(g);
    }
  }

  /* ---------------- 悬停提示（超链接样式） ---------------- */
  let tipEl = null;
  let hideTimer = null;
  function hideTooltip() {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    if (tipEl) { tipEl.remove(); tipEl = null; }
  }
  // 延迟隐藏：给用户移入提示框点击的机会
  function hideTooltipSoon() {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(hideTooltip, 400);
  }

  function showTip(x, y, inner) {
    hideTooltip();
    tipEl = document.createElement('div');
    tipEl.className = 'lib-tip';
    tipEl.innerHTML = inner;
    tipEl.addEventListener('mouseenter', () => { if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; } });
    tipEl.addEventListener('mouseleave', hideTooltipSoon);
    document.body.appendChild(tipEl);
    const r = tipEl.getBoundingClientRect();
    tipEl.style.left = U.clamp(x + 14, 6, window.innerWidth - r.width - 6) + 'px';
    tipEl.style.top = U.clamp(y + 14, 6, window.innerHeight - r.height - 6) + 'px';
  }

  function entryTipInner(e) {
    const tmpl = Store.LIB_TEMPLATES[e.template] || Store.LIB_TEMPLATES[''];
    const cat = Store.libEntryCategory(e);
    const summ = e.summary || U.stripHtml(e.html).slice(0, 60);
    return '<div class="lt-head">' + (tmpl.icon || '📄') + ' <b>' + U.escapeHtml(e.name) + '</b>' +
      '<span class="lt-cat">' + (cat.icon || '') + ' ' + U.escapeHtml(cat.name) + '</span></div>' +
      (summ ? '<div class="lt-body">' + U.escapeHtml(summ) + '</div>' : '') +
      '<div class="lt-foot">点击打开资料库条目</div>';
  }

  // 悬停某个 @引用 / 资料链接
  function showRefTooltip(e, entryId) {
    const entry = Store.libEntryById(entryId);
    if (!entry) return;
    showTip(e.clientX, e.clientY, entryTipInner(entry));
  }

  // 悬停时间轴事件块：列出它关联的资料
  function showBlockRefs(e, block) {
    const ids = (block.refs || []).filter(id => Store.libEntryById(id));
    if (!ids.length) { hideTooltip(); return; }
    const rows = ids.map(id => {
      const x = Store.libEntryById(id);
      const tmpl = Store.LIB_TEMPLATES[x.template] || Store.LIB_TEMPLATES[''];
      return '<div class="lt-row" data-ref="' + x.id + '">' + (tmpl.icon || '📄') + ' ' + U.escapeHtml(x.name) + '</div>';
    }).join('');
    showTip(e.clientX, e.clientY, '<div class="lt-head">📚 关联资料（' + ids.length + '）</div>' + rows + '<div class="lt-foot">点击在时间轴内打开资料小窗</div>');
    U.$$('.lt-row', tipEl).forEach(row => {
      row.addEventListener('click', ev => {
        ev.stopPropagation();
        const id = row.dataset.ref;
        hideTooltip();
        openRefPanel(ids, id);
      });
    });
  }

  /* ---------------- 时间轴内资料小窗 ---------------- */
  let panelCtx = [];      // 小窗当前可切换的条目 id
  let panelActive = null; // 当前显示的条目 id

  function renderRefPanel() {
    const panel = $('#ref-panel');
    if (!panel) return;
    const e = Store.libEntryById(panelActive);
    if (!e) { panel.hidden = true; return; }
    const chips = $('#ref-panel-chips');
    chips.innerHTML = '';
    panelCtx.forEach(id => {
      const x = Store.libEntryById(id);
      if (!x) return;
      const c = document.createElement('button');
      c.className = 'rp-chip' + (id === panelActive ? ' active' : '');
      c.textContent = (Store.LIB_TEMPLATES[x.template] || { icon: '📄' }).icon + ' ' + x.name;
      c.title = '点击查看';
      c.addEventListener('click', () => { panelActive = id; renderRefPanel(); });
      chips.appendChild(c);
    });

    $('#rp-title').textContent = '📚 资料卡片 · ' + e.name;
    const body = $('#ref-panel-body');
    body.innerHTML = '';
    const tmpl = Store.LIB_TEMPLATES[e.template] || Store.LIB_TEMPLATES[''];
    const cat = Store.libEntryCategory(e);
    const meta = document.createElement('div');
    meta.className = 'rp-meta';
    meta.textContent = (cat.icon || '') + ' ' + cat.name + ' · ' + tmpl.name + ' · ' + (e.status || '草稿');
    body.appendChild(meta);
    if (e.summary) {
      const s = document.createElement('div');
      s.className = 'rp-summary';
      s.textContent = e.summary;
      body.appendChild(s);
    }
    if (e.fields && e.fields.length) {
      const f = document.createElement('div');
      f.className = 'rp-fields';
      e.fields.forEach(fd => {
        if (!String(fd.value || '').trim()) return;
        const row = document.createElement('div');
        row.className = 'rp-field';
        row.innerHTML = '<b>' + U.escapeHtml(fd.label || '') + '</b><span>' + U.escapeHtml(fd.value) + '</span>';
        f.appendChild(row);
      });
      if (f.children.length) body.appendChild(f);
    }
    if (e.html && U.stripHtml(e.html).trim()) {
      const h = document.createElement('div');
      h.className = 'rp-html';
      h.innerHTML = e.html;
      body.appendChild(h);
    }
    const myRefs = (e.refs || []).map(id => Store.libEntryById(id)).filter(Boolean);
    if (myRefs.length) {
      const r = document.createElement('div');
      r.className = 'rp-refs';
      r.innerHTML = '<span class="lbl">引用：</span>';
      myRefs.forEach(x => {
        const b = document.createElement('button');
        b.className = 'rp-chip';
        b.textContent = (Store.LIB_TEMPLATES[x.template] || { icon: '📄' }).icon + ' ' + x.name;
        b.addEventListener('click', () => { panelActive = x.id; renderRefPanel(); });
        r.appendChild(b);
      });
      body.appendChild(r);
    }
    panel.hidden = false;
  }

  function openRefPanel(ids, activeId) {
    const list = (ids || []).filter(id => Store.libEntryById(id));
    if (!list.length) { U.toast('这里还没有可查看的资料关联', 'err'); return; }
    panelCtx = list;
    panelActive = list.includes(activeId) ? activeId : list[0];
    renderRefPanel();
  }

  function openRefEntry(id) {
    if (!Store.libEntryById(id)) return;
    openRefPanel([id], id);
  }

  function hideRefPanel() {
    const panel = $('#ref-panel');
    if (panel) panel.hidden = true;
  }

  // 在编辑器里插入 @引用
  function pickRefInsert(x, y, target) {
    const l = Store.library();
    if (!l || !l.entries.length) { U.toast('资料库还没有条目，先去「资料库」新建吧'); return; }
    const items = l.entries.slice().sort((a, b) => a.name.localeCompare(b.name, 'zh')).map(e => ({
      label: (Store.libEntryCategory(e).icon || '') + ' ' + e.name,
      action: () => {
        if (window.Editor) {
          Editor.insertHTMLAtCaret('<a class="lib-ref" data-ref="' + e.id + '">@' + U.escapeHtml(e.name) + '</a>', target);
        }
      },
    }));
    U.showMenu(x, y, items);
  }

  /* ---------------- 渲染入口 ---------------- */
  function render() {
    const l = Store.library();
    if (!l) return;
    renderCats();
    renderList();
    buildEditor();
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    $('#lib-new-entry').addEventListener('click', () => {
      const catId = ui.catFilter !== ALL && ui.catFilter !== NONE ? ui.catFilter : null;
      const e = Store.createLibEntry(catId, '新条目');
      if (e) { ui.catFilter = e.categoryId || NONE; ui.editingId = e.id; render(); }
    });
    $('#lib-new-cat').addEventListener('click', () => {
      const name = prompt('新分类名称：', '新分类');
      if (name && name.trim()) {
        const c = Store.createLibCategory(name.trim());
        if (c) { ui.catFilter = c.id; render(); }
      }
    });
    $('#lib-toggle-project').addEventListener('click', () => Projects.togglePanel());
    $('#lib-search').addEventListener('input', U.debounce(() => {
      ui.search = $('#lib-search').value;
      renderList();
    }, 200));

    // 全局 @引用 跳转 + 悬停提示
    document.addEventListener('click', e => {
      const a = e.target.closest ? e.target.closest('.lib-ref') : null;
      if (!a) return;
      // 资料小窗内的引用：在小窗内切换（不跳走）
      if (a.closest('#ref-panel')) {
        e.preventDefault();
        e.stopPropagation();
        const pid = a.getAttribute('data-ref');
        if (pid) openRefEntry(pid);
        return;
      }
      // 用户正在选中链接文字（编辑中）时不跳转，允许改文字
      const sel = window.getSelection && window.getSelection();
      if (sel && !sel.isCollapsed && sel.anchorNode && a.contains(sel.anchorNode)) return;
      e.preventDefault();
      e.stopPropagation();
      const id = a.getAttribute('data-ref');
      if (id) openEntry(id);
    });
    document.addEventListener('mouseover', e => {
      const a = e.target.closest ? e.target.closest('.lib-ref') : null;
      if (a) {
        const id = a.getAttribute('data-ref');
        if (id) showRefTooltip(e, id);
      }
    });
    document.addEventListener('mouseout', e => {
      if (e.target.closest && e.target.closest('.lib-ref')) hideTooltip();
    });
    document.addEventListener('scroll', hideTooltip, true);
    document.addEventListener('mousedown', e => {
      if (tipEl && !tipEl.contains(e.target)) hideTooltip();
    });

    Store.on('lib', data => {
      if (data && data.silent) {
        // 打字类：只刷新列表卡片标题 / 摘要
        U.$$('#lib-list .lib-entry').forEach(el => {
          const id = el.dataset.id;
          if (!id) return;
          const e = Store.libEntryById(id);
          if (!e) return;
          const nm = U.$('.le-name', el);
          if (nm && nm.textContent.trim() !== e.name) nm.textContent = e.name;
        });
        return;
      }
      // 结构性变化：重建
      if (ui.editingId && !Store.libEntryById(ui.editingId)) ui.editingId = null;
      render();
    });

    // 切换项目 / 文件时重置编辑状态
    let lastProject = null;
    Store.on('workspace', () => {
      const ap = Store.activeProject();
      if (ap && ap.id !== lastProject) {
        lastProject = ap.id;
        ui.editingId = null;
        ui.catFilter = ALL;
        ui.search = '';
        hideRefPanel();
        render();
      } else if (ap) {
        render();
      }
    });

    // 资料小窗：打开资料库 / 关闭 / 拖动
    $('#rp-open-lib').addEventListener('click', () => {
      if (panelActive) { const id = panelActive; hideRefPanel(); openEntry(id); }
    });
    $('#rp-close').addEventListener('click', hideRefPanel);
    (function bindPanelDrag() {
      const head = $('#ref-panel-head');
      const panel = $('#ref-panel');
      head.addEventListener('mousedown', e => {
        if (e.target.closest('button')) return;
        e.preventDefault();
        const sx = e.clientX, sy = e.clientY;
        const ox = panel.offsetLeft, oy = panel.offsetTop;
        const move = ev => {
          panel.style.left = U.clamp(ox + ev.clientX - sx, 0, window.innerWidth - 120) + 'px';
          panel.style.top = U.clamp(oy + ev.clientY - sy, 0, window.innerHeight - 60) + 'px';
        };
        const up = () => {
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
        };
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
      });
    })();

    render();
  }

  return { init, render, openEntry, openRefPanel, openRefEntry, hideRefPanel, showRefTooltip, showBlockRefs, hideTooltip, hideTooltipSoon, pickRefInsert };
})();
