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
  const Geometry = window.TimelineGeometry;
  if (!Geometry) throw new Error('TimelineGeometry must be loaded before Timeline');
  const { SIDEBAR_W, RULER_H, HEADER_H, LANE_H, LANE_W, BASE_PX } = Geometry.metrics;
  const MIN_ZOOM = 0.15;
  const MAX_ZOOM = 6;
  const MINOR_STEPS = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5];

  const $ = U.$;
  const geometry = () => Geometry.create({ layout: Store.state.layout, zoom: Store.state.project.timeline.zoom });
  const isV = () => geometry().isV();

  const zoom = () => Store.state.project.timeline.zoom || 1;
  const setZoom = z => { Store.state.project.timeline.zoom = U.clamp(z, MIN_ZOOM, MAX_ZOOM); };
  const pxPerUnit = () => geometry().pxPerUnit();
  const unitToPx = u => geometry().unitToPx(u);
  const pxToUnit = px => geometry().pxToUnit(px);
  // 时间方向的内容长度（单位→像素）
  const contentWidth = () => geometry().contentLength(Store.timelineExtent());
  const scrollEl = () => $('#tl-scroll');
  const canvasEl = () => $('#tl-canvas');
  const rulerInner = () => $('#tl-ruler-inner');

  // Compatibility entry reads the current UI state on every call.
  function viewportInput() {
    const sc = scrollEl(), rect = sc.getBoundingClientRect();
    return { left: rect.left, top: rect.top, scrollLeft: sc.scrollLeft, scrollTop: sc.scrollTop };
  }
  const geom = {
    isV, axisOffset: () => geometry().axisOffset(), crossOffset: () => geometry().crossOffset(),
    clientDelta: (event, start) => geometry().clientDelta(event, start),
    clientPos: event => geometry().clientPos(event), crossPos: event => geometry().crossPos(event),
    crossDelta: (event, start) => geometry().crossDelta(event, start),
    unitFromClient: (cx, cy) => geometry().unitFromClient(cx, cy, viewportInput()),
    axisPx: unit => geometry().axisPx(unit),
    centerScroll: (unit, viewportLength, scrollLength) => geometry().centerScroll(unit, viewportLength, scrollLength),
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
  function evenBeats() {
    Store.timelineEdits.evenAllBeats();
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
      const nb = { id: U.uid('b'), pos: newPos, label: '新节点' };
      const actual = bs.findIndex(b => b.id === beatId);
      bs.splice(actual + 1, 0, nb);
      Store.evenAllBeats();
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
      const nb = { id: U.uid('b'), pos: newPos, label: '新节点' };
      bs.splice(at, 0, nb);
      Store.evenAllBeats();
    });
  }

  function deleteBeat(beatId) {
    const bs = Store.beats();
    if (bs.length <= 2) { U.toast('至少要保留两个时间节点', 'err'); return; }
    Store.mutate('删除时间节点', () => {
      const i = bs.findIndex(b => b.id === beatId);
      if (i >= 0) bs.splice(i, 1);
      Store.evenAllBeats();
    });
    if (Store.state.selection && Store.state.selection.id === beatId) Store.select(null);
  }

  /* ---------------- 播放头 ---------------- */
  function setPlayhead(u) {
    Store.setPlayhead(u);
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
    const isCal = p.timeline.dateMode === 'calendar';
    const selBeat = Store.state.selection && Store.state.selection.type === 'beat' ? Store.state.selection.id : null;

    const minorStep = isCal ? 1 : pickStep(ppu);
    for (let u = 0; u <= extent + 0.0001; u += minorStep) {
      const line = document.createElement('div');
      const weekend = isCal && [5, 6].includes(Math.floor(u) % 7);
      line.className = 'ruler-bg minor' + (weekend ? ' ruler-weekend' : '');
      line.style.left = (u * ppu) + 'px';
      line.style.width = (weekend ? minorStep * ppu : 1) + 'px';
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
      m.className = 'beat-marker' + (Store.isBeatSelected(b.id) ? ' selected' : '');
      m.style.left = x + 'px';
      m.dataset.id = b.id;
      m.innerHTML = '<div class="beat-grabber"></div><div class="beat-tick"></div>';

      const label = document.createElement('input');
      label.className = 'beat-label';
      label.value = (isCal && b.date) ? b.date : b.label;
      label.title = isCal ? '日期（节点设置面板可改）' : '点击编辑时间标签';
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

    renderGroupBands(ri, false);
  }

  /* 纵向：左侧竖向时间轴 */
  function renderVAxis() {
    const p = Store.state.project;
    const vAxis = $('#tl-vaxis');
    vAxis.style.height = contentWidth() + 'px';
    vAxis.innerHTML = '';

    const ppu = pxPerUnit();
    const extent = Store.timelineExtent();
    const isCal = p.timeline.dateMode === 'calendar';
    const selBeat = Store.state.selection && Store.state.selection.type === 'beat' ? Store.state.selection.id : null;

    const minorStep = isCal ? 1 : pickStep(ppu);
    for (let u = 0; u <= extent + 0.0001; u += minorStep) {
      const line = document.createElement('div');
      const weekend = isCal && [5, 6].includes(Math.floor(u) % 7);
      line.className = 'vaxis-line' + (weekend ? ' vaxis-weekend' : '');
      line.style.top = (u * ppu) + 'px';
      line.style.height = (weekend ? minorStep * ppu : 1) + 'px';
      vAxis.appendChild(line);
    }

    const beats = p.timeline.beats.slice().sort((a, b) => a.pos - b.pos);
    beats.forEach(b => {
      const y = b.pos * ppu;
      const m = document.createElement('div');
      m.className = 'vbeat-marker' + (Store.isBeatSelected(b.id) ? ' selected' : '');
      m.style.top = y + 'px';
      m.dataset.id = b.id;
      m.innerHTML = '<div class="vbeat-grabber"></div><div class="vbeat-tick"></div>';

      const label = document.createElement('input');
      label.className = 'vbeat-label';
      label.value = (isCal && b.date) ? b.date : b.label;
      label.title = isCal ? '日期（节点设置面板可改）' : '点击编辑时间标签';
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

    renderGroupBands(vAxis, true);
  }

  /* ---------------- 时间点分组色带 ---------------- */
  function renderGroupBands(container, vMode) {
    const p = Store.state.project;
    const ppu = pxPerUnit();
    (p.timeline.beatGroups || []).forEach(g => {
      const members = p.timeline.beats.filter(b => b.groupId === g.id).sort((a, b) => a.pos - b.pos);
      if (members.length < 2) return;
      const first = members[0], last = members[members.length - 1];
      const band = document.createElement('div');
      band.className = 'beat-group-band' + (g.locked ? ' locked' : '') + (vMode ? ' vbeat-group-band' : '');
      if (vMode) {
        band.style.top = (first.pos * ppu) + 'px';
        band.style.height = ((last.pos - first.pos) * ppu) + 'px';
      } else {
        band.style.left = (first.pos * ppu) + 'px';
        band.style.width = ((last.pos - first.pos) * ppu) + 'px';
      }
      band.style.borderColor = g.color;
      band.innerHTML = '<span class="bgb-label">' + U.escapeHtml(g.name) + (g.locked ? ' 🔒' : '') + '</span>';
      band.addEventListener('dblclick', e => {
        e.stopPropagation();
        const v = prompt('组内拉伸比例（1 = 不变，1.5 = 放大 50%）：', '1');
        if (v == null) return;
        const f = parseFloat(v);
        if (U.isNum(f)) Store.timelineEdits.scaleBeatGroup(g.id, f);
      });
      band.addEventListener('mousedown', e => {
        if (e.button !== 0) return;
        if (g.locked) return;
        e.preventDefault();
        e.stopPropagation();
        const sx = vMode ? e.clientY : e.clientX;
        const start = first.pos;
        const axisProp = vMode ? 'top' : 'left';
        const originalAxis = band.style[axisProp];
        const originalOpacity = band.style.opacity;
        let finalDelta = 0;
        let finished = false;
        const move = ev => {
          const d = ((vMode ? ev.clientY : ev.clientX) - sx) / ppu;
          finalDelta = d;
          band.style.opacity = '.6';
          // 预览：组整体平移 = 修改组前 gap
          band.style[axisProp] = ((start + d) * ppu) + 'px';
        };
        const cleanup = restore => {
          if (finished) return false;
          finished = true;
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
          document.removeEventListener('keydown', keydown);
          if (restore) {
            band.style[axisProp] = originalAxis;
            band.style.opacity = originalOpacity;
          }
          return true;
        };
        const up = ev => {
          if (Math.abs(finalDelta) < 1e-9) { cleanup(true); return; }
          if (!cleanup(false)) return;
          if (!Store.timelineEdits.moveBeatGroup(g.id, finalDelta)) refresh();
        };
        const keydown = ev => {
          if (ev.key !== 'Escape') return;
          cleanup(true);
          ev.preventDefault();
        };
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
        document.addEventListener('keydown', keydown);
      });
      band.addEventListener('contextmenu', e => {
        e.preventDefault();
        e.stopPropagation();
        U.showMenu(e.clientX, e.clientY, [
          { label: g.locked ? '解锁分组' : '锁定分组', action: () => Store.mutate('设置分组锁定', () => Store.setBeatGroupLock(g.id, !g.locked)) },
          { label: '组内拉伸…', action: () => {
            const v = prompt('组内拉伸比例：', '1');
            if (v != null && U.isNum(parseFloat(v))) Store.timelineEdits.scaleBeatGroup(g.id, parseFloat(v));
          } },
          { sep: true },
          { label: '解散分组', danger: true, action: () => Store.mutate('解散节点分组', () => Store.removeBeatGroup(g.id)) },
        ]);
      });
      container.appendChild(band);
    });
  }

  /* ---------------- 拖动数值气泡 / 节点设置面板 ---------------- */
  function showDragBubble(ev, np, startPos, idx, mode) {
    const el = $('#tl-drag-bubble');
    if (!el) return;
    const modeName = mode === 'ripple' ? '波纹（后续跟随）' : mode === 'linked' ? '联动' : '独立';
    el.textContent = '位置 ' + np.toFixed(2) + ' · Δ' + (np - startPos >= 0 ? '+' : '') + (np - startPos).toFixed(2) + ' · ' + modeName;
    el.hidden = false;
    el.style.left = U.clamp(ev.clientX + 14, 4, window.innerWidth - 240) + 'px';
    el.style.top = U.clamp(ev.clientY - 34, 4, window.innerHeight - 40) + 'px';
  }
  function hideDragBubble() {
    const el = $('#tl-drag-bubble');
    if (el) el.hidden = true;
  }

  let inspectorBeatId = null;
  function openBeatInspector(beat, vMode, markerEl) {
    inspectorBeatId = beat.id;
    const panel = $('#beat-inspector');
    const sorted = Store.beats().slice().sort((a, b) => a.pos - b.pos);
    const i = sorted.findIndex(x => x.id === beat.id);
    const prev = i > 0 ? sorted[i - 1] : null;
    const next = i < sorted.length - 1 ? sorted[i + 1] : null;
    $('#bi-label').value = beat.label || '';
    $('#bi-date').value = beat.date || '';
    $('#bi-prev').value = prev ? (beat.pos - prev.pos).toFixed(2) : '';
    $('#bi-prev').disabled = !prev;
    $('#bi-next').value = next ? (next.pos - beat.pos).toFixed(2) : '';
    $('#bi-next').disabled = !next;
    const g = Store.beatGroupOf(beat);
    $('#bi-lock').checked = !!(g && g.locked);
    $('#bi-lock').disabled = !g;
    panel.hidden = false;
    const r = markerEl.getBoundingClientRect();
    panel.style.left = U.clamp(r.right + 12, 4, window.innerWidth - 280) + 'px';
    panel.style.top = U.clamp(r.top, 4, window.innerHeight - 300) + 'px';
  }
  function applyBeatInspector() {
    if (!inspectorBeatId) return;
    const beat = Store.beatById(inspectorBeatId);
    if (!beat) return;
    Store.mutate('节点设置', () => {
      const label = $('#bi-label').value.trim();
      if (label) beat.label = label;
      const date = $('#bi-date').value.trim();
      if (date !== beat.date) Store.setBeatDate(beat.id, date);
      const prevVal = parseFloat($('#bi-prev').value);
      if (U.isNum(prevVal)) {
        const sorted = Store.beats().slice().sort((a, b) => a.pos - b.pos);
        const i = sorted.findIndex(x => x.id === beat.id);
        if (i > 0) Store.setBeatGap(sorted[i - 1].id, prevVal);
      }
      const nextVal = parseFloat($('#bi-next').value);
      if (U.isNum(nextVal)) Store.setBeatGap(beat.id, nextVal);
      const g = Store.beatGroupOf(beat);
      if (g && $('#bi-lock').checked !== g.locked) Store.setBeatGroupLock(g.id, $('#bi-lock').checked);
    });
    $('#beat-inspector').hidden = true;
    inspectorBeatId = null;
  }
  function closeBeatInspector() {
    $('#beat-inspector').hidden = true;
    inspectorBeatId = null;
  }

  /* ---------------- 节点交互（横纵通用） ---------------- */
  function bindBeat(m, beat, vMode) {
    const grabSel = vMode ? '.vbeat-grabber' : '.beat-grabber';
    const grab = m.querySelector(grabSel);
    grab.addEventListener('mousedown', e => {
      e.preventDefault();
      e.stopPropagation();
      const g = Store.beatGroupOf(beat);
      if (g && g.locked) { U.toast('分组「' + g.name + '」已锁定', 'err'); return; }
      const additiveDown = e.ctrlKey || e.metaKey || e.shiftKey;
      if (!additiveDown) Store.select({ type: 'beat', id: beat.id }, Store.isBeatSelected(beat.id) ? { keepSet: true } : null);
      const sorted = Store.beats().slice().sort((a, b) => a.pos - b.pos);
      const i = sorted.findIndex(x => x.id === beat.id);
      const mode = Store.state.beatMode;
      // 原点与 independent 模式没有可提交的时间移动；仍保留选择行为，但不启动拖动会话。
      if (i === 0 || mode === 'independent') return;
      const minGap = Store.MIN_GAP || 0.06;
      const lo = i > 0 ? sorted[i - 1].pos + minGap : (mode === 'ripple' ? beat.pos : -Infinity);
      const hi = (mode === 'linked' && i < sorted.length - 1) ? sorted[i + 1].pos - minGap : Infinity;
      const startPos = beat.pos;
      const origPos = sorted.map(x => x.pos);
      const ppu = pxPerUnit();
      let moved = false;
      let finalPos = startPos;
      let canceled = false;
      let finished = false;
      const axisProp = vMode ? 'top' : 'left';
      const previewMarkers = new Map();
      const rememberMarker = marker => {
        if (marker && !previewMarkers.has(marker)) previewMarkers.set(marker, marker.style[axisProp]);
        return marker;
      };
      rememberMarker(m);
      if (mode === 'ripple') {
        for (let k = i; k < sorted.length; k++) {
          rememberMarker(U.$(vMode ? '.vbeat-marker[data-id="' + sorted[k].id + '"]' : '.beat-marker[data-id="' + sorted[k].id + '"]'));
        }
      }
      const restorePreview = () => {
        previewMarkers.forEach((value, marker) => { marker.style[axisProp] = value; });
      };
      const cleanup = restore => {
        if (finished) return false;
        finished = true;
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        document.removeEventListener('keydown', keydown);
        if (restore) restorePreview();
        hideDragBubble();
        return true;
      };
      const move = ev => {
        const du = geom.clientDelta(ev, geom.clientPos(e)) / ppu;
        const np = U.clamp(startPos + du, lo, hi);
        finalPos = np;
        m.style[vMode ? 'top' : 'left'] = (np * ppu) + 'px';
        // ripple：被拖点及之后所有点整体平移（预览）
        if (mode === 'ripple') {
          for (let k = i; k < sorted.length; k++) {
            const mk = U.$(vMode ? '.vbeat-marker[data-id="' + sorted[k].id + '"]' : '.beat-marker[data-id="' + sorted[k].id + '"]');
            if (mk) { rememberMarker(mk); mk.style[axisProp] = ((origPos[k] + (np - startPos)) * ppu) + 'px'; }
          }
        }
        showDragBubble(ev, np, startPos, i, mode);
        moved = true;
        ev.preventDefault();
      };
      const up = ev => {
        if (!cleanup(false) || canceled) return;
        if (moved && Math.abs(finalPos - startPos) >= 1e-9) {
          if (!Store.timelineEdits.moveBeat(beat.id, finalPos, mode)) refresh();
        }
      };
      const keydown = ev => {
        if (ev.key !== 'Escape') return;
        canceled = true;
        cleanup(true);
        ev.preventDefault();
      };
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
      document.addEventListener('keydown', keydown);
    });

    grab.addEventListener('dblclick', e => {
      e.preventDefault();
      e.stopPropagation();
      openBeatInspector(beat, vMode, m);
    });

    m.addEventListener('click', e => {
      if (e.target.classList.contains('beat-label') || e.target.classList.contains('vbeat-label')) return;
      const additive = e.ctrlKey || e.metaKey || e.shiftKey;
      Store.select({ type: 'beat', id: beat.id }, additive ? { additive: true } : null);
      e.stopPropagation();
    });

    m.addEventListener('contextmenu', e => {
      e.preventDefault();
      e.stopPropagation();
      if (!Store.isBeatSelected(beat.id)) Store.select({ type: 'beat', id: beat.id });
      const selBeats = Store.selectedBeats().sort((a, b) => a.pos - b.pos);
      U.showMenu(e.clientX, e.clientY, [
        { label: '在此节点后插入时间节点（自动均分）', action: () => insertBeatAfter(beat.id) },
        { label: '播放头移动到这里', action: () => setPlayhead(beat.pos) },
        { label: '重命名', action: () => { const inp = m.querySelector(vMode ? '.vbeat-label' : '.beat-label'); inp.focus(); inp.select(); } },
        { label: '设置日期…', action: () => {
          const v = prompt('日期（YYYY-MM-DD，留空清除）：', beat.date || '');
          if (v == null) return;
          Store.mutate('设置节点日期', () => Store.setBeatDate(beat.id, v.trim()));
        } },
        ...(selBeats.length >= 2 ? [
          { label: '把所选节点建为分组…', action: () => {
            const name = prompt('分组名称：', '新分组');
            if (!name || !name.trim()) return;
            Store.mutate('新建节点分组', () => Store.createBeatGroup(name.trim(), '#8fc4ff', selBeats.map(b => b.id)));
          } },
        ] : []),
        ...(beat.groupId ? [
          { label: (Store.beatGroupOf(beat) || {}).locked ? '解锁所在分组' : '锁定所在分组', action: () => {
            const g = Store.beatGroupOf(beat);
            if (g) Store.mutate('设置分组锁定', () => Store.setBeatGroupLock(g.id, !g.locked));
          } },
          { label: '解散所在分组', danger: true, action: () => {
            const g = Store.beatGroupOf(beat);
            if (g) Store.mutate('解散节点分组', () => Store.removeBeatGroup(g.id));
          } },
        ] : []),
        { sep: true },
        ...(selBeats.length >= 2 ? [
          { label: '均分所选节点区间', action: () => Store.timelineEdits.evenBeatRange(selBeats[0].id, selBeats[selBeats.length - 1].id) },
          { label: '设置所选区间间距…', action: setSelectedRangeSpacing },
          { label: '按比例均分所选区间…', action: () => {
            const v = prompt('输入权重（如 1:2:3，与所选区间内段数对应）：', '1:1');
            if (v == null) return;
            const ws = v.split(/[:：,，]/).map(s => parseFloat(s.trim())).filter(U.isNum);
            if (!ws.length) { U.toast('权重无效', 'err'); return; }
            Store.timelineEdits.scaleBeatRange(selBeats[0].id, selBeats[selBeats.length - 1].id, ws);
          } },
        ] : []),
        { label: '设置与下一节点间距…', action: () => {
          const cur = Store.selectedBeats().sort((a, b) => a.pos - b.pos)[0];
          const next = Store.beats().filter(x => x.pos > cur.pos).sort((a, b) => a.pos - b.pos)[0];
          if (!next) { U.toast('这是最后一个节点', 'err'); return; }
          const v = prompt('与「' + next.label + '」的间距（当前 ' + (next.pos - cur.pos).toFixed(2) + '）：', (next.pos - cur.pos).toFixed(2));
          if (v == null) return;
          const g = parseFloat(v);
          if (U.isNum(g)) Store.timelineEdits.setBeatGap(cur.id, g);
        } },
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
    const viewPos = isV() ? clientY - rect.top : clientX - rect.left;
    const unit = geometry().unitFromClient(clientX, clientY, { left: rect.left, top: rect.top, scrollLeft: sc.scrollLeft, scrollTop: sc.scrollTop });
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

  function centerOn(unit) {
    const sc = scrollEl();
    if (isV()) sc.scrollTop = geom.centerScroll(unit, sc.clientHeight, sc.scrollHeight);
    else sc.scrollLeft = geom.centerScroll(unit, sc.clientWidth, sc.scrollWidth);
  }

  function movePlayheadToSelectedBlock() {
    const selection = Store.state.selection;
    const block = selection && selection.type === 'block' ? Store.blockById(selection.id) : null;
    if (!block) { U.toast('请先选中一个事件块', 'err'); return false; }
    setPlayhead(block.start);
    centerOn(block.start);
    U.toast('播放头已对齐所选事件块开头', 'ok');
    return true;
  }

  function setSelectedRangeSpacing() {
    const bs = Store.selectedBeats().sort((a, b) => a.pos - b.pos);
    if (bs.length < 2) { U.toast('请先 Ctrl/Shift 多选至少两个时间节点', 'err'); return false; }
    const current = (bs[bs.length - 1].pos - bs[0].pos) / (bs.length - 1);
    const value = prompt('所选区间每一段的目标间距（首点固定，后续节点顺延）：', current.toFixed(2));
    if (value == null) return false;
    const gap = parseFloat(value);
    if (!U.isNum(gap)) { U.toast('间距无效', 'err'); return false; }
    const changed = Store.timelineEdits.setBeatRangeGap(bs[0].id, bs[bs.length - 1].id, gap);
    U.toast(changed ? '已设置所选区间间距' : '所选区间间距没有变化', changed ? 'ok' : undefined);
    return changed;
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

  /* ---------------- 整体刷新（由 shell 注入编排） ---------------- */
  let renderCoordinator;
  function setRenderCoordinator(value) { renderCoordinator = value; }
  function refresh() { return renderCoordinator.full(); }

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
    const evenSel = $('#tl-even-selected');
    if (evenSel) evenSel.addEventListener('click', () => {
      const bs = Store.selectedBeats().sort((a, b) => a.pos - b.pos);
      if (bs.length < 2) { U.toast('请先 Ctrl/Shift 多选至少两个时间节点', 'err'); return; }
      Store.timelineEdits.evenBeatRange(bs[0].id, bs[bs.length - 1].id);
      U.toast('已均分所选节点区间', 'ok');
    });
    const spaceSel = $('#tl-space-selected');
    if (spaceSel) spaceSel.addEventListener('click', setSelectedRangeSpacing);
    $('#tl-goto-playhead').addEventListener('click', () => {
      if (Store.state.playhead != null) {
        centerOn(Store.state.playhead);
      } else {
        U.toast('还没有播放头：点击时间轴标尺放置播放头');
      }
    });
    const selectedPlayhead = $('#tl-playhead-selected');
    if (selectedPlayhead) selectedPlayhead.addEventListener('click', movePlayheadToSelectedBlock);
    const biApply = $('#bi-apply'), biCancel = $('#bi-cancel'), biClose = $('#beat-inspector-close');
    if (biApply) biApply.addEventListener('click', applyBeatInspector);
    if (biCancel) biCancel.addEventListener('click', closeBeatInspector);
    if (biClose) biClose.addEventListener('click', closeBeatInspector);
    const calBtn = $('#tl-calendar');
    if (calBtn) calBtn.addEventListener('click', () => {
      const f = Store.activeFile();
      const next = f.timeline.dateMode === 'calendar' ? 'abstract' : 'calendar';
      Store.mutate('切换时间模式', () => Store.setTimelineDateMode(next));
      U.toast(next === 'calendar' ? '日历日期模式：双击节点手柄设置日期' : '抽象节拍模式', 'ok');
    });
  }

  return {
    SIDEBAR_W, RULER_H, HEADER_H, LANE_H, LANE_W, BASE_PX,
    geom, isV, ensureLayoutDOM,
    init, refresh, setRenderCoordinator, renderRuler, renderPlayhead,
    zoom, pxPerUnit, unitToPx, pxToUnit,
    contentWidth, setPlayhead, ensureVisible, centerOn, movePlayheadToSelectedBlock, fit,
    zoomIn, zoomOut, unitFromClient, evenBeats,
    insertBeatAfter, insertBeatSmart, deleteBeat, setSelectedRangeSpacing,
    startPan,
  };
})();
