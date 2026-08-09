/* ============================================================
   便签板 notes.js
   - 自由摆放的彩色便签：移动 / 缩放 / 换色 / 置顶 / 删除
   - 内容直接编辑，自动保存
   ============================================================ */
'use strict';

window.Notes = (function () {
  const $ = U.$;
  const board = () => $('#notes-board');

  function render() {
    const b = board();
    if (!b) return;
    b.innerHTML = '';
    const ns = Store.state.project.notes.slice().sort((a, b) => a.z - b.z);
    ns.forEach(n => addNoteEl(n));
  }

  function addNoteEl(n) {
    const b = board();
    const el = document.createElement('div');
    el.className = 'sticky-note' + (Store.state.selection && Store.state.selection.type === 'note' && Store.state.selection.id === n.id ? ' selected' : '');
    el.dataset.id = n.id;
    el.style.left = n.x + 'px';
    el.style.top = n.y + 'px';
    el.style.width = n.w + 'px';
    el.style.height = n.h + 'px';
    el.style.background = n.color;
    el.style.zIndex = n.z || 1;

    const head = document.createElement('div');
    head.className = 'sn-head';
    head.title = '拖动移动 · 双击换色';
    const del = document.createElement('button');
    del.className = 'sn-del';
    del.textContent = '×';
    del.title = '删除便签';
    del.addEventListener('click', e => { e.stopPropagation(); deleteNote(n.id); });
    head.appendChild(del);

    const body = document.createElement('div');
    body.className = 'sn-body';
    body.contentEditable = 'true';
    body.spellcheck = false;
    body.innerHTML = n.html;
    const saveBody = U.debounce(() => {
      Store.mutateSilent(p => {
        const nn = p.notes.find(x => x.id === n.id);
        if (nn) nn.html = body.innerHTML;
      }, { skipRefresh: true });
    }, 500);
    body.addEventListener('input', saveBody);
    body.addEventListener('mousedown', e => e.stopPropagation());

    const resize = document.createElement('div');
    resize.className = 'sn-resize';
    resize.title = '拖动调整大小';

    el.append(head, body, resize);
    bindInteractions(el, n, head, resize);
    b.appendChild(el);
  }

  function bindInteractions(el, n, head, resize) {
    el.addEventListener('click', e => {
      if (e.target.classList.contains('sn-del')) return;
      Store.select({ type: 'note', id: n.id });
    });

    head.addEventListener('mousedown', e => {
      if (e.target.classList.contains('sn-del')) return;
      e.preventDefault();
      Store.select({ type: 'note', id: n.id });
      const sx = e.clientX, sy = e.clientY, ox = n.x, oy = n.y;
      el.classList.add('dragging');
      const move = ev => {
        const b = board();
        const nx = U.clamp(ox + ev.clientX - sx, 0, Math.max(b.scrollWidth - 30, 0));
        const ny = U.clamp(oy + ev.clientY - sy, 0, Math.max(b.scrollHeight - 30, 0));
        el.style.left = nx + 'px';
        el.style.top = ny + 'px';
      };
      const up = () => {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        el.classList.remove('dragging');
        Store.mutateSilent(p => {
          const nn = p.notes.find(x => x.id === n.id);
          if (nn) { nn.x = parseFloat(el.style.left) || nn.x; nn.y = parseFloat(el.style.top) || nn.y; }
        }, { skipRefresh: true });
      };
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });

    resize.addEventListener('mousedown', e => {
      e.preventDefault();
      e.stopPropagation();
      Store.select({ type: 'note', id: n.id });
      const sx = e.clientX, sy = e.clientY, ow = n.w, oh = n.h;
      el.classList.add('resizing');
      const move = ev => {
        const w = Math.max(140, ow + ev.clientX - sx);
        const h = Math.max(100, oh + ev.clientY - sy);
        el.style.width = w + 'px';
        el.style.height = h + 'px';
      };
      const up = () => {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        el.classList.remove('resizing');
        Store.mutateSilent(p => {
          const nn = p.notes.find(x => x.id === n.id);
          if (nn) { nn.w = parseFloat(el.style.width) || nn.w; nn.h = parseFloat(el.style.height) || nn.h; }
        }, { skipRefresh: true });
      };
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });

    head.addEventListener('dblclick', e => {
      e.preventDefault();
      cycleColor(n.id);
    });

    el.addEventListener('contextmenu', e => {
      e.preventDefault();
      e.stopPropagation();
      Store.select({ type: 'note', id: n.id });
      U.showMenu(e.clientX, e.clientY, [
        { label: '🎨 更换颜色', action: () => cycleColor(n.id) },
        { label: '⬆ 置顶', action: () => bringTop(n.id) },
        { sep: true },
        { label: '删除便签', danger: true, action: () => deleteNote(n.id) },
      ]);
    });
  }

  /* ---------------- 操作 ---------------- */
  function addNote() {
    const colors = Store.NOTE_COLORS;
    const maxZ = Store.state.project.notes.reduce((m, n) => Math.max(m, n.z || 0), 0);
    const b = board();
    const n = {
      id: U.uid('n'),
      x: 40 + Math.round(Math.random() * Math.max(b.clientWidth - 300, 40)),
      y: 40 + Math.round(Math.random() * 180),
      w: 200, h: 150,
      color: colors[Math.floor(Math.random() * colors.length)],
      z: maxZ + 1,
      html: '<p>新便签，直接输入内容…</p>',
    };
    Store.mutateSilent(p => { p.notes.push(n); });
    Store.select({ type: 'note', id: n.id });
    render();
    const el = U.$('.sticky-note[data-id="' + n.id + '"]', b);
    if (el) U.$('.sn-body', el).focus();
  }

  function selectedNote() {
    const s = Store.state.selection;
    if (!s || s.type !== 'note') return null;
    return Store.state.project.notes.find(n => n.id === s.id) || null;
  }

  function cycleColor(id) {
    const n = Store.state.project.notes.find(x => x.id === id);
    if (!n) return;
    const colors = Store.NOTE_COLORS;
    const i = colors.indexOf(n.color);
    Store.mutateSilent(p => {
      const nn = p.notes.find(x => x.id === id);
      if (nn) nn.color = colors[(i + 1) % colors.length];
    }, { skipRefresh: true });
    render();
  }

  function bringTop(id) {
    const maxZ = Store.state.project.notes.reduce((m, n) => Math.max(m, n.z || 0), 0);
    Store.mutateSilent(p => {
      const nn = p.notes.find(x => x.id === id);
      if (nn) nn.z = maxZ + 1;
    }, { skipRefresh: true });
    render();
  }

  function deleteNote(id) {
    Store.mutateSilent(p => {
      const i = p.notes.findIndex(n => n.id === id);
      if (i >= 0) p.notes.splice(i, 1);
    }, { skipRefresh: true });
    if (Store.state.selection && Store.state.selection.id === id) Store.select(null);
    render();
  }

  function init() {
    $('#notes-add').addEventListener('click', addNote);
    $('#notes-color').addEventListener('click', () => {
      const n = selectedNote();
      if (n) cycleColor(n.id); else U.toast('请先选中一张便签');
    });
    $('#notes-bring').addEventListener('click', () => {
      const n = selectedNote();
      if (n) bringTop(n.id); else U.toast('请先选中一张便签');
    });
    $('#notes-delete').addEventListener('click', () => {
      const n = selectedNote();
      if (n) deleteNote(n.id); else U.toast('请先选中一张便签');
    });
    board().addEventListener('mousedown', e => {
      if (!e.target.closest('.sticky-note')) Store.select(null);
    });
  }

  return { init, render, addNote, cycleColor, deleteNote };
})();
