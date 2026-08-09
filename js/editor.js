/* ============================================================
   富文本编辑器 editor.js
   - 基于 contenteditable + execCommand，零依赖
   - 可复用的工具栏（文档页 / 事件块编辑弹窗）
   - 插入文件：txt / md / html / docx(Word) / 图片
   ============================================================ */
'use strict';

window.Editor = (function () {
  const exec = (cmd, val) => {
    const el = document.activeElement;
    if (el && el.isContentEditable) {
      document.execCommand(cmd, false, val);
      el.focus();
    }
  };

  const btn = (label, cmd, val, title, state) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = label;
    b.title = title || '';
    if (state) b.setAttribute('data-state', state);
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', () => {
      if (cmd === 'formatBlock') {
        const cur = document.queryCommandValue('formatBlock');
        exec('formatBlock', cur === val ? 'P' : val);
      } else {
        exec(cmd, val);
      }
      if (state) b.classList.toggle('on', document.queryCommandState(state));
      b.parentElement && updateStates(b.parentElement);
    });
    return b;
  };

  const sep = () => {
    const s = document.createElement('span');
    s.className = 'rt-sep';
    return s;
  };

  function updateStates(toolbar) {
    U.$$('button[data-state]', toolbar).forEach(b => {
      const cmd = b.getAttribute('data-state');
      try {
        b.classList.toggle('on', document.queryCommandState(cmd));
      } catch (e) { /* 忽略不支持的命令 */ }
    });
    const cur = document.queryCommandValue('formatBlock') || 'P';
    const sel = U.$('select.rt-block', toolbar);
    if (sel) sel.value = cur.toUpperCase();
  }

  /* ---------------- 插入文件 ---------------- */
  let lastEditable = null;
  document.addEventListener('focusin', e => {
    if (e.target && e.target.isContentEditable) lastEditable = e.target;
  });

  const hiddenInput = document.createElement('input');
  hiddenInput.type = 'file';
  hiddenInput.multiple = true;
  hiddenInput.accept = '.txt,.md,.markdown,.html,.htm,.docx,image/*';
  hiddenInput.style.display = 'none';
  document.body.appendChild(hiddenInput);

  function insertHTMLAtCaret(html, el) {
    const target = el || document.activeElement;
    if (target && target.isContentEditable) {
      target.focus();
      document.execCommand('insertHTML', false, html);
    }
  }

  function textToHTML(text) {
    const esc = U.escapeHtml(text);
    const lines = esc.split(/\r?\n/);
    let html = '', inList = false;
    const closeList = () => { if (inList) { html += '</ul>'; inList = false; } };
    lines.forEach(line => {
      const ul = line.match(/^\s*[-*+]\s+(.*)/);
      if (ul) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += '<li>' + ul[1] + '</li>';
        return;
      }
      closeList();
      const h1 = line.match(/^#\s+(.*)/), h2 = line.match(/^##\s+(.*)/), h3 = line.match(/^###\s+(.*)/);
      const quote = line.match(/^&gt;\s?(.*)/);
      if (h1) html += '<h1>' + h1[1] + '</h1>';
      else if (h2) html += '<h2>' + h2[1] + '</h2>';
      else if (h3) html += '<h3>' + h3[1] + '</h3>';
      else if (quote) html += '<blockquote>' + quote[1] + '</blockquote>';
      else if (!line.trim()) html += '<p><br></p>';
      else html += '<p>' + line + '</p>';
    });
    closeList();
    return html;
  }

  async function insertFiles(files, target) {
    if (!files || !files.length) return;
    target.focus();
    for (const file of files) {
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      try {
        if (ext === 'docx') {
          if (!window.mammoth) { U.toast('Word 解析库未加载，无法插入 docx', 'err'); continue; }
          const buf = await U.readFileAsArrayBuffer(file);
          const result = await mammoth.convertToHtml({ arrayBuffer: buf });
          insertHTMLAtCaret(result.value);
        } else if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(ext)) {
          const url = await U.readFileAsDataURL(file);
          insertHTMLAtCaret('<img src="' + url + '" alt="' + U.escapeAttr(file.name) + '" style="max-width:100%"/>');
        } else if (ext === 'html' || ext === 'htm') {
          const text = await U.readFileAsText(file);
          insertHTMLAtCaret(text);
        } else {
          const text = await U.readFileAsText(file);
          insertHTMLAtCaret(textToHTML(text));
        }
        U.toast('已插入 ' + file.name, 'ok');
      } catch (e) {
        console.error(e);
        U.toast('插入 ' + file.name + ' 失败', 'err');
      }
    }
  }

  function pickAndInsert(target) {
    const t = (target && target.isContentEditable) ? target : lastEditable;
    if (!t) { U.toast('请先点击编辑器，再插入文件'); return; }
    hiddenInput.onchange = () => {
      insertFiles(hiddenInput.files, t);
      hiddenInput.value = '';
    };
    hiddenInput.click();
  }

  /* ---------------- 构建工具栏 ---------------- */
  function buildToolbar(el) {
    el.classList.add('rt-toolbar');
    el.innerHTML = '';

    const blockSel = document.createElement('select');
    blockSel.className = 'rt-block';
    [['P', '正文'], ['H1', '标题 1'], ['H2', '标题 2'], ['H3', '标题 3'], ['BLOCKQUOTE', '引用'], ['PRE', '代码']]
      .forEach(([v, n]) => {
        const o = document.createElement('option');
        o.value = v; o.textContent = n;
        blockSel.appendChild(o);
      });
    blockSel.addEventListener('change', () => exec('formatBlock', blockSel.value));

    const sizeSel = document.createElement('select');
    [[1, '小'], [2, '正常'], [3, '大'], [4, '特大'], [5, '超大'], [6, '巨大']]
      .forEach(([v, n]) => {
        const o = document.createElement('option');
        o.value = v; o.textContent = n;
        sizeSel.appendChild(o);
      });
    sizeSel.addEventListener('change', () => exec('fontSize', sizeSel.value));

    const foreColor = document.createElement('input');
    foreColor.type = 'color'; foreColor.value = '#e8e8ea';
    foreColor.title = '文字颜色';
    foreColor.addEventListener('input', () => exec('foreColor', foreColor.value));

    const hlColor = document.createElement('input');
    hlColor.type = 'color'; hlColor.value = '#f59e0b';
    hlColor.title = '高亮颜色';
    hlColor.addEventListener('input', () => exec('hiliteColor', hlColor.value));

    const linkBtn = btn('🔗 链接', null, null, '插入链接');
    linkBtn.onclick = () => {
      const url = prompt('输入链接地址：', 'https://');
      if (url) exec('createLink', url);
    };
    const imgBtn = btn('🖼 图片', null, null, '插入图片');
    imgBtn.onclick = () => pickAndInsert(document.activeElement);

    const refBtn = btn('@ 引用', null, null, '插入资料库引用（@提及，悬停可预览）');
    refBtn.onclick = e => {
      if (window.Library && window.Library.pickRefInsert) {
        Library.pickRefInsert(e.clientX, e.clientY, document.activeElement);
      } else {
        U.toast('资料库尚未就绪');
      }
    };

    const fileBtn = document.createElement('span');
    fileBtn.className = 'rt-file-label';
    fileBtn.textContent = '📄 插入文件 (txt/md/docx)';
    fileBtn.addEventListener('mousedown', e => e.preventDefault());
    fileBtn.addEventListener('click', () => pickAndInsert(document.activeElement));

    const group = (...items) => items.forEach(i => el.appendChild(i));

    group(
      btn('↶', 'undo', null, '撤销'),
      btn('↷', 'redo', null, '重做'),
      sep(),
      btn('<b>B</b>', 'bold', null, '加粗', 'bold'),
      btn('<i>I</i>', 'italic', null, '斜体', 'italic'),
      btn('<u>U</u>', 'underline', null, '下划线', 'underline'),
      btn('<s>S</s>', 'strikeThrough', null, '删除线', 'strikeThrough'),
      sep(),
      blockSel,
      sizeSel,
      sep(),
      foreColor,
      hlColor,
      sep(),
      btn('• 列表', 'insertUnorderedList', null, '无序列表', 'insertUnorderedList'),
      btn('1. 列表', 'insertOrderedList', null, '有序列表', 'insertOrderedList'),
      sep(),
      btn('左', 'justifyLeft', null, '左对齐'),
      btn('中', 'justifyCenter', null, '居中'),
      btn('右', 'justifyRight', null, '右对齐'),
      sep(),
      btn('↔ 缩进', 'indent', null, '增加缩进'),
      btn('↔ 减少', 'outdent', null, '减少缩进'),
      sep(),
      linkBtn,
      imgBtn,
      refBtn,
      btn('— 分隔线', 'insertHorizontalRule', null, '插入分隔线'),
      btn('⌫ 清除格式', 'removeFormat', null, '清除格式'),
      sep(),
      fileBtn,
    );

    ['mouseup', 'keyup', 'input'].forEach(ev =>
      document.addEventListener(ev, () => { if (el.parentElement) updateStates(el); })
    );
  }

  return { buildToolbar, insertHTMLAtCaret, textToHTML, insertFiles, exec };
})();
