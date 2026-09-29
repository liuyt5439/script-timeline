'use strict';

// The existing gap/pos write model. No DOM, storage or transaction side effects.
window.TimelineEditModel = (function () {
  const MIN_GAP = 0.06;
  const isNum = value => typeof value === 'number' && Number.isFinite(value);
  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

  function ensureBeatGaps(beats) {
    beats.sort((a, b) => (a.pos || 0) - (b.pos || 0));
    beats.forEach((b, i) => {
      if (i < beats.length - 1) {
        if (!isNum(b.gap) || b.gap < MIN_GAP) b.gap = Math.max(MIN_GAP, beats[i + 1].pos - b.pos);
      } else {
        b.gap = null;
      }
    });
  }

  function syncBeatPositions(beats) {
    let p = 0;
    beats.forEach((b, i) => {
      b.pos = p;
      if (i < beats.length - 1) {
        if (!isNum(b.gap) || b.gap < MIN_GAP) b.gap = MIN_GAP;
        p += b.gap;
      }
    });
  }

  function beatGap(b, beatsList) {
    const bs = beatsList;
    const sorted = bs.slice().sort((x, y) => x.pos - y.pos);
    const i = sorted.findIndex(x => x.id === b.id);
    if (i < 0 || i >= sorted.length - 1) return null;
    const g = sorted[i].gap;
    return isNum(g) && g >= MIN_GAP ? g : MIN_GAP;
  }

  function setBeatGap(beats, beatId, gap) {
    const sorted = beats.slice().sort((a, b) => a.pos - b.pos);
    const i = sorted.findIndex(x => x.id === beatId);
    if (i < 0 || i >= sorted.length - 1) return false;
    sorted[i].gap = Math.max(MIN_GAP, isNum(gap) ? gap : MIN_GAP);
    syncBeatPositions(beats);
    return true;
  }

  function moveBeat(beats, beatId, newPos, mode) {
    const sorted = beats.slice().sort((a, b) => a.pos - b.pos);
    const i = sorted.findIndex(x => x.id === beatId);
    if (i < 0) return false;
    const mode2 = mode || 'ripple';
    if (mode2 === 'independent') return false;
    if (i === 0 && mode2 === 'ripple') return false; // 原点不可 ripple

    const delta = newPos - sorted[i].pos;
    if (Math.abs(delta) < 1e-9) return false;

    if (mode2 === 'ripple') {
      const prev = sorted[i - 1];
      const minPrev = prev.pos + MIN_GAP;
      const np = Math.max(newPos, minPrev);
      const d = np - sorted[i].pos;
      prev.gap = Math.max(MIN_GAP, prev.gap + d);
    } else {
      // linked：左右相邻点不动，仅重分配“前 gap”与“后 gap”（roll）
      const prev = i > 0 ? sorted[i - 1] : null;
      const next = i < sorted.length - 1 ? sorted[i + 1] : null;
      const lo = prev ? prev.pos + MIN_GAP : sorted[i].pos;
      const hi = next ? next.pos - MIN_GAP : sorted[i].pos;
      const np = clamp(newPos, lo, hi);
      const d = np - sorted[i].pos;
      if (Math.abs(d) < 1e-9) return false;
      if (prev) prev.gap = Math.max(MIN_GAP, prev.gap + d);
      if (next) sorted[i].gap = Math.max(MIN_GAP, (isNum(sorted[i].gap) ? sorted[i].gap : next.pos - sorted[i].pos) - d);
    }
    syncBeatPositions(beats);
    return true;
  }

  function rippleBeatBy(beats, beatId, delta) {
    const sorted = beats.slice().sort((a, b) => a.pos - b.pos);
    const i = sorted.findIndex(x => x.id === beatId);
    if (i < 0 || i === 0) return false;
    const prev = sorted[i - 1];
    const d = Math.max(delta, MIN_GAP - prev.gap);
    prev.gap += d;
    syncBeatPositions(beats);
    return true;
  }

  function evenAllBeats(beats) {
    beats.forEach((b, i) => { b.gap = i < beats.length - 1 ? 1 : null; });
    syncBeatPositions(beats);
  }

  function evenBeatRange(beats, firstId, lastId) {
    const sorted = beats.slice().sort((a, b) => a.pos - b.pos);
    let i = sorted.findIndex(x => x.id === firstId);
    let j = sorted.findIndex(x => x.id === lastId);
    if (i < 0 || j < 0 || j - i < 1) return false;
    const span = sorted[j].pos - sorted[i].pos;
    const n = j - i;
    for (let k = i; k < j; k++) sorted[k].gap = span / n;
    syncBeatPositions(beats);
    return true;
  }

  function setBeatRangeGap(beats, firstId, lastId, gap) {
    const sorted = beats.slice().sort((a, b) => a.pos - b.pos);
    const i = sorted.findIndex(x => x.id === firstId);
    const j = sorted.findIndex(x => x.id === lastId);
    if (i < 0 || j < 0 || j - i < 1 || !isNum(gap)) return false;
    const target = Math.max(MIN_GAP, gap);
    for (let k = i; k < j; k++) sorted[k].gap = target;
    syncBeatPositions(beats);
    return true;
  }

  function scaleBeatRange(beats, firstId, lastId, weights) {
    const sorted = beats.slice().sort((a, b) => a.pos - b.pos);
    let i = sorted.findIndex(x => x.id === firstId);
    let j = sorted.findIndex(x => x.id === lastId);
    if (i < 0 || j < 0 || j - i < 1) return false;
    const w = Array.isArray(weights) ? weights : [];
    if (w.length !== j - i || !w.length || w.reduce((s, x) => s + (isNum(x) ? x : 0), 0) <= 0) return false;
    const span = sorted[j].pos - sorted[i].pos;
    const total = w.reduce((s, x) => s + x, 0);
    let acc = 0, prevFrac = 0;
    for (let k = i; k < j; k++) {
      acc += w[k - i];
      const frac = acc / total;
      sorted[k].gap = Math.max(MIN_GAP, span * (frac - prevFrac));
      prevFrac = frac;
    }
    syncBeatPositions(beats);
    return true;
  }

  function moveBeatGroup(beats, groups, groupId, delta) {
    const g = groups.find(x => x.id === groupId);
    if (!g || g.locked) return false;
    const sorted = beats.slice().sort((a, b) => a.pos - b.pos);
    const members = sorted.filter(b => b.groupId === groupId);
    if (!members.length) return false;
    return rippleBeatBy(beats, members[0].id, delta);
  }

  function scaleBeatGroup(beats, groups, groupId, factor) {
    const g = groups.find(x => x.id === groupId);
    if (!g || g.locked) return false;
    const sorted = beats.slice().sort((a, b) => a.pos - b.pos);
    const members = sorted.filter(b => b.groupId === groupId);
    if (members.length < 2) return false;
    const i = sorted.findIndex(b => b.id === members[0].id);
    const j = sorted.findIndex(b => b.id === members[members.length - 1].id);
    const oldSpan = sorted[j].pos - sorted[i].pos;
    const newSpan = Math.max((j - i) * MIN_GAP, oldSpan * factor);
    const scale = newSpan / oldSpan;
    for (let k = i; k < j; k++) sorted[k].gap *= scale;
    syncBeatPositions(beats);
    return true;
  }

  return { MIN_GAP, ensureBeatGaps, syncBeatPositions, beatGap, setBeatGap, moveBeat, rippleBeatBy, evenAllBeats, evenBeatRange, setBeatRangeGap, scaleBeatRange, moveBeatGroup, scaleBeatGroup };
})();
