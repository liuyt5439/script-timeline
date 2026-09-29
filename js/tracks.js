/* ============================================================
   轨道与事件块 tracks.js
   - 支持横向 / 纵向两种布局
   - 剧情线（轨道）管理：增删、改名、换色、排序
   - 事件块：自动堆叠分道、拖动移动、边缘缩放、点击/双击/右键
   - 标签：块上显示标签胶囊、标签追踪模式下过滤显示
   ============================================================ */
'use strict';

window.Tracks = (function () {
  const Geometry = window.TimelineGeometry;
  if (!Geometry) throw new Error('TimelineGeometry must be loaded before Tracks');
  const { BLOCK_H, BLOCK_W } = Geometry.metrics;
  const LANE_H = () => Geometry.metrics.LANE_H, LANE_W = () => Geometry.metrics.LANE_W;
  const SIDEBAR_W = () => Geometry.metrics.SIDEBAR_W, RULER_H = () => Geometry.metrics.RULER_H, HEADER_H = () => Geometry.metrics.HEADER_H;
  const geometry = () => Geometry.create({ layout: Store.state.layout, zoom: Store.state.project && Store.state.project.timeline && Store.state.project.timeline.zoom });
  const isV = () => geometry().isV();
  const geom = geometry;
  function unitFromClient(cx, cy) {
    const sc = U.$('#tl-scroll'), rect = sc.getBoundingClientRect();
    return geometry().unitFromClient(cx, cy, { left: rect.left, top: rect.top, scrollLeft: sc.scrollLeft, scrollTop: sc.scrollTop });
  }
  const $ = U.$;

  let renderCoordinator;
  function setRenderCoordinator(value) { renderCoordinator = value; }

  let posMap = {};   // blockId -> {x,y,w,h} 画布坐标（供连线使用）
  let trackSizePreview = null;
  let cancelTrackResize = null;

  function trackLaneSize(track, key, fallback) {
    return trackSizePreview && trackSizePreview.trackId === track.id && trackSizePreview.key === key
      ? trackSizePreview.value : (track[key] || fallback);
  }

  function createTrackResizeSession(options) {
    let value = options.original;
    let active = true;
    function preview(delta) {
      if (!active) return;
      value = delta === 0 ? options.original : U.clamp(options.original + delta, options.min, options.max);
      options.preview(value);
    }
    function finish(cancelled) {
      if (!active) return false;
      active = false;
      options.clearPreview();
      if (cancelled || value === options.original) return false;
      options.commit(value);
      return true;
    }
    return { preview, finish };
  }

  // 多选等距拉开：从被拖块开始，第 j 块偏移 = d * (j - i + 1)
  // 例：拖 B（i=1）向下 d，则 B/C/D 分别移 d/2d/3d，AB/BC/CD 间距一起变大 d。
  function distributeYOff(orig, index, d) {
    return orig.map((v, j) => j < index ? v : v + d * (j - index + 1));
  }

  /* ---------------- 分道计算 ---------------- */
  function computeLanes(pred) {
    const p = Store.state.project;
    const byTrack = {};
    p.tracks.forEach(t => { byTrack[t.id] = []; });
    p.blocks.forEach(b => {
      if (byTrack[b.trackId] && (!pred || pred(b))) byTrack[b.trackId].push(b);
    });
    const res = {};
    p.tracks.forEach(t => {
      const scale = U.isNum(t.timeScale) ? t.timeScale : 1;
      const bs = byTrack[t.id].slice().sort((a, b) => a.start * scale - b.start * scale || a.id.localeCompare(b.id));
      const ends = new Map();   // lane -> 该道当前最晚结束时间（已乘轨道比例）
      const assign = {};
      // 先放置手动排道的块（用户上下拖动指定）
      bs.forEach(b => {
        if (U.isNum(b.lane) && b.lane >= 0) {
          assign[b.id] = b.lane;
          ends.set(b.lane, Math.max(ends.has(b.lane) ? ends.get(b.lane) : -Infinity, b.end * scale));
        }
      });
      // 其余自动分道：放进没有时间冲突的最靠前的道
      bs.forEach(b => {
        if (assign[b.id] != null) return;
        let lane = 0;
        while (ends.has(lane) && ends.get(lane) > b.start * scale) lane++;
        assign[b.id] = lane;
        ends.set(lane, Math.max(ends.has(lane) ? ends.get(lane) : -Infinity, b.end * scale));
      });
      const maxLane = Object.keys(assign).reduce((m, id) => Math.max(m, assign[id]), -1);
      res[t.id] = { count: Math.max(1, maxLane + 1), assign };
    });
    return res;
  }

  /* ---------------- 纵向碰撞避让 ----------------
     时间上重叠的块必须错开：先按 lane（自动分道）给基础位置，
     再叠加用户手动 yOff；如果手动偏移让两个“时间重叠”的块撞上，
     就把下面的块继续往下推，直到互不重叠。时间不重叠的块不受影响。 */
  function resolveYOffsets(blocks, lanes, laneH) {
    const eff = {};
    const laneOf = b => {
      const info = lanes[b.trackId];
      return info && info.assign[b.id] != null ? info.assign[b.id] : 0;
    };
    const sizeOf = b => blockSize(b, false, laneH).h;
    // 先把每个块的上边界夹进轨道顶部，再开始避让，避免“夹顶”后又产生重叠
    blocks.forEach(b => {
      const baseTop = laneOf(b) * laneH + (laneH - sizeOf(b)) / 2;
      eff[b.id] = Math.max(b.yOff || 0, -baseTop + 6);
    });
    const centerOf = b => laneOf(b) * laneH + laneH / 2 + eff[b.id];
    const overlaps = (a, b) => a.end > b.start && b.end > a.start;
    let changed = true, guard = 0;
    while (changed && guard++ < 60) {
      changed = false;
      const sorted = blocks.slice().sort((a, b) => centerOf(a) - centerOf(b));
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          const a = sorted[i], b = sorted[j];
          if (!overlaps(a, b)) continue;
          const need = (sizeOf(a) + sizeOf(b)) / 2 + 8;
          const diff = centerOf(b) - centerOf(a);
          if (diff < need) {
            eff[b.id] += need - diff;
            changed = true;
          }
        }
      }
    }
    return eff;
  }
  function snapUnit(u) {
    let s = Math.round(u * 20) / 20;
    for (const beat of Store.beats()) {
      if (Math.abs(beat.pos - u) < 0.08) return beat.pos;
    }
    return s;
  }

  /* ---------------- 事件块元素（横纵通用） ---------------- */
  function blockSize(b, vMode, laneSize) { return geometry().blockSize(b, vMode, laneSize); }

  function blockEl(b, lane, vMode, laneSize, yOffOverride) {
    const ls = laneSize || (vMode ? LANE_W() : LANE_H());
    const el = document.createElement('div');
    el.className = 'block';
    el.dataset.id = b.id;
    el.dataset.lane = lane;
    const tr2 = Store.trackOf(b.trackId);
    const ts = tr2 && U.isNum(tr2.timeScale) ? tr2.timeScale : 1;
    const placement = geometry().blockPlacement(b, { vertical: vMode, lane, laneSize: ls, timeScale: ts, yOffOverride });
    const durPx = vMode ? placement.h : placement.w;
    el.style.left = placement.x + 'px'; el.style.top = placement.y + 'px';
    el.style.width = placement.w + 'px'; el.style.height = placement.h + 'px';
    el.style.background = Store.blockColor(b);

    const type = Store.typeById(b.type);
    const title = b.title || U.stripHtml(b.html).slice(0, 26) || type.name;
    const inner = document.createElement('div');
    inner.className = 'b-inner';
    inner.innerHTML =
      '<div class="b-title">' + U.escapeHtml(title) + '</div>' +
      '<div class="b-type">' + U.escapeHtml(type.name) + '</div>';

    // 标签胶囊
    if (b.tags && b.tags.length) {
      const tagsEl = document.createElement('div');
      tagsEl.className = 'b-tags';
      const wideEnough = vMode ? BLOCK_W >= 150 : durPx > 64;
      if (wideEnough) {
        b.tags.slice(0, 2).forEach(t => {
          const s = document.createElement('span');
          s.className = 'b-tag';
          s.textContent = t;
          tagsEl.appendChild(s);
        });
        if (b.tags.length > 2) {
          const s = document.createElement('span');
          s.className = 'b-tag';
          s.textContent = '+' + (b.tags.length - 2);
          tagsEl.appendChild(s);
        }
      } else {
        const s = document.createElement('span');
        s.className = 'b-tag-count';
        s.textContent = '🏷' + b.tags.length;
        tagsEl.appendChild(s);
      }
      inner.appendChild(tagsEl);
    }
    el.appendChild(inner);
    if (b.note) el.classList.add('has-note');
    if (b.refs && b.refs.length) {
      const refEl = document.createElement('span');
      refEl.className = 'b-refs';
      refEl.textContent = '📚';
      refEl.title = b.refs.length + ' 条关联资料（点击在时间轴内打开小窗）';
      refEl.addEventListener('mousedown', e => e.stopPropagation());
      refEl.addEventListener('click', e => {
        e.stopPropagation();
        e.preventDefault();
        if (window.Library) Library.openRefPanel(b.refs || [], (b.refs || [])[0]);
      });
      el.appendChild(refEl);
    }

    const wide = vMode ? ls - 8 >= 92 : durPx > 92;
    if (wide) {
      const l = document.createElement('div'); l.className = 'b-resize l'; el.appendChild(l);
      const r = document.createElement('div'); r.className = 'b-resize r'; el.appendChild(r);
    } else {
      el.classList.add('mini');
    }
    if (durPx < 42) el.classList.add('ultra-mini');

    if (Store.state.selection && Store.state.selection.type === 'block' && Store.state.selection.id === b.id) {
      el.classList.add('selected');
    }

    bindBlock(el, b, vMode);
    return el;
  }

  function bindBlock(el, b, vMode) {
    el.addEventListener('mouseenter', e => {
      if (window.Library) Library.showBlockRefs(e, b);
    });
    el.addEventListener('mouseleave', () => {
      if (window.Library) Library.hideTooltipSoon();
    });

    el.addEventListener('click', e => {
      e.stopPropagation();
      const additive = e.ctrlKey || e.metaKey || e.shiftKey || Store.state.multiSelectMode;
      Store.select({ type: 'block', id: b.id }, additive ? { additive: true } : null);
    });

    el.addEventListener('dblclick', e => {
      e.stopPropagation();
      Store.select({ type: 'block', id: b.id });
      Store.emit('edit-block', b.id);
    });

    el.addEventListener('contextmenu', e => {
      e.preventDefault();
      e.stopPropagation();
      Store.select({ type: 'block', id: b.id });
      U.showMenu(e.clientX, e.clientY, [
        { label: '✏️ 编辑内容', action: () => Store.emit('edit-block', b.id) },
        { label: '🏷️ 编辑标签', action: () => Store.emit('edit-block', b.id, { focusTag: true }) },
        { label: '📋 复制事件块', action: () => duplicateBlock(b.id) },
        { label: '🔗 从此块连线', action: () => Flow.beginLink(b.id) },
        { label: '🖊 从此块自由连线', action: () => Flow.beginFreeLink(b.id) },
        { label: '▶ 事件块头对齐播放头', action: () => {
          if (Store.state.playhead == null) { U.toast('请先在标尺上点击放置播放头', 'err'); return; }
          Store.blockEdits.alignToPlayhead(b.id);
          U.toast('已把事件块头对齐播放头', 'ok');
        } },
        { label: '播放头移到这里', action: () => Timeline.setPlayhead(b.start) },
        ...(U.isNum(b.lane) || U.isNum(b.yOff) ? [{ label: '↕ 恢复自动排道 / 归位', action: () => {
          Store.mutate('恢复自动排道', () => { b.lane = null; if (U.isNum(b.yOff)) delete b.yOff; });
        } }] : []),
        { sep: true },
        { label: '删除此块', danger: true, action: () => deleteBlock(b.id) },
      ]);
    });

    // 拖动移动
    el.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      if (e.target.closest('.b-resize')) return;
      if (Store.state.linkFrom) return;
      e.preventDefault();
      const additiveDown = e.ctrlKey || e.metaKey || e.shiftKey || Store.state.multiSelectMode;
      const multiPick = !vMode && Store.isBlockSelected(b.id) && Store.selectedBlockIds().length > 1;
      // 多选（Ctrl/Shift 或开关开启）时，mousedown 不清空已有选择，交给 click 切换
      if (!additiveDown) Store.select({ type: 'block', id: b.id }, multiPick ? { keepSet: true } : null);
      const startClient = geom().clientPos(e);
      const origStart = b.start;
      const dur = b.end - b.start;
      const ppu = geometry().pxPerUnit();
      const maxU = Store.timelineExtent() + 2;
      el.classList.add('dragging');
      let finished = false, canceled = false;
      let lastShifted = null;
      const origElStyle = {
        left: el.style.left,
        top: el.style.top,
        width: el.style.width,
        height: el.style.height
      };

      // 上下拖动 = 调整所在道（手动排道，方便把排太紧的事件分开、看清连线）
      const tr = Store.trackOf(b.trackId);
      const laneSize = vMode
        ? (tr && tr.laneW) || LANE_W()
        : (tr && tr.laneH) || LANE_H();
      const curLane = parseInt(el.dataset.lane, 10) || 0;
      const startCross = geom().crossPos(e);
      const laneOf = ev => Math.max(0, curLane + Math.round(geom().crossDelta(ev, startCross) / laneSize));

      // 横向布局下：上下拖动改为调整块的 yOff（像素偏移）。
      // 多选拖动时按“从被拖块开始、依次放大”的规则拉开等距：
      // 拖 B 向下 d，则 B 移 d、C 移 2d、D 移 3d——AB/BC/CD 的间距一起变大 d。
      let vGroup = [], vIndex = 0, vOrig = [], vStartCross = startCross, vLaneMap = null;
      if (!vMode) {
        vLaneMap = computeLanes();
        const sameTrack = Store.selectedBlockIds()
          .map(id => Store.blockById(id))
          .filter(x => x && x.trackId === b.trackId);
        if (multiPick && sameTrack.length > 1) vGroup = sameTrack;
        else vGroup = [b];
        const laneOfB = gb => {
          const info = vLaneMap[gb.trackId];
          return info && info.assign[gb.id] != null ? info.assign[gb.id] : 0;
        };
        vGroup.sort((x, y) => (laneOfB(x) * laneSize + (x.yOff || 0)) - (laneOfB(y) * laneSize + (y.yOff || 0)));
        vIndex = vGroup.indexOf(b);
        vOrig = vGroup.map(gb => gb.yOff || 0);
      }
      const origVGroupStyles = !vMode ? vGroup.map(gb => {
        const gel = U.$('.block[data-id="' + gb.id + '"]');
        return { gel, top: gel ? gel.style.top : '' };
      }) : [];

      // 拖动模式：ripple（默认，动点并带动后点整体平移）| linked（旧联动 roll）| independent（只动块）
      // 按住 Shift 临时切换到另一种模式
      const dragMode = Store.state.beatMode || 'ripple';
      const stretchMode = dragMode === 'independent' ? e.shiftKey : !e.shiftKey;
      let anchor = null, anchorLo = -Infinity, anchorHi = Infinity, anchorOffset = 0, anchorEl = null;
      if (stretchMode) {
        anchor = Store.blockAnchor(b);
        if (anchor) {
          const bs = Store.beats().slice().sort((a, c) => a.pos - c.pos);
          const i = bs.findIndex(x => x.id === anchor.id);
          const minGap = Store.MIN_GAP || 0.06;
          anchorLo = i > 0 ? bs[i - 1].pos + minGap : -Infinity;
          anchorHi = (dragMode === 'linked' && i < bs.length - 1) ? bs[i + 1].pos - minGap : Infinity;
          anchorOffset = (b.start + b.end) / 2 - anchor.pos;   // 居中：时间点对齐块中点
          anchorEl = U.$(vMode ? '.vbeat-marker[data-id="' + anchor.id + '"]' : '.beat-marker[data-id="' + anchor.id + '"]');
          // 原点固定：锚定在第一个时间点时，波纹/联动都不动点，改为独立移动块
          if (i === 0) { anchor = null; anchorEl = null; }
        }
      }
      const origAnchorStyle = (stretchMode && anchor && anchorEl)
        ? anchorEl.style[vMode ? 'top' : 'left']
        : null;

      const restoreDOM = () => {
        el.style.left = origElStyle.left;
        el.style.top = origElStyle.top;
        el.style.width = origElStyle.width;
        el.style.height = origElStyle.height;
        if (anchorEl && origAnchorStyle != null) {
          anchorEl.style[vMode ? 'top' : 'left'] = origAnchorStyle;
        }
        origVGroupStyles.forEach(({ gel, top }) => {
          if (gel) gel.style.top = top;
        });
        renderCoordinator.linksPreview();
      };

      const cleanup = restore => {
        if (finished) return false;
        finished = true;
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        document.removeEventListener('keydown', keydown);
        el.classList.remove('dragging');
        if (restore) restoreDOM();
        return true;
      };

      const move = ev => {
        let s = origStart + geom().clientDelta(ev, startClient) / ppu;
        if (!ev.altKey) s = Math.round(s * 20) / 20;
        s = U.clamp(s, 0, maxU - dur);
        let ps = s, pe = s + dur;
        if (stretchMode && anchor) {
          const np = U.clamp(anchor.pos + (s - origStart), anchorLo, anchorHi);
          ps = np + anchorOffset - dur / 2;
          pe = ps + dur;
          if (anchorEl) anchorEl.style[vMode ? 'top' : 'left'] = (np * ppu) + 'px';
        }
        const durPx = Math.max((pe - ps) * ppu, 16);
        if (vMode) { el.style.top = (ps * ppu) + 'px'; el.style.height = durPx + 'px'; }
        else { el.style.left = (ps * ppu) + 'px'; el.style.width = durPx + 'px'; }

        if (vMode) {
          const tl = laneOf(ev);
          el.style.left = (tl * laneSize + (laneSize - BLOCK_W) / 2) + 'px';
        } else {
          const dPx = geom().crossDelta(ev, vStartCross);
          const shifted = distributeYOff(vOrig, vIndex, dPx);
          lastShifted = shifted;
          vGroup.forEach((gb, j) => {
            if (j < vIndex) return;
            const no = shifted[j];
            const info = vLaneMap[gb.trackId];
            const ln = (info && info.assign[gb.id] != null) ? info.assign[gb.id] : 0;
            const gel = U.$('.block[data-id="' + gb.id + '"]');
            if (gel) {
              const base = ln * laneSize + (laneSize - blockSize(gb, false, laneSize).h) / 2;
              gel.style.top = (base + no) + 'px';
            }
          });
        }
        renderCoordinator.linksPreview();
      };
      const up = ev => {
        let s = origStart + geom().clientDelta(ev, startClient) / ppu;
        if (!ev.altKey) s = Math.round(s * 20) / 20;
        s = U.clamp(s, 0, maxU - dur);
        const tl = laneOf(ev);
        const laneChanged = vMode && tl !== curLane;
        const dPx = vMode ? 0 : geom().crossDelta(ev, vStartCross);
        const yChanged = !vMode && Math.abs(dPx) > 1;

        if (!cleanup(false) || canceled) return;

        const label = yChanged
          ? (vGroup.length > 1 ? '等距拉开选中事件块' : '调整事件块上下位置')
          : (laneChanged ? '移动事件块 / 调整排道' : (stretchMode && anchor ? '联动移动时间点' : '移动事件块'));
        const np = stretchMode && anchor ? U.clamp(anchor.pos + (s - origStart), anchorLo, anchorHi) : null;
        const timeChanged = Math.abs(np == null ? s - origStart : np - anchor.pos) > 0.001;
        if (timeChanged || laneChanged || yChanged) {
          const shifted = yChanged ? (lastShifted || distributeYOff(vOrig, vIndex, dPx)) : [];
          Store.blockEdits.move(b.id, {
            label,
            time: !timeChanged ? null : (stretchMode && anchor
              ? { beatId: anchor.id, pos: anchor.pos + (s - origStart), mode: dragMode }
              : { start: s, end: s + dur }),
            lane: laneChanged ? tl : undefined,
            offsets: yChanged ? vGroup.slice(vIndex).map((gb, j) => ({ id: gb.id, yOff: Math.round(shifted[j + vIndex]) })) : [],
          });
        } else {
          restoreDOM();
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

    // 边缘缩放（横向=左右，纵向=上下）
    const bindResize = (handle, side) => {
      handle.addEventListener('mousedown', e => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.preventDefault();
        Store.select({ type: 'block', id: b.id });
        const startClient = geom().clientPos(e);
        const origStart = b.start;
        const origEnd = b.end;
        const ppu = geometry().pxPerUnit();
        const minDur = 0.15;
        const maxU = Store.timelineExtent() + 2;
        el.classList.add('resizing');
        let finished = false, canceled = false;
        const origElStyle = {
          left: el.style.left,
          top: el.style.top,
          width: el.style.width,
          height: el.style.height
        };
        const restoreDOM = () => {
          el.style.left = origElStyle.left;
          el.style.top = origElStyle.top;
          el.style.width = origElStyle.width;
          el.style.height = origElStyle.height;
          renderCoordinator.linksPreview();
        };
        const cleanup = restore => {
          if (finished) return false;
          finished = true;
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
          document.removeEventListener('keydown', keydown);
          el.classList.remove('resizing');
          if (restore) restoreDOM();
          return true;
        };
        const apply = (s, en) => {
          const durPx = Math.max((en - s) * ppu, 16);
          if (vMode) {
            el.style.top = (s * ppu) + 'px';
            el.style.height = durPx + 'px';
          } else {
            el.style.left = (s * ppu) + 'px';
            el.style.width = durPx + 'px';
          }
        };
        const move = ev => {
          let s = origStart, en = origEnd;
          const du = geom().clientDelta(ev, startClient) / ppu;
          if (side === 'start') {
            s = U.clamp(origStart + du, 0, origEnd - minDur);
            if (!ev.altKey) s = Math.min(snapUnit(s), origEnd - minDur);
            s = U.clamp(s, 0, origEnd - minDur);
          } else {
            en = U.clamp(origEnd + du, origStart + minDur, maxU);
            if (!ev.altKey) en = Math.max(snapUnit(en), origStart + minDur);
            en = U.clamp(en, origStart + minDur, maxU);
          }
          apply(s, en);
          renderCoordinator.linksPreview();
        };
        const up = ev => {
          if (!cleanup(false) || canceled) return;
          let s = origStart, en = origEnd;
          const du = geom().clientDelta(ev, startClient) / ppu;
          if (side === 'start') {
            s = U.clamp(origStart + du, 0, origEnd - minDur);
            if (!ev.altKey) s = Math.min(snapUnit(s), origEnd - minDur);
            s = U.clamp(s, 0, origEnd - minDur);
          } else {
            en = U.clamp(origEnd + du, origStart + minDur, maxU);
            if (!ev.altKey) en = Math.max(snapUnit(en), origStart + minDur);
            en = U.clamp(en, origStart + minDur, maxU);
          }
          if (Math.abs(s - b.start) > 0.001 || Math.abs(en - b.end) > 0.001) {
            Store.blockEdits.setSpan(b.id, s, en, { ripple: true, label: '调整事件块范围' });
          } else {
            restoreDOM();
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
    };
    const lh = el.querySelector('.b-resize.l');
    const rh = el.querySelector('.b-resize.r');
    if (lh) bindResize(lh, 'start');
    if (rh) bindResize(rh, 'end');
  }

  /* ---------------- 事件块操作 ---------------- */
  // 优先使用当前上下文里的剧情线：选中的线 → 选中事件块所在的线 → 聚焦的线
  function contextTrackId() {
    const sel = Store.state.selection;
    if (sel && sel.type === 'track') return sel.id;
    if (sel && sel.type === 'block') {
      const b = Store.blockById(sel.id);
      if (b) return b.trackId;
    }
    if (Store.state.focusTrack) return Store.state.focusTrack;
    return null;
  }

  function addBlock(trackId) {
    const track = Store.trackOf(trackId) || Store.trackOf(contextTrackId()) || Store.tracks()[0];
    if (!track) { U.toast('请先添加剧情线', 'err'); return; }
    const ph = Store.state.playhead;
    const raw = ph != null ? ph : Store.timelineExtent() * 0.2;
    const start = U.clamp(Math.round(raw * 20) / 20, 0, Math.max(Store.timelineExtent(), 1));
    const b = {
      id: U.uid('k'), trackId: track.id, type: 'event',
      title: '新事件', html: '<p></p>',
      start, end: start + 0.8, color: '', note: '',
      tags: Store.state.trackTag ? [Store.state.trackTag] : [],
    };
    Store.mutate('添加事件块', () => {
      Store.setBlockSpan(b, start, start + 0.8);
      Store.blocks().push(b);
    });
    Store.select({ type: 'block', id: b.id });
    Store.emit('edit-block', b.id);
  }

  function duplicateBlock(id) {
    const src = Store.blockById(id);
    if (!src) return;
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = U.uid('k');
    copy.title = src.title + ' 副本';
    copy.start = src.start + 0.25;
    copy.end = src.end + 0.25;
    Store.mutate('复制事件块', () => {
      Store.setBlockSpan(copy, copy.start, copy.end);
      Store.blocks().push(copy);
    });
    Store.select({ type: 'block', id: copy.id });
  }

  function deleteBlock(id) {
    Store.mutate('删除事件块', () => {
      Store.blocks().splice(Store.blocks().findIndex(b => b.id === id), 1);
      const ls = Store.links();
      for (let i = ls.length - 1; i >= 0; i--) {
        if (ls[i].from === id || ls[i].to === id) ls.splice(i, 1);
      }
    });
    if (Store.state.selection && Store.state.selection.id === id) Store.select(null);
  }

  /* ---------------- 轨道操作 ---------------- */
  function addTrack() {
    const pal = ['#4f8cff', '#22c55e', '#ef4444', '#eab308', '#a855f7', '#06b6d4', '#f97316', '#ec4899'];
    const t = { id: U.uid('t'), name: '新剧情线', color: pal[Store.tracks().length % pal.length] };
    Store.mutate('添加剧情线', () => { Store.tracks().push(t); });
    Store.select({ type: 'track', id: t.id });
    U.toast('已添加剧情线「' + t.name + '」', 'ok');
    // 自动滚动到新剧情线，避免它落在可视区外无法操作
    setTimeout(() => {
      const el = U.$('#tl-sidebar .track-row[data-track-id="' + t.id + '"]') ||
        U.$('#tl-tracks .track-area[data-track-id="' + t.id + '"]');
      if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 60);
  }

  function deleteTrack(id) {
    const t = Store.trackOf(id);
    if (!t) return;
    const n = Store.blocks().filter(b => b.trackId === id).length;
    if (n > 0 && !confirm('删除剧情线「' + t.name + '」将同时删除其上的 ' + n + ' 个事件块，确定？')) return;
    Store.mutate('删除剧情线', () => {
      Store.tracks().splice(Store.tracks().findIndex(x => x.id === id), 1);
      const bs = Store.blocks();
      for (let i = bs.length - 1; i >= 0; i--) if (bs[i].trackId === id) bs.splice(i, 1);
      const ls = Store.links();
      for (let i = ls.length - 1; i >= 0; i--) {
        const b = Store.blockById(ls[i].from) || Store.blockById(ls[i].to);
        if (!b) ls.splice(i, 1);
      }
    });
    if (Store.state.focusTrack === id) Store.setFocusTrack(null);
    if (Store.state.selection && Store.state.selection.id === id) Store.select(null);
  }

  function moveTrack(id, dir) {
    const file = Store.activeFile();
    return Store.trackEdits.move(id, dir, file && file.id);
  }

  /* ---------------- 轨道表头控件（横纵共用） ---------------- */
  function buildTrackControls(t, cnt) {
    const name = document.createElement('input');
    name.className = 'track-name';
    name.value = t.name;
    name.title = '点击改名';
    name.spellcheck = false;
    name.addEventListener('mousedown', e => e.stopPropagation());
    name.addEventListener('change', () => {
      const file = Store.activeFile();
      if (!Store.trackEdits.rename(t.id, name.value, file && file.id)) {
        const current = Store.trackOf(t.id); name.value = current ? current.name : '';
      }
    });

    const swatch = document.createElement('span');
    swatch.className = 'track-color';
    swatch.style.background = t.color;
    swatch.title = '更换颜色';
    swatch.addEventListener('click', e => {
      e.stopPropagation();
      const inp = colorInput();
      inp.value = t.color;
      const file = Store.activeFile(), ownerFileId = file && file.id;
      inp.onchange = () => { Store.trackEdits.setColor(t.id, inp.value, ownerFileId); };
      inp.click();
    });

    const count = document.createElement('span');
    count.className = 'track-count';
    count.textContent = cnt;
    count.title = '事件块数量';

    const scaleBadge = document.createElement('span');
    scaleBadge.className = 'track-scale-badge';
    scaleBadge.textContent = '×' + (U.isNum(t.timeScale) ? t.timeScale : 1);
    scaleBadge.title = '此剧情线的独立时间比例（右键轨道可设置）';
    scaleBadge.addEventListener('click', e => { e.stopPropagation(); setTrackScaleDialog(t.id); });

    const del = document.createElement('button');
    del.className = 'track-del';
    del.textContent = '×';
    del.title = '删除剧情线';
    del.addEventListener('click', e => { e.stopPropagation(); deleteTrack(t.id); });

    return { name, swatch, count, scaleBadge, del };
  }

  function setTrackScaleDialog(trackId) {
    const t = Store.trackOf(trackId);
    if (!t) return;
    const v = prompt('剧情线「' + t.name + '」的独立时间比例（1 = 与全局一致）：', (U.isNum(t.timeScale) ? t.timeScale : 1).toString());
    if (v == null) return;
    const s = parseFloat(v);
    if (!U.isNum(s) || s <= 0) { U.toast('请输入正数，例如 0.5 / 1 / 1.5', 'err'); return; }
    const file = Store.activeFile();
    Store.trackEdits.setTimeScale(trackId, s, file && file.id);
  }

  function bindTrackContainer(container, t) {
    container.addEventListener('click', e => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON' || e.target.classList.contains('track-color')) return;
      Store.select({ type: 'track', id: t.id });
    });
    container.addEventListener('contextmenu', e => {
      e.preventDefault();
      e.stopPropagation();
      Store.select({ type: 'track', id: t.id });
      U.showMenu(e.clientX, e.clientY, [
        { label: Store.state.focusTrack === t.id ? '取消聚焦' : '聚焦此剧情线', action: () => toggleFocus(t.id) },
        { label: '＋ 在此线添加事件块', action: () => addBlock(t.id) },
        { label: '⚖️ 设置此线独立时间比例…', action: () => setTrackScaleDialog(t.id) },
        { label: '↑ 上移', action: () => moveTrack(t.id, -1) },
        { label: '↓ 下移', action: () => moveTrack(t.id, 1) },
        { sep: true },
        { label: '删除剧情线', danger: true, action: () => deleteTrack(t.id) },
      ]);
    });
  }

  /* ---------------- 轨道尺寸拖拽（横=行高，纵=列宽） ---------------- */
  function bindTrackResize(handle, t, mode) {
    handle.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const isH = mode === 'h';
      if (cancelTrackResize) cancelTrackResize();
      const key = isH ? 'laneH' : 'laneW';
      const file = Store.activeFile(), ownerFileId = file && file.id, trackId = t.id;
      const orig = t[key] || (isH ? Geometry.metrics.LANE_H : Geometry.metrics.LANE_W);
      const min = isH ? BLOCK_H + 8 : BLOCK_W + 8;
      const max = isH ? 160 : 340;
      const startClient = isH ? e.clientY : e.clientX;
      const session = createTrackResizeSession({
        original: orig, min, max,
        preview: value => {
          trackSizePreview = { trackId: t.id, key, value };
          renderCoordinator.tracksPreview();
        },
        clearPreview: () => { trackSizePreview = null; },
        commit: value => Store.trackEdits.setSize(trackId, key, value, ownerFileId),
      });
      const move = ev => {
        const d = (isH ? ev.clientY : ev.clientX) - startClient;
        session.preview(d);
      };
      const finish = cancelled => {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        document.removeEventListener('keydown', keydown);
        window.removeEventListener('blur', cancel);
        unsubscribeProject();
        unsubscribeChange();
        cancelTrackResize = null;
        try { session.finish(cancelled); }
        finally { renderCoordinator.tracksPreview(); }
      };
      const up = () => finish(false);
      const cancel = () => finish(true);
      const keydown = ev => {
        if (ev.key !== 'Escape') return;
        ev.preventDefault();
        cancel();
      };
      const unsubscribeProject = Store.on('project', cancel);
      const unsubscribeChange = Store.on('change', cancel);
      cancelTrackResize = cancel;
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
      document.addEventListener('keydown', keydown);
      window.addEventListener('blur', cancel);
    });
  }

  /* ---------------- 渲染分发 ---------------- */
  function render() {
    if (isV()) renderVertical();
    else renderHorizontal();
  }

  function visiblePred() {
    const tag = Store.state.trackTag;
    return tag ? b => Store.blockHasTag(b, tag) : null;
  }

  /* ---------------- 横向渲染 ---------------- */
  function renderHorizontal() {
    const p = Store.state.project;
    const pred = visiblePred();
    const lanes = computeLanes(pred);
    const sb = $('#tl-sidebar');
    const tr = $('#tl-tracks');
    sb.innerHTML = '';
    tr.innerHTML = '';

    const ppu = geometry().pxPerUnit();
    const cw = geometry().contentLength(Store.timelineExtent());
    tr.style.width = cw + 'px';
    const cv = $('#tl-canvas');
    const sc = $('#tl-scroll');
    cv.style.width = geometry().canvasSize(cw, 0, { clientWidth: sc.clientWidth }).width + 'px';

    posMap = {};
    let y = 0;
    const sel = Store.state.selection;
    const focusId = Store.state.focusTrack;

    p.tracks.forEach(t => {
      const visBlocks = Store.blocks().filter(b => b.trackId === t.id && (!pred || pred(b)));
      const lc = lanes[t.id] || { count: 1, assign: {} };
      // 轨道高度：至少容纳本轨最高的块（自定义块高会自动撑高轨道）
      const maxBh = visBlocks.reduce((m, b) => Math.max(m, U.isNum(b.bh) ? b.bh : BLOCK_H), 0);
      const laneH = Math.max(trackLaneSize(t, 'laneH', LANE_H()), maxBh + 8);
      // 先解决“时间上重叠”的块之间的纵向碰撞，再按各块 yOff 向下撑开轨道
      const effY = resolveYOffsets(visBlocks, lanes, laneH);
      let h = lc.count * laneH;
      visBlocks.forEach(b => {
        const lane = lc.assign[b.id] != null ? lc.assign[b.id] : 0;
        const size = blockSize(b, false, laneH);
        const bottom = lane * laneH + (laneH - size.h) / 2 + effY[b.id] + size.h;
        h = Math.max(h, bottom + 8);
      });
      const cnt = visBlocks.length;
      const rowSel = sel && sel.type === 'track' && sel.id === t.id;

      // 侧栏行
      const row = document.createElement('div');
      row.className = 'track-row' + (focusId === t.id ? ' focused' : '') + (rowSel ? ' selected' : '');
      row.style.height = h + 'px';
      row.dataset.trackId = t.id;
      const c = buildTrackControls(t, cnt);
      row.append(c.name, c.swatch, c.count, c.scaleBadge, c.del);
      bindTrackContainer(row, t);
      // 侧边栏行底也提供拖拽手柄（整条边界可拉）
      const rhSide = document.createElement('div');
      rhSide.className = 'track-resize-h';
      rhSide.style.top = (h - 5) + 'px';
      rhSide.style.width = SIDEBAR_W() + 'px';
      rhSide.title = '拖动调整剧情线高度';
      row.appendChild(rhSide);
      bindTrackResize(rhSide, t, 'h');
      sb.appendChild(row);

      // 轨道区
      const ts = U.isNum(t.timeScale) ? t.timeScale : 1;
      const trackCw = cw * ts;
      const area = document.createElement('div');
      area.className = 'track-area' + (focusId === t.id ? ' focused' : '') + (focusId && focusId !== t.id ? ' dimmed' : '') + (pred && !visBlocks.length ? ' dimmed' : '');
      area.style.height = h + 'px';
      area.style.width = trackCw + 'px';
      area.dataset.trackId = t.id;
      for (let i = 1; i < lc.count; i++) {
        const ln = document.createElement('div');
        ln.className = 'lane-line';
        ln.style.top = (i * laneH) + 'px';
        area.appendChild(ln);
      }
      visBlocks.forEach(b => {
        const lane = lc.assign[b.id] != null ? lc.assign[b.id] : 0;
        const el = blockEl(b, lane, false, laneH, effY[b.id]);
        area.appendChild(el);
        const local = geometry().blockPlacement(b, { vertical: false, lane, laneSize: laneH, timeScale: ts, yOffOverride: effY[b.id] });
        posMap[b.id] = geometry().canvasBlockRect(local, y, false);
      });
      // 行高拖拽手柄
      const rh = document.createElement('div');
      rh.className = 'track-resize-h';
      rh.style.top = (h - 5) + 'px';
      rh.style.width = cw + 'px';
      rh.title = '拖动调整剧情线高度';
      area.appendChild(rh);
      bindTrackResize(rh, t, 'h');
      area.addEventListener('dblclick', e => {
        if (e.target.closest('.block')) return;
        const u = unitFromClient(e.clientX, e.clientY);
        Timeline.setPlayhead(U.clamp(u, 0, Store.timelineExtent()));
      });
      tr.appendChild(area);
      y += h;
    });

    // 空状态 / 底部加轨道
    if (!p.tracks.length) {
      const hint = document.createElement('div');
      hint.className = 'tl-empty-tracks';
      hint.style.width = cw + 'px';
      hint.innerHTML = '还没有剧情线。<br>点击上方「＋ 剧情线」或下面按钮开始创建。';
      tr.appendChild(hint);
    }
    const addArea = document.createElement('div');
    addArea.className = 'tl-add-track-area';
    addArea.style.top = y + 'px';
    addArea.textContent = '＋ 点击添加新剧情线';
    addArea.addEventListener('click', addTrack);
    tr.appendChild(addArea);
    y += 56;

    cv.style.height = geometry().canvasSize(cw, y, { clientWidth: sc.clientWidth }).height + 'px';
    sizeSvg(cv);
    Flow.setPositions(posMap);
  }

  /* ---------------- 纵向渲染 ---------------- */
  function renderVertical() {
    const p = Store.state.project;
    const pred = visiblePred();
    const lanes = computeLanes(pred);
    const vHeader = $('#tl-vheader');
    const vTracks = $('#tl-vtracks');
    vHeader.innerHTML = '';
    vTracks.innerHTML = '';

    const ppu = geometry().pxPerUnit();
    const axisLen = geometry().contentLength(Store.timelineExtent());
    const sc = $('#tl-scroll');
    const cv = $('#tl-canvas');
    const sel = Store.state.selection;
    const focusId = Store.state.focusTrack;

    // 每列宽度
    const widths = {};
    const acc = {};
    let totalCol = 0;
    p.tracks.forEach(t => {
      const lc = lanes[t.id] || { count: 1 };
      const laneW = trackLaneSize(t, 'laneW', LANE_W());
      const w = Math.max(1, lc.count) * laneW;
      widths[t.id] = w;
      acc[t.id] = totalCol;
      totalCol += w;
    });

    const canvasSize = geometry().canvasSize(axisLen, totalCol, { clientWidth: sc.clientWidth });
    cv.style.width = canvasSize.width + 'px'; cv.style.height = canvasSize.height + 'px';

    // 表头
    vHeader.style.width = totalCol + 'px';
    p.tracks.forEach(t => {
      const visBlocks = Store.blocks().filter(b => b.trackId === t.id && (!pred || pred(b)));
      const hc = document.createElement('div');
      hc.className = 'tv-header-col' + (focusId === t.id ? ' focused' : '');
      hc.dataset.trackId = t.id;
      hc.style.left = acc[t.id] + 'px';
      hc.style.width = widths[t.id] + 'px';
      const c = buildTrackControls(t, visBlocks.length);
      hc.append(c.name, c.swatch, c.count, c.scaleBadge, c.del);
      bindTrackContainer(hc, t);
      // 表头列右缘也提供拖拽手柄
      const rhHead = document.createElement('div');
      rhHead.className = 'track-resize-v';
      rhHead.style.left = (widths[t.id] - 5) + 'px';
      rhHead.style.height = '100%';
      rhHead.title = '拖动调整剧情线宽度';
      hc.appendChild(rhHead);
      bindTrackResize(rhHead, t, 'v');
      vHeader.appendChild(hc);
    });
    // 表头尾部“添加剧情线”
    const addH = document.createElement('div');
    addH.className = 'tv-header-col tv-add-col';
    addH.style.left = totalCol + 'px';
    addH.style.width = '120px';
    addH.innerHTML = '<span style="color:var(--text-faint);font-size:12px">＋ 添加剧情线</span>';
    addH.addEventListener('click', addTrack);
    vHeader.appendChild(addH);

    // 轨道列
    vTracks.style.left = SIDEBAR_W() + 'px';
    vTracks.style.top = HEADER_H() + 'px';
    vTracks.style.width = totalCol + 'px';
    vTracks.style.height = axisLen + 'px';

    posMap = {};
    p.tracks.forEach(t => {
      const visBlocks = Store.blocks().filter(b => b.trackId === t.id && (!pred || pred(b)));
      const lc = lanes[t.id] || { count: 1, assign: {} };
      const laneW = trackLaneSize(t, 'laneW', LANE_W());
      const w = widths[t.id];
      const col = document.createElement('div');
      col.className = 'track-col' + (focusId === t.id ? ' focused' : '') + (focusId && focusId !== t.id ? ' dimmed' : '') + (pred && !visBlocks.length ? ' dimmed' : '');
      col.style.left = acc[t.id] + 'px';
      col.style.width = w + 'px';
      col.style.setProperty('--lane-w', laneW + 'px');
      for (let i = 1; i < lc.count; i++) {
        const ln = document.createElement('div');
        ln.className = 'lane-vline';
        ln.style.left = (i * laneW) + 'px';
        col.appendChild(ln);
      }
      visBlocks.forEach(b => {
        const lane = lc.assign[b.id] != null ? lc.assign[b.id] : 0;
        const ts = U.isNum(t.timeScale) ? t.timeScale : 1;
        const el = blockEl(b, lane, true, laneW);
        col.appendChild(el);
        const local = geometry().blockPlacement(b, { vertical: true, lane, laneSize: laneW, timeScale: ts });
        posMap[b.id] = geometry().canvasBlockRect(local, acc[t.id], true);
      });
      // 列宽拖拽手柄
      const rh = document.createElement('div');
      rh.className = 'track-resize-v';
      rh.style.left = (w - 5) + 'px';
      rh.style.height = axisLen + 'px';
      rh.title = '拖动调整剧情线宽度';
      col.appendChild(rh);
      bindTrackResize(rh, t, 'v');
      col.addEventListener('dblclick', e => {
        if (e.target.closest('.block')) return;
        const u = unitFromClient(e.clientX, e.clientY);
        Timeline.setPlayhead(U.clamp(u, 0, Store.timelineExtent()));
      });
      vTracks.appendChild(col);
    });

    if (!p.tracks.length) {
      const hint = document.createElement('div');
      hint.className = 'tv-empty';
      hint.innerHTML = '还没有剧情线，点击表头「＋ 添加剧情线」开始创建。';
      vTracks.appendChild(hint);
    }

    sizeSvg(cv);
    Flow.setPositions(posMap);
  }

  function sizeSvg(cv) {
    const svg = $('#tl-links');
    svg.setAttribute('width', cv.style.width);
    svg.setAttribute('height', cv.style.height);
    svg.style.width = cv.style.width;
    svg.style.height = cv.style.height;
  }

  /* ---------------- 聚焦 ---------------- */
  function toggleFocus(trackId) {
    Store.toggleFocusTrack(trackId);
    renderCoordinator.full();
    U.toast(Store.state.focusTrack ? '已聚焦「' + Store.trackOf(trackId).name + '」' : '已取消聚焦', 'ok');
  }

  let _colorInput = null;
  function colorInput() {
    if (!_colorInput) {
      _colorInput = document.createElement('input');
      _colorInput.type = 'color';
      _colorInput.style.display = 'none';
      document.body.appendChild(_colorInput);
    }
    return _colorInput;
  }

  function getPosMap() { return posMap; }

  return { render, setRenderCoordinator, getPosMap, setPositions: m => { posMap = m; }, computeLanes, addTrack, deleteTrack, addBlock, duplicateBlock, deleteBlock, toggleFocus, createTrackResizeSession, _test: { distributeYOff, resolveYOffsets } };
})();
