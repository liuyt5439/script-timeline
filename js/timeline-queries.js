/* ============================================================
   时间轴只读查询
   - 读取当前 timeline 文件的集合、对象与派生视图
   - 不规范化、不修复、不修改或持久化作品数据
   ============================================================ */
'use strict';

window.TimelineQueries = (function () {
  function create(options) {
    const state = options.state;
    const isNum = options.isNum;
    const typeById = options.typeById;

    const beats = () => state.project.timeline.beats;
    const tracks = () => state.project.tracks;
    const blocks = () => state.project.blocks;
    const links = () => state.project.links;

    function trackOf(trackId) {
      return tracks().find(track => track.id === trackId) || null;
    }

    function blockById(id) {
      return blocks().find(block => block.id === id) || null;
    }

    function beatById(id) {
      return beats().find(beat => beat.id === id) || null;
    }

    function linkById(id) {
      return links().find(link => link.id === id) || null;
    }

    function lastBeatPos() {
      const list = beats();
      if (!list.length) return 1;
      return Math.max(...list.map(beat => beat.pos));
    }

    function maxBlockEnd() {
      const list = blocks();
      if (!list.length) return 0;
      let max = 0;
      list.forEach(block => {
        const track = trackOf(block.trackId);
        const scale = track && isNum(track.timeScale) ? track.timeScale : 1;
        max = Math.max(max, (block.end || 0) * scale);
      });
      return max;
    }

    function timelineExtent() {
      return Math.max(lastBeatPos(), maxBlockEnd(), 1);
    }

    function sortedBlocks() {
      return blocks().slice().sort((a, b) => a.start - b.start || a.end - b.end);
    }

    function sortedBeats() {
      return beats().slice().sort((a, b) => a.pos - b.pos);
    }

    function blockHasTag(block, tag) {
      return !!tag && Array.isArray(block.tags) && block.tags.some(item => item.trim() === tag);
    }

    function allTags() {
      const counts = {};
      blocks().forEach(block => (block.tags || []).forEach(tag => {
        const name = tag.trim();
        if (name) counts[name] = (counts[name] || 0) + 1;
      }));
      return Object.keys(counts)
        .sort((a, b) => counts[b] - counts[a] || a.localeCompare(b, 'zh'))
        .map(name => ({ name, count: counts[name] }));
    }

    function filteredBlocks() {
      const tag = state.trackTag;
      if (!tag) return blocks();
      return blocks().filter(block => blockHasTag(block, tag));
    }

    function blockColor(block) {
      if (block.color) return block.color;
      return typeById(block.type).color;
    }

    return {
      beats,
      tracks,
      blocks,
      links,
      trackOf,
      blockById,
      beatById,
      linkById,
      lastBeatPos,
      maxBlockEnd,
      timelineExtent,
      sortedBlocks,
      sortedBeats,
      blockHasTag,
      allTags,
      filteredBlocks,
      blockColor,
    };
  }

  return { create };
})();
