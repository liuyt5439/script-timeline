'use strict';

// Application boundary: validate, compute in isolation, then commit once.
window.TimelineEditCommands = (function () {
  function create(options) {
    const model = options.model;
    const isNum = value => typeof value === 'number' && Number.isFinite(value);
    function run(label, transform) {
      const file = options.getFile();
      if (!file || !file.timeline || !Array.isArray(file.timeline.beats)) return false;
      const beats = file.timeline.beats;
      const candidate = beats.map(b => Object.assign({}, b));
      const groups = file.timeline.beatGroups || [];
      if (transform(candidate, groups) === false) return false;
      if (candidate.some(b => !isNum(b.pos) || (b.gap !== null && (!isNum(b.gap) || b.gap < model.MIN_GAP)))) return false;
      if (!candidate.some((b, i) => b.pos !== beats[i].pos || b.gap !== beats[i].gap)) return false;
      options.mutate(label, () => {
        beats.forEach((b, i) => { b.pos = candidate[i].pos; b.gap = candidate[i].gap; });
        options.resyncBlocks();
      });
      return true;
    }
    function moveBeat(id, pos, mode) {
      const resolvedMode = mode || options.getMode();
      if (!isNum(pos) || !['ripple', 'linked', 'independent'].includes(resolvedMode)) return false;
      return run('移动时间点', (beats, groups) => {
        const beat = beats.find(b => b.id === id);
        if (beat && groups.some(g => g.id === beat.groupId && g.locked)) return false;
        return model.moveBeat(beats, id, pos, resolvedMode);
      });
    }
    const rippleBeatBy = (id, delta) => isNum(delta) && run('移动时间点', beats => model.rippleBeatBy(beats, id, delta));
    const setBeatGap = (id, gap) => isNum(gap) && run('设置节点间距', beats => model.setBeatGap(beats, id, gap));
    const evenAllBeats = () => run('全局均分时间节点', beats => model.evenAllBeats(beats));
    const evenBeatRange = (first, last) => run('均分所选节点区间', beats => model.evenBeatRange(beats, first, last));
    const setBeatRangeGap = (first, last, gap) => isNum(gap) && run('设置所选区间间距', beats => model.setBeatRangeGap(beats, first, last, gap));
    function scaleBeatRange(first, last, weights) {
      if (!Array.isArray(weights) || !weights.length || !weights.every(isNum) || !isNum(weights.reduce((s, w) => s + w, 0)) || weights.reduce((s, w) => s + w, 0) <= 0) return false;
      return run('按比例均分节点区间', beats => model.scaleBeatRange(beats, first, last, weights));
    }
    const moveBeatGroup = (id, delta) => isNum(delta) && run('平移节点分组', (beats, groups) => model.moveBeatGroup(beats, groups, id, delta));
    const scaleBeatGroup = (id, factor) => isNum(factor) && run('拉伸节点分组', (beats, groups) => {
      const members = beats.filter(b => b.groupId === id).sort((a, b) => a.pos - b.pos);
      if (members.length < 2 || !isNum((members[members.length - 1].pos - members[0].pos) * factor)) return false;
      return model.scaleBeatGroup(beats, groups, id, factor);
    });
    return { moveBeat, rippleBeatBy, setBeatGap, evenAllBeats, evenBeatRange, setBeatRangeGap, scaleBeatRange, moveBeatGroup, scaleBeatGroup };
  }
  return { create };
})();
