'use strict';

window.BlockEditCommands = (function () {
  const timeKeys = ['start', 'end', 'beatId', 'offset', 'duration'];
  const editorKeys = ['title', 'type', 'trackId', 'color', 'note', 'html', 'tags', 'refs', 'bh', 'lane'].concat(timeKeys);
  const finite = Number.isFinite;
  function create(options) {
    const model = options.model, beatsModel = options.beatModel;
    function run(id, label, action, recordUnchanged) {
      const file = options.getFile();
      if (!file || !file.blocks.some(b => b.id === id)) return false;
      const candidate = JSON.parse(JSON.stringify(file));
      const block = candidate.blocks.find(b => b.id === id);
      action(candidate, block);
      if (candidate.blocks.some(b => ![b.start, b.end, b.offset, b.duration].every(finite)) || candidate.timeline.beats.some(b => !finite(b.pos) || (b.gap != null && !finite(b.gap)))) return false;
      const fields = b => timeKeys.concat(['lane', 'yOff']).map(k => [k, Object.hasOwn(b, k), b[k]]);
      const signature = f => JSON.stringify([f.timeline.beats.map(b => [b.pos, b.gap]), f.blocks.map(fields)]);
      if (!recordUnchanged && signature(file) === signature(candidate)) return false;
      options.mutate(label, () => {
        if (options.getFile() !== file) throw Error('活动文件在提交前改变');
        for (const cb of candidate.timeline.beats) {
          const current = file.timeline.beats.find(b => b.id === cb.id);
          current.pos = cb.pos;
          if (Object.hasOwn(cb, 'gap')) current.gap = cb.gap;
        }
        for (const cb of candidate.blocks) {
          const current = file.blocks.find(b => b.id === cb.id);
          for (const k of timeKeys.concat(['lane', 'yOff'])) {
            if (Object.hasOwn(cb, k)) current[k] = cb[k];
            else delete current[k];
          }
        }
      });
      return true;
    }
    function setSpan(id, start, end, settings = {}) {
      if (!finite(start) || !finite(end)) return false;
      return run(id, settings.label || '调整事件块范围', (file, block) => {
        if (settings.ripple) model.setBlockSpanRipple(file.timeline.beats, file.blocks, block, start, end, beatsModel);
        else model.setBlockSpan(file.timeline.beats, block, start, end);
      }, true);
    }
    function setAnchor(id, beatId, offset) {
      if (offset != null && !finite(offset)) return false;
      return run(id, '设置事件块锚点', (f, b) => model.setBlockAnchor(f.timeline.beats, b, beatId, offset), true);
    }
    function alignToPlayhead(id) {
      const pos = options.getPlayhead(), f = options.getFile(), b = f && f.blocks.find(b => b.id === id);
      return finite(pos) && b ? setSpan(id, pos, pos + Math.max(.05, b.end - b.start), { ripple: true, label: '事件块对齐播放头' }) : false;
    }
    function move(id, intent) {
      const t = intent.time, offsets = intent.offsets || [], file = options.getFile();
      if (t && (t.beatId ? !finite(t.pos) || !file || !file.timeline.beats.some(b => b.id === t.beatId) : !finite(t.start) || !finite(t.end))) return false;
      if (intent.lane !== undefined && (!finite(intent.lane) || intent.lane < 0)) return false;
      const dragged = file && file.blocks.find(b => b.id === id);
      if (offsets.some(o => !finite(o.yOff) || !dragged || !file.blocks.some(b => b.id === o.id && b.trackId === dragged.trackId))) return false;
      return run(id, intent.label || '移动事件块', (f, b) => {
        if (t && t.beatId) { const result = beatsModel.moveBeat(f.timeline.beats, t.beatId, t.pos, t.mode); if (result !== false) model.resyncBlocks(f.timeline.beats, f.blocks); }
        else if (t) model.setBlockSpanRipple(f.timeline.beats, f.blocks, b, t.start, t.end, beatsModel);
        if (intent.lane !== undefined) b.lane = intent.lane;
        for (const o of offsets) f.blocks.find(b => b.id === o.id).yOff = o.yOff;
      }, false);
    }
    function applyEditor(id, input) {
      const file = options.getFile(), block = file && file.blocks.find(b => b.id === id);
      const types = options.types || [];
      if (!block || !input || !finite(input.start) || !finite(input.end) || input.start < 0 || input.end <= input.start) return false;
      if (!types.some(t => t.id === input.type) || !file.tracks.some(t => t.id === input.trackId) || !file.timeline.beats.some(b => b.id === input.beatId)) return false;
      if (!Array.isArray(input.tags) || !Array.isArray(input.refs) || (input.bh != null && !finite(input.bh))) return false;
      const candidate = JSON.parse(JSON.stringify(block));
      model.applyEditor(file.timeline.beats.map(b => Object.assign({}, b)), candidate, Object.assign({}, input, { defaultColor: types.find(t => t.id === input.type).color }));
      if (![candidate.start, candidate.end, candidate.offset, candidate.duration].every(finite)) return false;
      options.mutate('编辑事件块', () => {
        if (options.getFile() !== file) throw Error('活动文件在提交前改变');
        const current = file.blocks.find(b => b.id === id);
        if (!current) throw Error('事件块在提交前失效');
        for (const key of editorKeys) {
          if (Object.hasOwn(candidate, key)) current[key] = Array.isArray(candidate[key]) ? candidate[key].slice() : candidate[key];
          else delete current[key];
        }
      });
      return true;
    }
    return { setSpan, setAnchor, alignToPlayhead, move, applyEditor };
  }
  return { create };
})();
