'use strict';

// View geometry only. Callers supply layout, zoom, viewport and lane results.
window.TimelineGeometry = (function () {
  const metrics = Object.freeze({ SIDEBAR_W: 224, RULER_H: 62, HEADER_H: 52, LANE_H: 68, LANE_W: 170, BASE_PX: 110, BLOCK_H: 60, BLOCK_W: 140 });
  const isNum = value => typeof value === 'number' && Number.isFinite(value);
  function create(options) {
    const vertical = options.layout === 'v', ppu = metrics.BASE_PX * (options.zoom || 1);
    const isV = () => vertical;
    const pxPerUnit = () => ppu;
    const unitToPx = unit => unit * ppu;
    const pxToUnit = px => px / ppu;
    const axisOffset = () => vertical ? metrics.HEADER_H : metrics.SIDEBAR_W;
    const crossOffset = () => vertical ? metrics.SIDEBAR_W : metrics.RULER_H;
    const clientPos = event => vertical ? event.clientY : event.clientX;
    const crossPos = event => vertical ? event.clientX : event.clientY;
    const clientDelta = (event, start) => clientPos(event) - start;
    const crossDelta = (event, start) => crossPos(event) - start;
    function unitFromClient(clientX, clientY, viewport) {
      const px = vertical ? clientY - viewport.top + viewport.scrollTop - metrics.HEADER_H : clientX - viewport.left + viewport.scrollLeft - metrics.SIDEBAR_W;
      return pxToUnit(px);
    }
    const contentLength = extent => (extent + 1.5) * ppu;
    function centerScroll(unit, viewportLength, scrollLength) {
      const viewport = Math.max(0, isNum(viewportLength) ? viewportLength : 0);
      const extent = Math.max(viewport, isNum(scrollLength) ? scrollLength : viewport);
      const desired = axisOffset() + unitToPx(unit) - viewport / 2;
      return Math.min(Math.max(0, extent - viewport), Math.max(0, desired));
    }
    function blockSize(block, vMode, laneSize) {
      const lane = laneSize || (vMode ? metrics.LANE_W : metrics.LANE_H);
      return vMode ? { w: metrics.BLOCK_W, h: Math.max((block.end - block.start) * ppu, 16) } : { w: Math.max((block.end - block.start) * ppu, 16), h: Math.max(30, Math.min(isNum(block.bh) ? block.bh : metrics.BLOCK_H, lane - 6)) };
    }
    function blockPlacement(block, input) {
      const vMode = input.vertical, laneSize = input.laneSize || (vMode ? metrics.LANE_W : metrics.LANE_H), lane = input.lane;
      const scale = isNum(input.timeScale) ? input.timeScale : 1;
      const duration = Math.max((block.end - block.start) * scale * ppu, 16);
      if (vMode) return { x: lane * laneSize + (laneSize - metrics.BLOCK_W) / 2, y: block.start * scale * ppu, w: metrics.BLOCK_W, h: duration };
      const size = blockSize(block, false, laneSize), baseTop = lane * laneSize + (laneSize - size.h) / 2;
      const rawOff = isNum(input.yOffOverride) ? input.yOffOverride : (block.yOff || 0);
      return { x: block.start * scale * ppu, y: baseTop + Math.max(rawOff, -baseTop + 6), w: duration, h: size.h };
    }
    function canvasBlockRect(local, trackOffset, vMode) {
      return { x: metrics.SIDEBAR_W + local.x + (vMode ? trackOffset : 0), y: (vMode ? metrics.HEADER_H : metrics.RULER_H) + local.y + (vMode ? 0 : trackOffset), w: local.w, h: local.h };
    }
    function canvasSize(axisLength, crossLength, viewport) {
      return vertical ? { width: Math.max(metrics.SIDEBAR_W + crossLength, viewport.clientWidth), height: metrics.HEADER_H + axisLength } : { width: Math.max(metrics.SIDEBAR_W + axisLength, viewport.clientWidth), height: metrics.RULER_H + crossLength };
    }
    return { isV, pxPerUnit, unitToPx, pxToUnit, axisOffset, crossOffset, clientPos, crossPos, clientDelta, crossDelta, unitFromClient, axisPx: unitToPx, contentLength, centerScroll, blockSize, blockPlacement, canvasBlockRect, canvasSize };
  }
  return { metrics, create };
})();
