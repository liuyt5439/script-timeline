/* ============================================================
   编辑会话与选择状态
   - 只负责非持久的选择、多选、视图模式和临时定位状态
   - 不读取或修改作品 schema、历史、持久化与布局算法
   ============================================================ */
'use strict';

window.EditorSession = (function () {
  function createState() {
    return {
      selection: null,
      blockSet: new Set(),
      beatSet: new Set(),
      playhead: null,
      focusTrack: null,
      linkFrom: null,
      orderMode: false,
      trackTag: null,
      layout: 'h',
      linkedMode: true,
      beatMode: 'ripple',
      multiSelectMode: false,
    };
  }

  function create(options) {
    const state = options.state;
    const emit = options.emit;

    function select(selection, selectOptions) {
      state.selection = selection;
      if (selection && selection.type === 'block') {
        if (selectOptions && selectOptions.additive) {
          if (state.blockSet.has(selection.id)) {
            state.blockSet.delete(selection.id);
            const remaining = Array.from(state.blockSet);
            state.selection = remaining.length
              ? { type: 'block', id: remaining[remaining.length - 1] }
              : null;
          } else {
            state.blockSet.add(selection.id);
            state.selection = selection;
          }
        } else if (selectOptions && selectOptions.keepSet) {
          state.blockSet.add(selection.id);
        } else {
          state.blockSet.clear();
          state.blockSet.add(selection.id);
        }
      } else if (selection && selection.type === 'beat') {
        if (selectOptions && selectOptions.additive) {
          if (state.beatSet.has(selection.id)) {
            state.beatSet.delete(selection.id);
            const remaining = Array.from(state.beatSet);
            state.selection = remaining.length
              ? { type: 'beat', id: remaining[remaining.length - 1] }
              : null;
          } else {
            state.beatSet.add(selection.id);
            state.selection = selection;
          }
        } else if (selectOptions && selectOptions.keepSet) {
          state.beatSet.add(selection.id);
        } else {
          state.beatSet.clear();
          state.beatSet.add(selection.id);
        }
      } else if (!selection || (selection.type !== 'block' && selection.type !== 'beat')) {
        state.blockSet.clear();
        state.beatSet.clear();
      }
      emit('selection', selection);
    }

    function isBlockSelected(id) {
      return state.blockSet.has(id) || !!(state.selection && state.selection.type === 'block' && state.selection.id === id);
    }

    function selectedBlockIds() {
      const ids = Array.from(state.blockSet);
      if (state.selection && state.selection.type === 'block') ids.push(state.selection.id);
      return Array.from(new Set(ids));
    }

    function selectedBlocks() {
      if (!state.project) return [];
      return selectedBlockIds().map(id => state.project.blocks.find(block => block.id === id)).filter(Boolean);
    }

    function isBeatSelected(id) {
      return state.beatSet.has(id) || !!(state.selection && state.selection.type === 'beat' && state.selection.id === id);
    }

    function selectedBeatIds() {
      const ids = Array.from(state.beatSet);
      if (state.selection && state.selection.type === 'beat') ids.push(state.selection.id);
      return Array.from(new Set(ids));
    }

    function selectedBeats() {
      if (!state.project) return [];
      const map = {};
      state.project.timeline.beats.forEach(beat => { map[beat.id] = beat; });
      return selectedBeatIds().map(id => map[id]).filter(Boolean);
    }

    function selectedBlock() {
      const selection = state.selection;
      if (!selection || selection.type !== 'block') return null;
      return state.project.blocks.find(block => block.id === selection.id) || null;
    }

    function setTrackTag(tag) {
      state.trackTag = tag || null;
      emit('change', {});
    }

    function setLayout(layout) {
      state.layout = layout === 'v' ? 'v' : 'h';
      emit('change', {});
    }

    function setLinkedMode(value) {
      state.linkedMode = !!value;
      state.beatMode = value ? 'linked' : 'independent';
      emit('change', {});
    }

    function setBeatMode(mode) {
      state.beatMode = ['ripple', 'linked', 'independent'].includes(mode) ? mode : 'ripple';
      state.linkedMode = state.beatMode === 'linked';
      emit('change', {});
    }

    function cycleBeatMode() {
      const order = ['ripple', 'linked', 'independent'];
      setBeatMode(order[(order.indexOf(state.beatMode) + 1) % order.length]);
    }

    function setMultiSelectMode(value) {
           state.multiSelectMode = !!value;
      if (!state.multiSelectMode && state.blockSet.size > 1) {
        const keep = state.selection && state.selection.type === 'block' ? state.selection.id : null;
        state.blockSet.clear();
        if (keep) state.blockSet.add(keep);
      }
      emit('change', {});
    }

    function setPlayhead(value) {
      state.playhead = value;
    }

    function setLinkFrom(value) {
      state.linkFrom = value;
    }

    function setFocusTrack(value) {
      state.focusTrack = value;
    }

    function toggleFocusTrack(trackId) {
      state.focusTrack = state.focusTrack === trackId ? null : trackId;
      return state.focusTrack;
    }

    function resetForLoad() {
      state.trackTag = null;
      state.focusTrack = null;
      state.layout = 'h';
    }

    function resetForFileSwitch() {
      state.trackTag = null;
      state.focusTrack = null;
      state.playhead = null;
      state.selection = null;
    }

    return {
      select,
      selectedBlock,
      isBlockSelected,
      selectedBlockIds,
      selectedBlocks,
      isBeatSelected,
      selectedBeatIds,
      selectedBeats,
      setTrackTag,
      setLayout,
      setLinkedMode,
      setBeatMode,
      cycleBeatMode,
      setMultiSelectMode,
      setPlayhead,
      setLinkFrom,
      setFocusTrack,
      toggleFocusTrack,
      resetForLoad,
      resetForFileSwitch,
    };
  }

  return { createState, create };
})();
