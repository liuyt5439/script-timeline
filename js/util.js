/* ============================================================
   通用工具：DOM 查询、ID 生成、防抖、提示、右键菜单、下载
   ============================================================ */
'use strict';

window.U = (function () {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  let _seq = 1;
  const uid = (p = 'id') => `${p}_${Date.now().toString(36)}_${(_seq++).toString(36)}`;

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const isNum = v => typeof v === 'number' && isFinite(v);

  const debounce = (fn, ms = 300) => {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  };

  const escapeHtml = s => String(s == null ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const escapeAttr = s => escapeHtml(s);

  const stripHtml = html => {
    const d = document.createElement('div');
    d.innerHTML = html || '';
    return d.textContent || '';
  };

  const download = (filename, content, mime = 'application/octet-stream') => {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  /* ---------------- 轻提示 ---------------- */
  const toast = (msg, type = '', ms = 2400) => {
    const box = $('#toast-box');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; }, ms - 250);
    setTimeout(() => el.remove(), ms);
  };

  /* ---------------- 右键菜单 ---------------- */
  // items: [{label, action, danger?, sep?}]
  const showMenu = (x, y, items) => {
    hideMenu();
    const menu = $('#context-menu');
    menu.innerHTML = '';
    items.forEach(it => {
      if (it.sep) {
        const d = document.createElement('div');
        d.className = 'cm-sep';
        menu.appendChild(d);
        return;
      }
      const b = document.createElement('button');
      b.className = 'cm-item' + (it.danger ? ' danger' : '');
      b.textContent = it.label;
      b.addEventListener('click', () => { hideMenu(); it.action && it.action(); });
      menu.appendChild(b);
    });
    menu.hidden = false;
    const r = menu.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    menu.style.left = clamp(x, 4, vw - r.width - 4) + 'px';
    menu.style.top = clamp(y, 4, vh - r.height - 4) + 'px';
  };

  const hideMenu = () => {
    const menu = $('#context-menu');
    if (menu) menu.hidden = true;
  };

  const onGlobalClick = e => {
    const menu = $('#context-menu');
    if (menu && !menu.hidden && !menu.contains(e.target)) hideMenu();
  };
  document.addEventListener('mousedown', onGlobalClick);

  /* ---------------- 剪贴板（富文本用） ---------------- */
  const copyHTML = async html => {
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([stripHtml(html)], { type: 'text/plain' }),
      })]);
      return true;
    } catch (e) {
      try {
        await navigator.clipboard.writeText(stripHtml(html));
        return true;
      } catch (e2) {
        return false;
      }
    }
  };

  /* ---------------- 文件读取 ---------------- */
  const readFileAsText = file => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsText(file, 'utf-8');
  });

  const readFileAsArrayBuffer = file => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsArrayBuffer(file);
  });

  const readFileAsDataURL = file => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });

  const niceTime = u => {
    const beats = Store.state.project.timeline.beats;
    // 找到最近的节点作为参考
    let best = beats[0], bestDist = Infinity;
    beats.forEach(b => {
      const d = Math.abs(b.pos - u);
      if (d < bestDist) { bestDist = d; best = b; }
    });
    return `${best.label}${bestDist > 0.02 ? ` +${bestDist.toFixed(2)}` : ''}`;
  };

  return {
    $, $$, uid, clamp, lerp, isNum,
    debounce, escapeHtml, escapeAttr, stripHtml,
    download, toast, showMenu, hideMenu, copyHTML,
    readFileAsText, readFileAsArrayBuffer, readFileAsDataURL,
    niceTime,
  };
})();
