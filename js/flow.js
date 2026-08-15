/* ============================================================
   流程图连线 flow.js
   - 事件块四边正中间各有一个「挂钩」，连线从挂钩出发、挂到挂钩上
   - 起点 / 终点方向可选；中间可点空白添加折点自定义轨迹（只横竖）
   - 自动选路绕开事件块；自定义轨迹严格按折点走，不被改写
   - 标注：可编辑内容（双击）、可拖动位置（右键重置）
   ============================================================ */
'use strict';

window.Flow = (function () {
  const NS = 'http://www.w3.org/2000/svg';
  const $ = U.$;
  const DEF_COLOR = '#8b93a3';
  const SIDE_NAME = { left: '左', right: '右', top: '上', bottom: '下' };
  let posMap = {};
  let mousePoint = null;      // 连线模式下鼠标位置（画布坐标）
  let waypoints = [];         // 用户点击空白添加的折点
  let linkFromSide = 'right'; // 起点挂钩方向

  const setPositions = m => { posMap = m; };

  /* ---------------- 箭头标记（按颜色懒生成） ---------------- */
  function ensureMarker(svg, color) {
    let defs = svg.querySelector('defs');
    if (!defs) {
      defs = document.createElementNS(NS, 'defs');
      svg.appendChild(defs);
    }
    const c = color || DEF_COLOR;
    const id = 'arrow-marker' + c.replace('#', '');
    if ($('#' + id, svg)) return id;
    const m = document.createElementNS(NS, 'marker');
    m.setAttribute('id', id);
    m.setAttribute('viewBox', '0 0 10 10');
    m.setAttribute('refX', '8');
    m.setAttribute('refY', '5');
    m.setAttribute('markerWidth', '3');
    m.setAttribute('markerHeight', '3');
    m.setAttribute('orient', 'auto-start-reverse');
    m.innerHTML = '<path d="M 0 1 L 9 5 L 0 9 z" fill="' + c + '"/>';
    defs.appendChild(m);
    return id;
  }

  /* ---------------- 挂钩（锚点） ---------------- */
  function anchorOf(pa, side) {
    if (side === 'left') return [pa.x, pa.y + pa.h / 2];
    if (side === 'right') return [pa.x + pa.w, pa.y + pa.h / 2];
    if (side === 'top') return [pa.x + pa.w / 2, pa.y];
    return [pa.x + pa.w / 2, pa.y + pa.h];
  }

  /* ---------------- 浮动锚点（借鉴 draw.io / mxGraph 的连接点逻辑） ----------------
     自由连线时，起点/终点不再锁死在事件块边的中点，而是沿所选边滑动：
     先取“折点”在该边方向上的坐标，再夹到边的长度范围内（多退少补）。
     这样最后一段直接对准边，不需要为了迁就中点额外拐一个弯。 */
  function floatingAnchor(pa, side, toward) {
    const [tx, ty] = toward;
    if (side === 'left') return [pa.x, U.clamp(ty, pa.y, pa.y + pa.h)];
    if (side === 'right') return [pa.x + pa.w, U.clamp(ty, pa.y, pa.y + pa.h)];
    if (side === 'top') return [U.clamp(tx, pa.x, pa.x + pa.w), pa.y];
    return [U.clamp(tx, pa.x, pa.x + pa.w), pa.y + pa.h];
  }

  // 最后一段：从最后一个折点垂直进入目标边（终点锚点已按折点方向浮动）
  function tailToAnchor(L, B, toSide) {
    if (toSide === 'left' || toSide === 'right') {
      if (Math.abs(L[1] - B[1]) < 0.5) return [B];
      return [[L[0], B[1]], B];
    }
    if (Math.abs(L[0] - B[0]) < 0.5) return [B];
    return [[B[0], L[1]], B];
  }

  /* ---------------- 折线工具 ---------------- */
  function dedupe(pts) {
    return pts.filter((p, i, arr) => i === 0 || p[0] !== arr[i - 1][0] || p[1] !== arr[i - 1][1]);
  }

  function pathOf(pts) {
    const p = dedupe(pts);
    return 'M ' + p[0][0] + ' ' + p[0][1] + p.slice(1).map(x => ' L ' + x[0] + ' ' + x[1]).join('');
  }

  function cornerOf(L, C) {
    return Math.abs(C.x - L[0]) >= Math.abs(C.y - L[1]) ? [C.x, L[1]] : [L[0], C.y];
  }

  function segCrosses(p1, p2, obstacles) {
    const x0 = Math.min(p1[0], p2[0]), x1 = Math.max(p1[0], p2[0]);
    const y0 = Math.min(p1[1], p2[1]), y1 = Math.max(p1[1], p2[1]);
    return (obstacles || []).some(o => o.x < x1 && o.x + o.w > x0 && o.y < y1 && o.y + o.h > y0);
  }

  function pushChannelX(cx, y0, y1, obstacles, dir) {
    let x = cx;
    let guard = 0;
    while (guard++ < 30) {
      const hit = (obstacles || []).find(o =>
        o.y < Math.max(y0, y1) && o.y + o.h > Math.min(y0, y1) && o.x <= x && x <= o.x + o.w);
      if (!hit) break;
      x = dir > 0 ? hit.x + hit.w + 20 : hit.x - 20;
    }
    return x;
  }

  function pushChannelY(cy, x0, x1, obstacles, dir) {
    let y = cy;
    let guard = 0;
    while (guard++ < 30) {
      const hit = (obstacles || []).find(o =>
        o.x < Math.max(x0, x1) && o.x + o.w > Math.min(x0, x1) && o.y <= y && y <= o.y + o.h);
      if (!hit) break;
      y = dir > 0 ? hit.y + hit.h + 20 : hit.y - 20;
    }
    return y;
  }

  // 自动选路：起点挂钩 → 终点挂钩，最后一段垂直于终点方向，绕开事件块
  function routeBetween(A, B, toSide, obstacles) {
    const ax = A[0], ay = A[1], bx = B[0], by = B[1];
    const isH = toSide === 'left' || toSide === 'right';
    const dir = (toSide === 'left' || toSide === 'top') ? -1 : 1;
    if (isH) {
      if (Math.abs(ay - by) < 0.5 && !segCrosses(A, B, obstacles)) return [A, B];
      const cx = pushChannelX(bx + dir * 40, Math.min(ay, by), Math.max(ay, by), obstacles, dir);
      return dedupe([[ax, ay], [cx, ay], [cx, by], [bx, by]]);
    }
    if (Math.abs(ax - bx) < 0.5 && !segCrosses(A, B, obstacles)) return [A, B];
    const cy = pushChannelY(by + dir * 40, Math.min(ax, bx), Math.max(ax, bx), obstacles, dir);
    return dedupe([[ax, ay], [ax, cy], [bx, cy], [bx, by]]);
  }

  // 自定义轨迹：起点浮动锚点 → 用户折点 → 终点浮动锚点
  // 折点严格按用户点击走；只有首尾两小段由浮动锚点自动“多退少补”
  function customPoints(pa, pb, l) {
    const path = (l.path || []).map(w => Array.isArray(w) ? w : [w.x, w.y]);
    const toSide = l.toSide || 'left';
    const fromSide = l.fromSide || 'right';
    if (!path.length) {
      // 没有折点时退回自动路由（固定中点锚点）
      return routeBetween(anchorOf(pa, fromSide), anchorOf(pb, toSide), toSide, []);
    }
    const A = floatingAnchor(pa, fromSide, path[0]);
    const pts = [A];
    path.forEach(w => pts.push([w[0], w[1]]));
    const L = pts[pts.length - 1];
    const B = floatingAnchor(pb, toSide, L);
    tailToAnchor(L, B, toSide).forEach(p => pts.push(p));
    return dedupe(pts);
  }

  // 连线模式临时预览：起点浮动锚点 → 折点 → 光标（横竖拐角）
  function tempPoints(pa, path, cursor) {
    const first = (path && path.length) ? path[0] : cursor;
    const pts = [floatingAnchor(pa, linkFromSide, first)];
    (path || []).forEach(w => pts.push([w[0], w[1]]));
    pts.push(cornerOf(pts[pts.length - 1], cursor), [cursor.x, cursor.y]);
    return dedupe(pts);
  }

  /* ---------------- 方向选择器 ---------------- */
  function showDirPicker(blockId, onPick, title) {
    const el = U.$('.block[data-id="' + blockId + '"]');
    if (!el) return;
    const r = el.getBoundingClientRect();
    const box = document.createElement('div');
    box.className = 'dir-picker';
    box.title = title || '选择方向';
    box.innerHTML =
      '<button data-d="top" title="上">↑</button>' +
      '<button data-d="right" title="右">→</button>' +
      '<button data-d="bottom" title="下">↓</button>' +
      '<button data-d="left" title="左">←</button>';
    box.style.left = Math.max(6, r.left + r.width / 2 - 76) + 'px';
    box.style.top = Math.max(6, r.top + r.height / 2 - 22) + 'px';
    document.body.appendChild(box);
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      box.remove();
      onPick(b.dataset.d);
    });
    setTimeout(() => {
      const h = e => { if (!box.contains(e.target)) { box.remove(); document.removeEventListener('mousedown', h); } };
      document.addEventListener('mousedown', h);
    }, 0);
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    const svg = $('#tl-links');
    if (!svg) return;
    ensureMarker(svg);
    U.$$('.link-group', svg).forEach(g => g.remove());
    U.$$('.link-temp', svg).forEach(p => p.remove());

    const links = Store.links();
    const sel = Store.state.selection && Store.state.selection.type === 'link' ? Store.state.selection.id : null;

    links.forEach(l => {
      const pa = posMap[l.from];
      const pb = posMap[l.to];
      if (!pa || !pb) return;
      const fromSide = l.fromSide || 'right';
      const toSide = l.toSide || 'left';
      const obstacles = [];
      Object.keys(posMap).forEach(id => { if (id !== l.from) obstacles.push(posMap[id]); });
      let pts;
      if (l.path && l.path.length) {
        pts = customPoints(pa, pb, l);
      } else {
        pts = routeBetween(anchorOf(pa, fromSide), anchorOf(pb, toSide), toSide, obstacles);
      }
      const d = pathOf(pts);
      const color = l.color || DEF_COLOR;
      const markerId = ensureMarker(svg, color);

      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'link-group');
      g.setAttribute('data-id', l.id);

      const hit = document.createElementNS(NS, 'path');
      hit.setAttribute('d', d);
      hit.setAttribute('class', 'link-hit');
      hit.setAttribute('fill', 'none');
      hit.setAttribute('marker-end', 'url(#' + markerId + ')');

      const vis = document.createElementNS(NS, 'path');
      vis.setAttribute('d', d);
      vis.setAttribute('class', 'link-path' + (sel === l.id ? ' link-selected' : ''));
      vis.setAttribute('fill', 'none');
      if (l.color) vis.setAttribute('stroke', l.color);

      g.append(hit, vis);

      if (l.label) {
        const t = document.createElementNS(NS, 'text');
        t.setAttribute('class', 'link-label');
        t.setAttribute('text-anchor', 'middle');
        t.textContent = l.label;
        if (l.labelPos) {
          t.setAttribute('x', l.labelPos.x);
          t.setAttribute('y', l.labelPos.y);
        } else {
          const measure = document.createElementNS(NS, 'text');
          measure.setAttribute('class', 'link-label');
          measure.textContent = l.label;
          svg.appendChild(measure);
          const tw = measure.getComputedTextLength() || l.label.length * 12;
          measure.remove();
          const last = pts[pts.length - 1];
          const prev = pts[pts.length - 2];
          if (prev && Math.abs(last[1] - prev[1]) < 0.5) {
            const dirH = last[0] >= prev[0] ? 1 : -1;
            const endX = last[0] - dirH * 8;
            const startX = endX - dirH * tw;
            t.setAttribute('x', (startX + endX) / 2);
            t.setAttribute('y', last[1] + 1);          // 基线压在线上（直线 = 下划线）
          } else {
            const dirV = prev && last[1] >= prev[1] ? 1 : -1;
            t.setAttribute('x', last[0] + dirV * (tw / 2 + 8));
            t.setAttribute('y', prev ? (prev[1] + last[1]) / 2 : last[1]);
          }
        }
        bindLabel(t, l);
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
        const items = [
          { label: '✏️ 编辑标注…', action: () => editLabel(l.id) },
          { label: '🎨 设置连线颜色…', action: () => setLinkColor(l.id) },
          { label: '⬆️ 起点方向：' + SIDE_NAME[fromSide], action: () =>
            showDirPicker(l.from, side => Store.mutate('设置起点方向', () => { l.fromSide = side; }), '选择起点方向') },
          { label: '⤴️ 终点方向：' + SIDE_NAME[toSide], action: () =>
            showDirPicker(l.to, side => Store.mutate('设置终点方向', () => { l.toSide = side; }), '选择终点方向') },
        ];
        if (l.labelPos) items.push({ label: '↺ 重置标注位置', action: () => Store.mutate('重置标注位置', () => { delete l.labelPos; }) });
        if (l.color) items.push({ label: '恢复默认颜色', action: () => Store.mutate('清除连线颜色', () => { l.color = ''; }) });
        if (l.path && l.path.length) items.push({ label: '↺ 恢复自动轨迹', action: () => Store.mutate('清除连线轨迹', () => { l.path = undefined; }) });
        items.push({ label: '反向', action: () => {
          Store.mutate('反向连线', () => {
            const t2 = l.from; l.from = l.to; l.to = t2;
            const s = l.fromSide; l.fromSide = l.toSide; l.toSide = s;
          });
        } });
        items.push({ sep: true });
        items.push({ label: '删除连线', danger: true, action: () => deleteLink(l.id) });
        U.showMenu(e.clientX, e.clientY, items);
      });
      svg.appendChild(g);
    });

    // 连线模式下的临时虚线（起点挂钩 → 折点 → 光标）
    if (Store.state.linkFrom && mousePoint) {
      const src = posMap[Store.state.linkFrom];
      if (src) {
        const temp = document.createElementNS(NS, 'path');
        temp.setAttribute('d', pathOf(tempPoints(src, waypoints, mousePoint)));
        temp.setAttribute('class', 'link-temp');
        temp.setAttribute('fill', 'none');
        temp.setAttribute('marker-end', 'url(#' + ensureMarker(svg) + ')');
        svg.appendChild(temp);
      }
    }
  }

  /* ---------------- 标注交互：编辑内容 / 拖动位置 ---------------- */
  function bindLabel(t, l) {
    t.addEventListener('dblclick', e => {
      e.preventDefault();
      e.stopPropagation();
      editLabel(l.id);
    });
    t.addEventListener('mousedown', e => {
      e.preventDefault();
      e.stopPropagation();
      Store.select({ type: 'link', id: l.id });
      const ox = parseFloat(t.getAttribute('x')), oy = parseFloat(t.getAttribute('y'));
      const move = ev => {
        t.setAttribute('x', ox + (ev.clientX - e.clientX));
        t.setAttribute('y', oy + (ev.clientY - e.clientY));
      };
      const up = () => {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        Store.mutate('移动连线标注', () => {
          l.labelPos = { x: parseFloat(t.getAttribute('x')), y: parseFloat(t.getAttribute('y')) };
        });
      };
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });
  }

  function editLabel(id) {
    const l = Store.linkById(id);
    if (!l) return;
    const v = prompt('连线标注（可留空）：', l.label || '');
    if (v == null) return;
    Store.mutate('编辑连线标注', () => { l.label = v.trim(); });
  }

  /* ---------------- 连线模式 ---------------- */
  function resetLinkState() {
    Store.state.linkFrom = null;
    mousePoint = null;
    waypoints = [];
    linkFromSide = 'right';
  }

  function beginLink(fromId) {
    if (Store.state.linkFrom === fromId) { cancelLink(); return; }
    showDirPicker(fromId, side => {
      Store.state.linkFrom = fromId;
      linkFromSide = side;
      waypoints = [];
      updateLinkUI();
      Store.emit('change', {});
      U.toast('已从「' + SIDE_NAME[side] + '」出发：点目标块选终点方向，点空白加折点（Esc 取消）');
    }, '选择连线起点方向');
  }

  function cancelLink() {
    resetLinkState();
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

  function completeLink(toId, toSide) {
    const fromId = Store.state.linkFrom;
    const l = { id: U.uid('l'), from: fromId, to: toId, fromSide: linkFromSide, toSide: toSide, label: '', color: '' };
    if (waypoints.length) {
      l.path = waypoints.slice();
      const label = prompt('连线标注（可留空）：', '');
      if (label) l.label = label;
    }
    Store.mutate('添加连线', () => { Store.links().push(l); });
    resetLinkState();
    updateLinkUI();
    // mutate 触发重绘时连线模式还未退出，会把临时虚线一起画出来；
    // 这里在状态清空后再触发一次重绘，确保虚线消失
    Store.emit('change', {});
    U.toast('连线完成' + (l.path ? '（已保存自定义轨迹）' : '') + '；双击标注可编辑', 'ok');
  }

  function handleDocumentClick(e) {
    if (!Store.state.linkFrom) return;
    if (e.target.closest && e.target.closest('.dir-picker')) return;
    const block = e.target.closest ? e.target.closest('.block') : null;
    const src = posMap[Store.state.linkFrom];
    if (block) {
      const toId = block.dataset.id;
      if (toId === Store.state.linkFrom) { cancelLink(); return; }
      const dup = Store.links().find(l => l.from === Store.state.linkFrom && l.to === toId);
      if (dup) { U.toast('这条连线已经存在', 'err'); cancelLink(); return; }
      e.preventDefault();
      e.stopPropagation();
      showDirPicker(toId, side => completeLink(toId, side), '选择连线终点方向');
      return;
    }
    // 点击空白：添加折点（随光标主轴自动判断拐角）
    if (!src || !mousePoint) return;
    e.preventDefault();
    e.stopPropagation();
    const last = waypoints.length ? waypoints[waypoints.length - 1] : anchorOf(src, linkFromSide);
    waypoints.push(cornerOf(last, mousePoint));
    render();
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
      render();
    });
  }

  /* ---------------- 连线操作 ---------------- */
  function setLinkColor(id) {
    const l = Store.linkById(id);
    if (!l) return;
    const inp = document.createElement('input');
    inp.type = 'color';
    inp.value = l.color || DEF_COLOR;
    inp.style.position = 'fixed';
    inp.style.left = '-9999px';
    document.body.appendChild(inp);
    inp.onchange = () => {
      Store.mutate('设置连线颜色', () => { l.color = inp.value; });
      inp.remove();
    };
    inp.onblur = () => setTimeout(() => inp.remove(), 300);
    inp.click();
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

  return {
    init, render, setPositions, beginLink, cancelLink, updateLinkUI, deleteLink,
    // 供单元测试使用（纯函数）
    _test: { customPoints, tempPoints, floatingAnchor, tailToAnchor, routeBetween },
  };
})();
