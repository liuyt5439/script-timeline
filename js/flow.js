/* ============================================================
   流程图连线 flow.js
   - 在事件块之间绘制箭头（贝塞尔曲线 + 标签）
   - 连线模式：点起点 → 点终点
   - 连线的选中 / 重命名 / 反向 / 删除
   ============================================================ */
'use strict';

window.Flow = (function () {
  const NS = 'http://www.w3.org/2000/svg';
  const $ = U.$;
  let posMap = {};
  let mousePoint = null;   // 连线模式下鼠标位置（画布坐标）

  const setPositions = m => { posMap = m; };

  function ensureMarker(svg) {
    if ($('#arrow-marker', svg)) return;
    const defs = document.createElementNS(NS, 'defs');
    defs.innerHTML =
      '<marker id="arrow-marker" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">' +
      '<path d="M 0 1 L 9 5 L 0 9 z" fill="#8b93a3"/></marker>';
    svg.appendChild(defs);
  }

  function svgPath(x1, y1, x2, y2) {
    const dy = Math.max(26, Math.abs(y2 - y1) * 0.4);
    return 'M ' + x1 + ' ' + y1 +
      ' C ' + x1 + ' ' + (y1 + dy) + ', ' + x2 + ' ' + (y2 - dy) + ', ' + x2 + ' ' + y2;
  }

  function render() {
    const svg = $('#tl-links');
    if (!svg) return;
    ensureMarker(svg);
    U.$$('.link-group', svg).forEach(g => g.remove());

    const links = Store.links();
    const sel = Store.state.selection && Store.state.selection.type === 'link' ? Store.state.selection.id : null;

    links.forEach(l => {
      const pa = posMap[l.from];
      const pb = posMap[l.to];
      if (!pa || !pb) return;
      const x1 = pa.x + pa.w / 2, y1 = pa.y + pa.h;
      const x2 = pb.x + pb.w / 2, y2 = pb.y;
      const d = svgPath(x1, y1, x2, y2);

      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'link-group');
      g.setAttribute('data-id', l.id);

      const hit = document.createElementNS(NS, 'path');
      hit.setAttribute('d', d);
      hit.setAttribute('class', 'link-hit');
      hit.setAttribute('fill', 'none');
      hit.setAttribute('marker-end', 'url(#arrow-marker)');

      const vis = document.createElementNS(NS, 'path');
      vis.setAttribute('d', d);
      vis.setAttribute('class', 'link-path' + (sel === l.id ? ' link-selected' : ''));
      vis.setAttribute('fill', 'none');

      g.append(hit, vis);

      if (l.label) {
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - 6;
        const t = document.createElementNS(NS, 'text');
        t.setAttribute('x', mx);
        t.setAttribute('y', my);
        t.setAttribute('class', 'link-label');
        t.setAttribute('text-anchor', 'middle');
        t.textContent = l.label;
        g.appendChild(t);
      }

      hit.addEventListener('click', e => {
        e.stopPropagation();
        Store.select({ type: 'link', id: l.id });
      });
      hit.addEventListener('contextmenu', e => {
        e.preventDefault();
        e.stopPropagation();
        Store.select({ type: 'link', id: l.id });
        U.showMenu(e.clientX, e.clientY, [
          { label: '重命名连线', action: () => renameLink(l.id) },
          { label: '反向', action: () => {
            Store.mutate('反向连线', () => { const t = l.from; l.from = l.to; l.to = t; });
          } },
          { label: '删除连线', danger: true, action: () => deleteLink(l.id) },
        ]);
      });
      svg.appendChild(g);
    });

    // 连线模式下的临时虚线
    if (Store.state.linkFrom && mousePoint) {
      const src = posMap[Store.state.linkFrom];
      if (src) {
        const x1 = src.x + src.w / 2, y1 = src.y + src.h;
        const temp = document.createElementNS(NS, 'path');
        temp.setAttribute('d', svgPath(x1, y1, mousePoint.x, mousePoint.y));
        temp.setAttribute('class', 'link-temp');
        temp.setAttribute('fill', 'none');
        temp.setAttribute('marker-end', 'url(#arrow-marker)');
        svg.appendChild(temp);
      }
    }
  }

  /* ---------------- 连线模式 ---------------- */
  function beginLink(fromId) {
    if (Store.state.linkFrom === fromId) { cancelLink(); return; }
    Store.state.linkFrom = fromId;
    U.toast('请点击目标事件块完成连线（Esc 取消）');
    updateLinkUI();
    Store.emit('change', {});
  }

  function cancelLink() {
    Store.state.linkFrom = null;
    mousePoint = null;
    updateLinkUI();
    Store.emit('change', {});
  }

  function updateLinkUI() {
    const sc = $('#tl-scroll');
    sc.classList.toggle('link-mode', !!Store.state.linkFrom);
    U.$$('.source-hint').forEach(e => e.classList.remove('source-hint'));
    if (Store.state.linkFrom) {
      const src = U.$('.block[data-id="' + Store.state.linkFrom + '"]');
      if (src) src.classList.add('source-hint');
    }
  }

  function handleDocumentClick(e) {
    if (!Store.state.linkFrom) return;
    const block = e.target.closest('.block');
    if (!block) return;
    const toId = block.dataset.id;
    if (toId === Store.state.linkFrom) { cancelLink(); return; }
    const dup = Store.links().find(l => l.from === Store.state.linkFrom && l.to === toId);
    if (dup) { U.toast('这条连线已经存在', 'err'); cancelLink(); return; }
    const l = { id: U.uid('l'), from: Store.state.linkFrom, to: toId, label: '' };
    Store.mutate('添加连线', () => { Store.links().push(l); });
    Store.state.linkFrom = null;
    updateLinkUI();
    U.toast('连线完成', 'ok');
  }

  function bindMouseTrack() {
    const sc = $('#tl-scroll');
    sc.addEventListener('mousemove', e => {
      if (!Store.state.linkFrom) return;
      const rect = sc.getBoundingClientRect();
      mousePoint = {
        x: e.clientX - rect.left + sc.scrollLeft,
        y: e.clientY - rect.top + sc.scrollTop,
      };
      const svg = $('#tl-links');
      U.$$('.link-temp', svg).forEach(p => p.remove());
      render();
    });
  }

  /* ---------------- 连线操作 ---------------- */
  function renameLink(id) {
    const l = Store.linkById(id);
    if (!l) return;
    const v = prompt('连线标签（可留空）：', l.label || '');
    if (v == null) return;
    Store.mutate('重命名连线', () => { l.label = v.trim(); });
  }

  function deleteLink(id) {
    Store.mutate('删除连线', () => {
      const ls = Store.links();
      const i = ls.findIndex(l => l.id === id);
      if (i >= 0) ls.splice(i, 1);
    });
    if (Store.state.selection && Store.state.selection.id === id) Store.select(null);
  }

  function init() {
    document.addEventListener('click', handleDocumentClick, true);
    bindMouseTrack();
    $('#tl-link-mode').addEventListener('click', () => {
      if (Store.state.linkFrom) { cancelLink(); return; }
      const sel = Store.state.selection;
      if (sel && sel.type === 'block') {
        beginLink(sel.id);
      } else {
        U.toast('请先选中一个事件块作为连线起点');
      }
    });
  }

  return { init, render, setPositions, beginLink, cancelLink, updateLinkUI, deleteLink };
})();
