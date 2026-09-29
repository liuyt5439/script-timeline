'use strict';

// Explicit timeline input; no DOM, history or persistence.
window.BlockEditModel = (function () {
  const isNum = n => typeof n === 'number' && Number.isFinite(n);
  function blockAnchor(beatsInput, b) {
    const beats = beatsInput.slice().sort((a, b) => a.pos - b.pos);
    let be = b.beatId ? beats.find(x => x.id === b.beatId) : null;
    if (!be && beats.length) {
      let best = beats[0], bestD = Infinity;
      beats.forEach(x => {
        const d = Math.abs(x.pos - b.start);
        if (d < bestD) { bestD = d; best = x; }
      });
      be = best;
      b.beatId = be.id;
      b.offset = b.start - be.pos;
    }
    return be || null;
  }

  // 由锚点重新推导所有块的 start/end（时间点变化后自动定位）
  // 居中对齐：块的中点 = 时间点位置 + offset，时间点对齐块的中央而非前端
  function resyncBlocks(beatsInput, blocks) {
    blocks.forEach(b => {
      const be = blockAnchor(beatsInput, b);
      if (!be) return;
      if (!isNum(b.duration) || b.duration <= 0) b.duration = Math.max(0.15, (b.end || 0) - (b.start || 0));
      const center = be.pos + (isNum(b.offset) ? b.offset : 0);
      b.start = center - b.duration / 2;
      b.end = center + b.duration / 2;
    });
  }

  function setBlockSpan(beatsInput, b, start, end) {
    const dur = Math.max(0.05, end - start);
    const center = start + dur / 2;
    const beats = beatsInput.slice().sort((a, b) => a.pos - b.pos);
    // 优先锚定「在块之前的最近时间点」：块跟随它前面的时间点，而不是后面的
    let best = beats[0] || null, bestD = Infinity;
    beats.forEach(be => {
      if (be.pos <= center + 1e-6) {
        const d = center - be.pos;
        if (d < bestD) { bestD = d; best = be; }
      }
    });
    if (!best) {
      best = beats[0] || null;
      bestD = Infinity;
      beats.forEach(be => {
        const d = Math.abs(be.pos - center);
        if (d < bestD) { bestD = d; best = be; }
      });
    }
    b.beatId = best ? best.id : b.beatId;
    b.offset = best ? center - best.pos : 0;
    b.duration = dur;
    b.start = start;
    b.end = start + dur;
  }

  // 显式把块标注到某个时间点（offset 默认 0 → 块中点自动定位到该时间点）
  function setBlockAnchor(beatsInput, b, beatId, offset) {
    const beats = beatsInput.slice().sort((a, b) => a.pos - b.pos);
    const be = beats.find(x => x.id === beatId) || beats[0];
    if (!be) return;
    b.beatId = be.id;
    b.offset = isNum(offset) ? offset : 0;
    if (!isNum(b.duration) || b.duration <= 0) b.duration = Math.max(0.15, (b.end || 0) - (b.start || 0));
    const center = be.pos + b.offset;
    b.start = center - b.duration / 2;
    b.end = center + b.duration / 2;
  }

  // 保留既有 epsilon 尾处理；普通越过下一点不会自动推移后续点。
  function rippleBlockTail(beatsInput, blocks, b, beatModel) {
    let guard = 0;
    while (guard++ < 40) {
      const sorted = beatsInput.slice().sort((a, b) => a.pos - b.pos);
      const next = sorted.find(x => x.pos >= b.end - 1e-6);
      if (!next || Math.abs(next.pos - b.end) < 1e-6) break;
      if (next.pos > b.end) break;
      if (next.id === b.beatId) break;
      const result = beatModel.moveBeat(beatsInput, next.id, b.end, 'ripple');
      if (result !== false) resyncBlocks(beatsInput, blocks);
    }
  }

  function setBlockSpanRipple(beatsInput, blocks, b, start, end, beatModel) {
    setBlockSpan(beatsInput, b, start, end);
    rippleBlockTail(beatsInput, blocks, b, beatModel);
  }

  function applyEditor(beatsInput, b, input) {
    b.title = String(input.title || '').trim();
    b.type = input.type;
    if (input.trackId && input.trackId !== b.trackId) { b.trackId = input.trackId; b.lane = null; }
    const color = String(input.color || '');
    b.color = color.toLowerCase() === String(input.defaultColor || '').toLowerCase() ? '' : color;
    b.note = String(input.note || '').trim();
    b.html = input.html == null ? '' : String(input.html);
    b.tags = input.tags.slice();
    b.refs = input.refs.slice();
    b.duration = Math.max(0.15, input.end - input.start);
    if (isNum(input.bh) && input.bh >= 30) b.bh = input.bh;
    else delete b.bh;
    if (input.beatId && input.beatId !== b.beatId) setBlockAnchor(beatsInput, b, input.beatId, 0);
    else setBlockSpan(beatsInput, b, input.start, input.end);
    return b;
  }

  return { blockAnchor, resyncBlocks, setBlockSpan, setBlockAnchor, setBlockSpanRipple, applyEditor };
})();
