/* ============================================================
   时间轴 timeline.js
   - 支持横向 / 纵向两种布局（h：时间从左到右；v：时间从上到下）
   - 标尺与可编辑时间标签（点击节点下方文字即可改）
   - 滚轮缩放（以鼠标为中心）、拖动平移、适配视图
   - 时间节点：插入（自动均分）、拖动微调、均分、删除
   - 播放头：点击标尺放置、拖动移动
   ============================================================ */
'use strict';

window.Timeline = (function () {
  const SIDEBAR_W = 224;   // 侧栏宽度（横向=剧情线栏；纵向=时间轴栏）
  const RULER_H = 62;      // 横向模式标尺高度
  const HEADER_H = 52;     // 纵向模式剧情线表头高度
  const LANE_H = 68;       // 横向模式每道高度（默认，可逐线调整）
  const LANE_W = 170;      // 纵向模式每道宽度
  const BASE_PX = 110;
  const MIN_ZOOM = 0.15;
  const MAX_ZOOM = 6;
  const MINOR_STEPS = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5];

  const $ = U.$;
  const isV = () => Store.state.layout === 'v';

  const zoom = () => Store.state.project.timeline.zoom || 1;
  const setZoom = z => { Store.state.project.timeline.zoom = U.clamp(z, MIN_ZOOM, MAX_ZOOM); };
  const pxPerUnit = () => BASE_PX * zoom();
  const unitToPx = u => u * pxPerUnit();
  const pxToUnit = px => px / pxPerUnit();
  // 时间方向的内容长度（单位→像素）
  const contentWidth = () => (Store.timelineExtent() + 1.5) * pxPerUnit();
  const scrollEl = () => $('#tl-scroll');
  const canvasEl = () => $('#tl-canvas');
  const rulerInner = () => $('#tl-ruler-inner');

  // 几何助手：横向/纵向共用
  const geom = {
    isV,
    // 时间轴起点在画布中的偏移（时间方向）
    axisOffset: () => isV() ? HEADER_H : SIDEBAR_W,
    // 轨道方向起点在画布中的偏移
    crossOffset: () => isV() ? SIDEBAR_W : RULER_H,
    // 事件交互时沿时间方向的客户端位移
    clientDelta: (e, s) => (isV() ? e.clientY : e.clientX) - s,
    clientPos: e => isV() ? e.clientY : e.clientX,
    // 事件交互时沿轨道方向（垂直于时间轴）的客户端位置 / 位移
    crossPos: e => isV() ? e.clientX : e.clientY,
    crossDelta: (e, s) => (isV() ? e.clientX : e.clientY) - s,
    // 鼠标位置→单位
    unitFromClient: (cx, cy) => {
      const sc = scrollEl();
      const rect = sc.getBoundingClientRect();
      const p = isV()
        ? cy - rect.top + sc.scrollTop - HEADER_H
        : cx - rect.left + sc.scrollLeft - SIDEBAR_W;
      return pxToUnit(p);
    },
    // 单位→画布内“时间方向”像素
    axisPx: u => u * pxPerUnit(),
  };

  function pickStep(ppu) {
    for (const s of MINOR_STEPS) if (s * ppu >= 8) return s;
    return 5;
  }

  /* ---------------- 布局切换 ---------------- */
  function ensureLayoutDOM() {
    const v = isV();
    $('#tl-ruler').hidden = v;
    $('#tl-body').hidden = v;
    $('#tl-vtop').hidden = !v;
    $('#tl-vcorner').hidden = !v;
    $('#tl-vaxis').hidden = !v;
    $('#tl-vheader').hidden = !v;
    $('#tl-vtracks').hidden = !v;
    scrollEl().classList.toggle('layout-v', v);
  }

  /* ---------------- 均分 / 插入 / 删除节点 ---------------- */
  function evenDistribute(bs) {
    bs.sort((a, b) => a.pos - b.pos);
    bs.forEach((b, i) => { b.pos = i; });
    Store.resyncBlocks();
  }

  function evenBeats() {
    Store.mutate('均分时间节点', () => evenDistribute(Store.beats()));
  }

  function insertBeatAfter(beatId) {
    const bs = Store.beats();
    const sorted = bs.slice().sort((a, b) => a.pos - b.pos);
    let i = sorted.findIndex(b => b.id === beatId);
    if (i < 0) i = sorted.length - 1;
    Store.mutate('插入时间节点', () => {
      const before = sorted[i];
      const after = sorted[i + 1] || null;
      const newPos = after ? (before.pos + after.pos) / 2 : before.pos + 1;
      bs.push({ id: U.uid('b'), pos: newPos, label: '新节点' });
      evenDistribute(bs);
    });
  }

  function insertBeatSmart() {
    const bs = Store.beats();
    const sorted = bs.slice().sort((a, b) => a.pos - b.pos);
    const ph = Store.state.playhead;
    let at = sorted.length;   // 默认插入到末尾
    if (ph != null) {
      const idx = sorted.findIndex(b => b.pos > ph);
      if (idx === 0) at = 0;            // 播放头在最前 → 插到最前
      else if (idx > 0) at = idx;       // 插到第一个比播放头大的节点之前
    }
    Store.mutate('插入时间节点', () => {
      const before = at > 0 ? sorted[at - 1] : null;
      const after = at < sorted.length ? sorted[at] : null;
      const newPos = before && after ? (before.pos + after.pos) / 2
        : before ? before.pos + 1
        : after ? after.pos - 0.5
        : 0;
      bs.push({ id: U.uid('b'), pos: newPos, label: '新节点' });
      evenDistribute(bs);
    });
  }

  function deleteBeat(beatId) {
    const bs = Store.beats();
    if (bs.length <= 2) { U.toast('至少要保留两个时间节点', 'err'); return; }
    Store.mutate('删除时间节点', () => {
      const i = bs.findIndex(b => b.id === beatId);
      if (i >= 0) bs.splice(i, 1);
      evenDistribute(bs);
    });
    if (Store.state.selection && Store.state.selection.id === beatId) Store.select(null);
  }

  /* ---------------- 播放头 ---------------- */
  function setPlayhead(u) {
    Store.state.playhead = u;
    renderPlayhead();
    Store.emit('playhead', u);
  }

  function renderPlayhead() {
    const ph = $('#tl-playhead');
    const cv = canvasEl();
    if (Store.state.playhead == null) { ph.hidden = true; return; }
    ph.hidden = false;
    if (isV()) {
      ph.style.left = '';
      ph.style.right = '';
      ph.style.top = (HEADER_H + unitToPx(Store.state.playhead)) + 'px';
    } else {
      ph.style.top = '0';
      ph.style.left = (SIDEBAR_W + unitToPx(Store.state.playhead)) + 'px';
      ph.style.height = cv.style.height || '100%';
    }
  }

  /* ---------------- 标尺渲染 ---------------- */
  function renderRuler() {
    if (isV()) { renderVAxis(); return; }

    const p = Store.state.project;
    const sc = scrollEl();
    const cv = canvasEl();
    const cw = contentWidth();
    cv.style.width = Math.max(cw + SIDEBAR_W, sc.clientWidth) + 'px';
    cv.style.minWidth = '100%';

    const ri = rulerInner();
    ri.style.width = cw + 'px';
    ri.innerHTML = '';

    const ppu = pxPerUnit();
    const extent = Store.timelineExtent();
    const selBeat = Store.state.selection && Store.state.selection.type === 'beat' ? Store.state.selection.id : null;

    const minorStep = pickStep(ppu);
    for (let u = 0; u <= extent + 0.0001; u += minorStep) {
      const line = document.createElement('div');
      line.className = 'ruler-bg minor';
      line.style.left = (u * ppu) + 'px';
      line.style.width = '1px';
      line.style.height = Math.round(RULER_H * 0.42) + 'px';
      ri.appendChild(line);
    }

    const beats = p.timeline.beats.slice().sort((a, b) => a.pos - b.pos);
    beats.forEach(b => {
      const x = b.pos * ppu;
      const major = document.createElement('div');
      major.className = 'ruler-bg major';
      major.style.left = x + 'px';
      major.style.width = '2px';
      ri.appendChild(major);

      const m = document.createElement('div');
      m.className = 'beat-marker' + (selBeat === b.id ? ' selected' : '');
      m.style.left = x + 'px';
      m.dataset.id = b.id;
      m.innerHTML = '<div class="beat-grabber"></div><div class="beat-tick"></div>';

      const label = document.createElement('input');
      label.className = 'beat-label';
      label.value = b.label;
      label.title = '点击编辑时间标签';
      label.spellcheck = false;
      label.addEventListener('focus', e => e.target.select());
      label.addEventListener('change', () => {
        const v = label.value.trim();
        if (v && v !== b.label) Store.mutate('编辑时间节点', () => { b.label = v; });
        else label.value = b.label;
      });
      label.addEventListener('keydown', e => { if (e.key === 'Enter') label.blur(); });
      label.addEventListener('mousedown', e => e.stopPropagation());
      m.appendChild(label);

      bindBeat(m, b, false);
      ri.appendChild(m);
    });
  }

  /* 纵向：左侧竖向时间轴 */
  function renderVAxis() {
    const p = Store.state.project;
    const vAxis = $('#tl-vaxis');
    vAxis.style.height = contentWidth() + 'px';
    vAxis.innerHTML = '';

    const ppu = pxPerUnit();
    const extent = Store.timelineExtent();
    const selBeat = Store.state.selection && Store.state.selection.type === 'beat' ? Store.state.selection.id : null;

    const minorStep = pickStep(ppu);
    for (let u = 0; u <= extent + 0.0001; u += minorStep) {
      const line = document.createElement('div');
      line.className = 'vaxis-line';
      line.style.top = (u * ppu) + 'px';
      vAxis.appendChild(line);
    }

    const beats = p.timeline.beats.slice().sort((a, b) => a.pos - b.pos);
    beats.forEach(b => {
      const y = b.pos * ppu;
      const m = document.createElement('div');
      m.className = 'vbeat-marker' + (selBeat === b.id ? ' selected' : '');
      m.style.top = y + 'px';
      m.dataset.id = b.id;
      m.innerHTML = '<div class="vbeat-grabber"></div><div class="vbeat-tick"></div>';

      const label = document.createElement('input');
      label.className = 'vbeat-label';
      label.value = b.label;
      label.title = '点击编辑时间标签';
      label.spellcheck = false;
      label.addEventListener('focus', e => e.target.select());
      label.addEventListener('change', () => {
        const v = label.value.trim();
        if (v && v !== b.label) Store.mutate('编辑时间节点', () => { b.label = v; });
        else label.value = b.label;
      });
      label.addEventListener('keydown', e => { if (e.key === 'Enter') label.blur(); });
      label.addEventListener('mousedown', e => e.stopPropagation());
      m.appendChild(label);

      bindBeat(m, b, true);
      vAxis.appendChild(m);
    });
  }

  /* ---------------- 节点交互（横纵通用） ---------------- */
  function bindBeat(m, beat, vMode) {
    const grabSel = vMode ? '.vbeat-grabber' : '.beat-grabber';
    const grab = m.querySelector(grabSel);
    grab.addEventListener('mousedown', e => {
      e.preventDefault();
      e.stopPropagation();
      Store.select({ type: 'beat', id: beat.id });
      const beats = Store.beats().slice().sort((a, b) => a.pos - b.pos);
      const i = beats.indexOf(beat);
      const lo = i > 0 ? beats[i - 1].pos + 0.06 : -Infinity;
      const hi = i < beats.length - 1 ? beats[i + 1].pos - 0.06 : Infinity;
      const startPos = beat.pos;
      const ppu = pxPerUnit();
      // 拖时间点 = 整体移动：它「标注」的事件块一起走，节点永不跨越相邻节点
      let moved = false;
      const move = ev => {
        const du = geom.clientDelta(ev, geom.clientPos(e)) / ppu;
        const np = U.clamp(startPos + du, lo, hi);
        m.style[vMode ? 'top' : 'left'] = (np * ppu) + 'px';
        moved = true;
        ev.preventDefault();
      };
      const up = ev => {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        if (moved) {
          const target = startPos + geom.clientDelta(ev, geom.clientPos(e)) / ppu;
          Store.mutate('移动时间点', () => Store.moveBeat(beat.id, target));
        }
      };
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });

    m.addEventListener('click', e => {
      if (e.target.classList.contains('beat-label') || e.target.classList.contains('vbeat-label')) return;
      Store.select({ type: 'beat', id: beat.id });
      e.stopPropagation();
    });

    m.addEventListener('contextmenu', e => {
      e.preventDefault();
      e.stopPropagation();
      Store.select({ type: 'beat', id: beat.id });
      U.showMenu(e.clientX, e.clientY, [
        { label: '在此节点后插入时间节点（自动均分）', action: () => insertBeatAfter(beat.id) },
        { label: '播放头移动到这里', action: () => setPlayhead(beat.pos) },
        { label: '重命名', action: () => { const inp = m.querySelector(vMode ? '.vbeat-label' : '.beat-label'); inp.focus(); inp.select(); } },
        { sep: true },
        { label: '均分所有节点', action: evenBeats },
        { label: '删除此节点', danger: true, action: () => deleteBeat(beat.id) },
      ]);
    });
  }

  /* ---------------- 缩放 / 平移 ---------------- */
  function zoomAt(clientX, clientY, factor) {
    const sc = scrollEl();
    const rect = sc.getBoundingClientRect();
    let viewPos, scrollPos;
    if (isV()) { viewPos = clientY - rect.top; scrollPos = sc.scrollTop; }
    else { viewPos = clientX - rect.left; scrollPos = sc.scrollLeft; }
    const unit = pxToUnit(scrollPos + viewPos - geom.axisOffset());
    setZoom(zoom() * factor);
    Store.mutateSilent(() => {});
    const newP = geom.axisOffset() + unit * pxPerUnit();
    if (isV()) sc.scrollTop = newP - viewPos;
    else sc.scrollLeft = newP - viewPos;
    refresh();
  }

  function zoomIn() {
    const sc = scrollEl(), r = sc.getBoundingClientRect();
    zoomAt(r.left + sc.clientWidth / 2, r.top + sc.clientHeight / 2, 1.2);
  }
  function zoomOut() {
    const sc = scrollEl(), r = sc.getBoundingClientRect();
    zoomAt(r.left + sc.clientWidth / 2, r.top + sc.clientHeight / 2, 1 / 1.2);
  }

  function fit() {
    const sc = scrollEl();
    const ext = Store.timelineExtent() + 1.5;
    const avail = isV()
      ? Math.max(sc.clientHeight - HEADER_H - 24, 120)
      : Math.max(sc.clientWidth - SIDEBAR_W - 24, 120);
    setZoom(avail / (ext * BASE_PX));
    Store.mutateSilent(() => {});
    if (isV()) sc.scrollTop = 0;
    else sc.scrollLeft = 0;
    refresh();
  }

  function ensureVisible(unit, pad = 80) {
    const sc = scrollEl();
    const p = geom.axisOffset() + unit * pxPerUnit();
    if (isV()) {
      const d = p - sc.scrollTop;
      if (d < pad || d > sc.clientHeight - pad) sc.scrollTop = p - Math.max(pad, sc.clientHeight / 2);
    } else {
      const d = p - sc.scrollLeft;
      if (d < pad || d > sc.clientWidth - pad) sc.scrollLeft = p - Math.max(pad, sc.clientWidth / 2);
    }
  }

  function unitFromClient(clientX, clientY) {
    return geom.unitFromClient(clientX, clientY);
  }

  /* ---------------- 播放头拖拽（点击标尺） ---------------- */
  function bindRulerPlayhead(axisEl, markerSel) {
    axisEl.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      if (e.target.closest(markerSel)) return;
      const drag = ev => {
        setPlayhead(U.clamp(unitFromClient(ev.clientX, ev.clientY), 0, Store.timelineExtent()));
      };
      drag(e);
      const move = ev => { drag(ev); ev.preventDefault(); };
      const up = () => {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
      };
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });
  }

  /* ---------------- 平移 ---------------- */
  function bindPan() {
    const sc = scrollEl();
    sc.addEventListener('mousedown', e => {
      if (e.button !== 1) return;
      e.preventDefault();
      startPan(sc, e.clientX, e.clientY);
    });
    $('#tl-tracks').addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      if (e.target.closest('.block') || e.target.closest('.tl-add-track-area')) return;
      startPan(sc, e.clientX, e.clientY);
    });
    $('#tl-sidebar').addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      if (e.target.closest('input, button, .track-color')) return;
      startPan(sc, e.clientX, e.clientY);
    });
    $('#tl-vtracks').addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      if (e.target.closest('.block')) return;
      startPan(sc, e.clientX, e.clientY);
    });
  }

  function startPan(el, clientX, clientY) {
    const sx = el.scrollLeft, sy = el.scrollTop;
    const ox = clientX, oy = clientY;
    el.classList.add('panning');
    const move = ev => {
      el.scrollLeft = sx - (ev.clientX - ox);
      el.scrollTop = sy - (ev.clientY - oy);
    };
    const up = () => {
      el.classList.remove('panning');
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }

  /* ---------------- 滚轮缩放 ---------------- */
  function bindWheel() {
    const sc = scrollEl();
    sc.addEventListener('wheel', e => {
      if (e.altKey) return;
      if (e.shiftKey) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomAt(e.clientX, e.clientY, factor);
    }, { passive: false });
  }

  /* ---------------- 整体刷新 ---------------- */
  function refresh() {
    ensureLayoutDOM();
    renderRuler();
    Tracks.render();
    Flow.render();
    renderPlayhead();
    Store.emit('timeline-refreshed');
  }

  function init() {
    bindWheel();
    bindPan();
    bindRulerPlayhead(rulerInner(), '.beat-marker');
    bindRulerPlayhead($('#tl-vaxis'), '.vbeat-marker');
    $('#tl-zoom-in').addEventListener('click', zoomIn);
    $('#tl-zoom-out').addEventListener('click', zoomOut);
    $('#tl-fit').addEventListener('click', fit);
    $('#tl-add-beat').addEventListener('click', insertBeatSmart);
    $('#tl-even-beats').addEventListener('click', evenBeats);
    $('#tl-goto-playhead').addEventListener('click', () => {
      if (Store.state.playhead != null) {
        ensureVisible(Store.state.playhead, 60);
      } else {
        U.toast('还没有播放头：点击时间轴标尺放置播放头');
      }
    });
  }

  return {
    SIDEBAR_W, RULER_H, HEADER_H, LANE_H, LANE_W, BASE_PX,
    geom, isV, ensureLayoutDOM,
    init, refresh, renderRuler, renderPlayhead,
    zoom, pxPerUnit, unitToPx, pxToUnit,
    contentWidth, setPlayhead, ensureVisible, fit,
    zoomIn, zoomOut, unitFromClient, evenBeats,
    insertBeatAfter, insertBeatSmart, deleteBeat,
    startPan,
  };
})();
