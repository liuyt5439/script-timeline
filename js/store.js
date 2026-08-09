/* ============================================================
   数据层 store.js
   - 数据模型（时间节点/轨道/事件块/连线/文档/便签）
   - localStorage 自动保存、JSON 导入导出
   - 撤销/重做（快照式历史栈）
   - 轻量事件总线 + 示例剧本
   ============================================================ */
'use strict';

window.Store = (function () {
  const LS_KEY = 'script-timeline-project-v1';

  const state = {
    project: null,
    selection: null,      // {type:'block'|'track'|'link'|'beat', id}
    playhead: null,       // 播放头位置（单位）
    focusTrack: null,     // 聚焦的轨道 id
    linkFrom: null,       // 连线模式的起点块 id
    orderMode: false,     // 顺序浏览模式
    trackTag: null,       // 标签追踪：只显示含该标签的事件块
    layout: 'h',          // 时间轴方向：h 横向 / v 纵向
  };

  const history = { undo: [], redo: [], max: 120 };
  const listeners = {};
  const on = (ev, fn) => {
    (listeners[ev] = listeners[ev] || []).push(fn);
    return () => { listeners[ev] = listeners[ev].filter(f => f !== fn); };
  };
  const emit = (ev, data, ...args) => (listeners[ev] || []).forEach(fn => { try { fn(data, ...args); } catch (e) { console.error(e); } });

  /* ---------------- 事件类型 ---------------- */
  const TYPES = [
    { id: 'event',      name: '事件',   color: '#4f8cff' },
    { id: 'scene',      name: '场景',   color: '#22c55e' },
    { id: 'dialogue',   name: '对话',   color: '#eab308' },
    { id: 'conflict',   name: '冲突',   color: '#ef4444' },
    { id: 'twist',      name: '转折',   color: '#a855f7' },
    { id: 'foreshadow', name: '伏笔',   color: '#06b6d4' },
    { id: 'climax',     name: '高潮',   color: '#f97316' },
    { id: 'ending',     name: '结局',   color: '#ec4899' },
    { id: 'note',       name: '备注',   color: '#64748b' },
  ];
  const typeById = id => TYPES.find(t => t.id === id) || TYPES[0];

  const NOTE_COLORS = ['#fde047', '#93c5fd', '#86efac', '#f9a8d4', '#fdba74', '#c4b5fd', '#a5f3fc', '#fecaca'];

  /* ---------------- 示例项目 ---------------- */
  function sampleProject() {
    const now = new Date().toISOString();
    return {
      version: 1,
      meta: { title: '示例剧本：雨夜来信', author: '', updatedAt: now },
      timeline: {
        beats: [
          { id: 'b1', pos: 0, label: '第1天 08:00' },
          { id: 'b2', pos: 1, label: '第2天 09:00' },
          { id: 'b3', pos: 2, label: '第5天 14:00' },
          { id: 'b4', pos: 3, label: '第7天 23:00' },
          { id: 'b5', pos: 4, label: '第10天 06:00' },
          { id: 'b6', pos: 5, label: '第10天 18:00' },
        ],
        zoom: 1,
      },
      tracks: [
        { id: 't1', name: '主线 · 主角', color: '#4f8cff' },
        { id: 't2', name: '支线 · 同伴', color: '#22c55e' },
        { id: 't3', name: '支线 · 反派', color: '#ef4444' },
      ],
      blocks: [
        { id: 'k1', trackId: 't1', type: 'event',      title: '发现信件', html: '<p>主角在信箱里发现一封没有署名的信，约他今晚到老码头见面。</p>', start: 0.1, end: 0.75, color: '', note: '', tags: ['主角', '信件'] },
        { id: 'k2', trackId: 't2', type: 'event',      title: '同伴的预感', html: '<p>同伴看着天气，莫名感到不安，劝主角不要赴约。</p>', start: 0.3, end: 0.95, color: '', note: '', tags: ['同伴'] },
        { id: 'k3', trackId: 't3', type: 'foreshadow', title: '反派的部署', html: '<p>反派在暗处安排人手，准备今晚收网。他撑着一把旧雨伞。</p>', start: 0.45, end: 1.25, color: '', note: '伏笔：那把旧雨伞', tags: ['反派', '雨伞'] },
        { id: 'k4', trackId: 't1', type: 'conflict',   title: '雨中追逐', html: '<p>雨夜的老码头，主角与黑衣人展开追逐。</p>', start: 1.35, end: 2.2, color: '', note: '', tags: ['主角', '黑衣人'] },
        { id: 'k5', trackId: 't2', type: 'dialogue',   title: '电话求助', html: '<p>同伴拨通报警电话，信号却不断被干扰。</p>', start: 1.6, end: 2.1, color: '', note: '', tags: ['同伴'] },
        { id: 'k6', trackId: 't1', type: 'twist',      title: '真相大白', html: '<p>反派摘下兜帽——竟是主角失踪多年的哥哥。</p>', start: 2.9, end: 3.5, color: '', note: '', tags: ['主角', '反派', '哥哥'] },
        { id: 'k7', trackId: 't3', type: 'climax',     title: '天台对峙', html: '<p>天台对峙，枪响之前，主角放下了武器。</p>', start: 3.7, end: 4.4, color: '', note: '', tags: ['主角', '反派'] },
        { id: 'k8', trackId: 't2', type: 'ending',     title: '晨光', html: '<p>新的一天，三个人坐在海边看日出，旧雨伞被海水冲走。</p>', start: 4.7, end: 5.1, color: '', note: '', tags: ['主角', '同伴'] },
      ],
      links: [
        { id: 'l1', from: 'k1', to: 'k4', label: '赴约' },
        { id: 'l2', from: 'k3', to: 'k6', label: '揭晓' },
        { id: 'l3', from: 'k6', to: 'k7', label: '升级' },
      ],
      document: {
        html: '<h1>雨夜来信</h1><h3>示例剧本 · 第一幕</h3><p>这是一个示例文档。你可以在这里写完整的剧本正文，也可以把 Word / txt / md 文档直接插入进来。</p><blockquote>提示：使用上方工具栏可以对文字加粗、变色、标题、列表等，就像 Word 一样。</blockquote>',
      },
      notes: [
        { id: 'n1', x: 70, y: 70, w: 210, h: 150, color: '#fde047', z: 1, html: '<p>灵感：雨天 + 旧信 = 宿命感</p>' },
        { id: 'n2', x: 330, y: 150, w: 230, h: 170, color: '#93c5fd', z: 2, html: '<p>待补：结局的另一种可能 —— 主角选择不放下枪。</p>' },
      ],
    };
  }

  /* ---------------- 基础操作 ---------------- */
  function setProject(p) {
    state.project = normalize(p);
    emit('project', state.project);
  }

  function normalize(p) {
    const d = p || sampleProject();
    d.meta = d.meta || {};
    d.timeline = d.timeline || {};
    d.timeline.beats = Array.isArray(d.timeline.beats) ? d.timeline.beats : [];
    d.timeline.zoom = U.isNum(d.timeline.zoom) ? d.timeline.zoom : 1;
    d.tracks = Array.isArray(d.tracks) ? d.tracks : [];
    d.blocks = Array.isArray(d.blocks) ? d.blocks : [];
    d.links = Array.isArray(d.links) ? d.links : [];
    d.document = d.document || {};
    d.document.html = d.document.html || '';
    d.notes = Array.isArray(d.notes) ? d.notes : [];
    // 每条剧情线可单独调整“每道”的宽/高（横向=行高，纵向=列宽）
    d.tracks.forEach(t => {
      if (!U.isNum(t.laneH) || t.laneH < 30) t.laneH = 52;
      if (!U.isNum(t.laneW) || t.laneW < 100) t.laneW = 170;
    });
    d.blocks.forEach(b => { if (!Array.isArray(b.tags)) b.tags = []; });
    if (!d.timeline.beats.length) {
      d.timeline.beats = [
        { id: 'b1', pos: 0, label: '开始' },
        { id: 'b2', pos: 1, label: '结束' },
      ];
    }
    return d;
  }

  /* ---------------- 历史（撤销/重做） ---------------- */
  const snapshot = () => JSON.parse(JSON.stringify(state.project));

  function mutate(label, fn) {
    history.undo.push({ label, data: snapshot() });
    if (history.undo.length > history.max) history.undo.shift();
    history.redo.length = 0;
    fn(state.project);
    touch();
  }

  // 静默修改：不记入历史（如文档打字、便签内容），只触发变更与自动保存
  // opts.skipRefresh: true 表示不需要重绘时间轴（如便签/文档打字时）
  function mutateSilent(fn, opts) {
    fn(state.project);
    touch(Object.assign({ label: 'silent' }, opts));
  }

  function touch(opts) {
    state.project.meta.updatedAt = new Date().toISOString();
    emit('change', opts || { label: 'mutate' });
    scheduleSave();
  }

  function undo() {
    const e = history.undo.pop();
    if (!e) return;
    history.redo.push({ label: e.label, data: snapshot() });
    state.project = normalize(e.data);
    emit('change', { label: 'undo' });
    scheduleSave();
  }

  function redo() {
    const e = history.redo.pop();
    if (!e) return;
    history.undo.push({ label: e.label, data: snapshot() });
    state.project = normalize(e.data);
    emit('change', { label: 'redo' });
    scheduleSave();
  }

  const canUndo = () => history.undo.length > 0;
  const canRedo = () => history.redo.length > 0;

  /* ---------------- 选择 ---------------- */
  function select(sel) {
    state.selection = sel;
    emit('selection', sel);
  }

  function selectedBlock() {
    const s = state.selection;
    if (!s || s.type !== 'block') return null;
    return state.project.blocks.find(b => b.id === s.id) || null;
  }

  /* ---------------- 保存 / 加载 ---------------- */
  const scheduleSave = U.debounce(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state.project));
      emit('saved');
    } catch (e) {
      console.error('保存失败', e);
      U.toast('保存失败：' + e.message, 'err');
    }
  }, 400);

  const flushSave = () => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state.project));
      emit('saved');
      return true;
    } catch (e) {
      U.toast('保存失败：' + e.message, 'err');
      return false;
    }
  };

  function load() {
    let p = null;
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) p = JSON.parse(raw);
    } catch (e) { console.warn('读取本地存档失败，使用示例项目', e); }
    state.trackTag = null;
    state.focusTrack = null;
    state.layout = 'h';
    setProject(p || sampleProject());
  }

  function exportJSON() {
    return JSON.stringify(state.project, null, 2);
  }

  function importJSON(text) {
    const p = JSON.parse(text);
    if (!p || !Array.isArray(p.tracks) || !Array.isArray(p.blocks)) {
      throw new Error('不是有效的项目文件');
    }
    state.trackTag = null;
    mutate('导入项目', () => {
      Object.assign(state.project, normalize(p));
    });
  }

  /* ---------------- 便捷查询 ---------------- */
  const beats = () => state.project.timeline.beats;
  const tracks = () => state.project.tracks;
  const blocks = () => state.project.blocks;
  const links = () => state.project.links;

  function trackOf(trackId) {
    return state.project.tracks.find(t => t.id === trackId) || null;
  }
  function blockById(id) {
    return state.project.blocks.find(b => b.id === id) || null;
  }
  function beatById(id) {
    return state.project.timeline.beats.find(b => b.id === id) || null;
  }
  function linkById(id) {
    return state.project.links.find(l => l.id === id) || null;
  }

  function lastBeatPos() {
    const bs = beats();
    if (!bs.length) return 1;
    return Math.max(...bs.map(b => b.pos));
  }

  function maxBlockEnd() {
    const bs = blocks();
    if (!bs.length) return 0;
    return Math.max(...bs.map(b => b.end));
  }

  function timelineExtent() {
    return Math.max(lastBeatPos(), maxBlockEnd(), 1);
  }

  function sortedBlocks() {
    // 按时间排序，用于“顺序浏览”
    return blocks().slice().sort((a, b) => a.start - b.start || a.end - b.end);
  }

  /* ---------------- 标签 ---------------- */
  function blockHasTag(b, tag) {
    return !!tag && Array.isArray(b.tags) && b.tags.some(t => t.trim() === tag);
  }

  // 全部标签及其出现次数（按次数降序）
  function allTags() {
    const map = {};
    blocks().forEach(b => (b.tags || []).forEach(t => {
      const k = t.trim();
      if (k) map[k] = (map[k] || 0) + 1;
    }));
    return Object.keys(map)
      .sort((a, b) => map[b] - map[a] || a.localeCompare(b, 'zh'))
      .map(name => ({ name, count: map[name] }));
  }

  // 当前追踪标签过滤后的事件块
  function filteredBlocks() {
    const tag = state.trackTag;
    if (!tag) return blocks();
    return blocks().filter(b => blockHasTag(b, tag));
  }

  function setTrackTag(tag) {
    state.trackTag = tag || null;
    emit('change', {});
  }

  function setLayout(l) {
    state.layout = l === 'v' ? 'v' : 'h';
    emit('change', {});
  }

  /* ---------------- 类型 ---------------- */
  function blockColor(b) {
    if (b.color) return b.color;
    return typeById(b.type).color;
  }

  function init() {
    load();
  }

  return {
    state, TYPES, NOTE_COLORS, typeById,
    init, load, mutate, mutateSilent, touch,
    undo, redo, canUndo, canRedo,
    select, selectedBlock,
    save: flushSave, exportJSON, importJSON,
    beats, tracks, blocks, links,
    trackOf, blockById, beatById, linkById,
    lastBeatPos, maxBlockEnd, timelineExtent, sortedBlocks,
    blockColor,
    blockHasTag, allTags, filteredBlocks, setTrackTag,
    setLayout,
    on, emit,
  };
})();
