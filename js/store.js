/* ============================================================
   数据层 store.js
   - 数据模型（时间节点/轨道/事件块/连线/文档/便签）
   - localStorage 自动保存、JSON 导入导出
   - 撤销/重做（快照式历史栈）
   - 轻量事件总线 + 示例剧本
   ============================================================ */
'use strict';

window.Store = (function () {
  const LS_KEY = 'script-timeline-project-v1';   // 旧版单一项目（迁移用）
  const WS_KEY = 'script-timeline-workspace-v2'; // 新版工作区（多项目/文件夹/文件/标签）

  const state = {
    workspace: null,       // 工作区：{ projects:[...], activeProjectId, activeFileId }
    project: null,         // 当前打开的文件内容（兼容旧代码，始终等于工作区里的活动文件对象）
    selection: null,      // {type:'block'|'track'|'link'|'beat', id}
    blockSet: new Set(),  // 多选的事件块 id（Ctrl/Shift 点击加入）
    beatSet: new Set(),   // 多选的时间点 id
    playhead: null,       // 播放头位置（单位）
    focusTrack: null,     // 聚焦的轨道 id
    linkFrom: null,       // 连线模式的起点块 id
    orderMode: false,     // 顺序浏览模式
    trackTag: null,       // 标签追踪：只显示含该标签的事件块
    layout: 'h',          // 时间轴方向：h 横向 / v 纵向
    linkedMode: true,     // 兼容字段（旧：联动拖动开关）
    beatMode: 'ripple',   // 时间点拖动：ripple（默认，后点整体平移）| linked（旧联动）| independent
    multiSelectMode: false, // 多选开关：开启后普通点击即加入/移出事件块多选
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

  /* ---------------- 资料库模板 / 大纲类型 ---------------- */
  const LIB_TEMPLATES = {
    '': { name: '自由文本', icon: '📄', fields: [] },
    character: { name: '角色卡', icon: '👤', fields: [
      ['appearance', '外貌'], ['personality', '性格'], ['background', '背景'],
      ['goal', '目标'], ['motivation', '动机'], ['relationships', '关系'], ['arc', '弧光'],
    ] },
    place: { name: '地点卡', icon: '📍', fields: [
      ['geography', '地理'], ['population', '人口'], ['power', '势力'],
    ] },
    item: { name: '物品卡', icon: '📦', fields: [
      ['origin', '来历'], ['function', '作用'], ['foreshadow', '伏笔状态'],
    ] },
    setting: { name: '设定卡', icon: '🌍', fields: [
      ['overview', '概述'], ['rules', '规则 / 细节'],
    ] },
  };
  const LIB_STATUSES = ['草稿', '进行中', '已完成', '搁置'];

  const OUTLINE_TYPES = [
    { id: 'premise', name: '前提', icon: '⭐' },
    { id: 'act', name: '幕', icon: '🎬' },
    { id: 'chapter', name: '章节', icon: '📑' },
    { id: 'beat', name: '节拍', icon: '🎯' },
  ];
  const OUTLINE_COLORS = ['#4f8cff', '#22c55e', '#eab308', '#ef4444', '#a855f7', '#06b6d4', '#f97316', '#ec4899'];

  function defaultLibCategories() {
    return [
      ['世界设定', '🌍'], ['角色', '👤'], ['地点', '📍'], ['物品', '📦'],
      ['组织', '🏛️'], ['术语', '📖'], ['研究资料', '🔬'], ['灵感', '💡'],
    ].map(([name, icon]) => ({ id: U.uid('cat'), name, icon }));
  }

  function normalizeLibrary(lib) {
    if (!lib || typeof lib !== 'object') lib = {};
    lib.categories = Array.isArray(lib.categories) ? lib.categories : [];
    if (!lib.categories.length) lib.categories = defaultLibCategories();
    lib.categories.forEach(c => {
      c.id = c.id || U.uid('cat');
      c.name = c.name || '未命名分类';
      c.icon = c.icon || '📁';
    });
    lib.entries = Array.isArray(lib.entries) ? lib.entries : [];
    lib.entries.forEach(e => {
      e.id = e.id || U.uid('e');
      e.categoryId = e.categoryId || null;
      e.name = e.name || '未命名条目';
      e.template = LIB_TEMPLATES[e.template] ? e.template : '';
      e.fields = Array.isArray(e.fields) ? e.fields : [];
      e.html = e.html || '';
      e.tags = Array.isArray(e.tags) ? e.tags : [];
      e.refs = Array.isArray(e.refs) ? e.refs : [];
      e.status = e.status || '草稿';
      e.summary = e.summary || '';
      e.createdAt = e.createdAt || new Date().toISOString();
      e.updatedAt = e.updatedAt || new Date().toISOString();
    });
    return lib;
  }

  function normalizeOutline(ol) {
    if (!ol || typeof ol !== 'object') ol = {};
    ol.nodes = Array.isArray(ol.nodes) ? ol.nodes : [];
    ol.nodes.forEach(n => {
      n.id = n.id || U.uid('on');
      n.parent = n.parent || null;
      if (!OUTLINE_TYPES.some(t => t.id === n.type)) n.type = 'chapter';
      n.title = n.title || '未命名';
      n.summary = n.summary || '';
      n.note = n.note || '';
      n.color = n.color || '';
      n.sort = U.isNum(n.sort) ? n.sort : 0;
    });
    return ol;
  }

  /* ---------------- 密室逃脱引擎（escape engine）数据 ---------------- */
  // 文件对象上的 engine 字段决定当前文件由哪个“工具箱”接管：
  //   'timeline'（默认）→ 时间轴/大纲/资料库/文档/便签
  //   'escape'             → 密室逃脱：试玩 / 谜题设计 / 数据
  // 同一工作区、同一界面内共存，切换文件即切换引擎（类似 MATLAB 的 toolbox）。
  function normalizeEscape(es) {
    if (!es || typeof es !== 'object') es = {};
    es.version = 1;
    es.meta = Object.assign({ room: '', title: '未命名谜题', subtitle: '' }, es.meta || {});
    es.bg = es.bg || '书房';
    es.vars = (es.vars && typeof es.vars === 'object') ? es.vars : {};
    es.menus = Array.isArray(es.menus) ? es.menus : [];
    es.puzzle = es.puzzle || null;
    es.popup = es.popup || null;
    es.ending = es.ending || null;
    return es;
  }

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
        { id: 'k1', trackId: 't1', type: 'event',      title: '发现信件', html: '<p>主角在信箱里发现一封没有署名的信，约他今晚到老码头见面。</p>', start: 0.1, end: 0.75, color: '', note: '', tags: ['主角', '信件'], refs: ['e1', 'e5'] },
        { id: 'k2', trackId: 't2', type: 'event',      title: '同伴的预感', html: '<p>同伴看着天气，莫名感到不安，劝主角不要赴约。</p>', start: 0.3, end: 0.95, color: '', note: '', tags: ['同伴'], refs: ['e3'] },
        { id: 'k3', trackId: 't3', type: 'foreshadow', title: '反派的部署', html: '<p>反派在暗处安排人手，准备今晚收网。他撑着一把旧雨伞。</p>', start: 0.45, end: 1.25, color: '', note: '伏笔：那把旧雨伞', tags: ['反派', '雨伞'], refs: ['e2', 'e5'] },
        { id: 'k4', trackId: 't1', type: 'conflict',   title: '雨中追逐', html: '<p>雨夜的老码头，主角与黑衣人展开追逐。</p>', start: 1.35, end: 2.2, color: '', note: '', tags: ['主角', '黑衣人'], refs: ['e1', 'e4'] },
        { id: 'k5', trackId: 't2', type: 'dialogue',   title: '电话求助', html: '<p>同伴拨通报警电话，信号却不断被干扰。</p>', start: 1.6, end: 2.1, color: '', note: '', tags: ['同伴'], refs: ['e3'] },
        { id: 'k6', trackId: 't1', type: 'twist',      title: '真相大白', html: '<p>反派摘下兜帽——竟是主角失踪多年的哥哥。</p>', start: 2.9, end: 3.5, color: '', note: '', tags: ['主角', '反派', '哥哥'], refs: ['e1', 'e2'] },
        { id: 'k7', trackId: 't3', type: 'climax',     title: '天台对峙', html: '<p>天台对峙，枪响之前，主角放下了武器。</p>', start: 3.7, end: 4.4, color: '', note: '', tags: ['主角', '反派'], refs: ['e1', 'e2', 'e4'] },
        { id: 'k8', trackId: 't2', type: 'ending',     title: '晨光', html: '<p>新的一天，三个人坐在海边看日出，旧雨伞被海水冲走。</p>', start: 4.7, end: 5.1, color: '', note: '', tags: ['主角', '同伴'], refs: ['e1', 'e3', 'e5'] },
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
    d.timeline.dateMode = d.timeline.dateMode === 'calendar' ? 'calendar' : 'abstract';
    d.timeline.beatGroups = Array.isArray(d.timeline.beatGroups) ? d.timeline.beatGroups : [];
    d.timeline.beatGroups.forEach(g => {
      g.id = g.id || U.uid('bg');
      g.name = g.name || '分组';
      g.color = g.color || '#4f8cff';
      g.locked = !!g.locked;
    });
    d.timeline.beats.forEach(b => { b.date = b.date || ''; b.groupId = b.groupId || null; });
    d.tracks = Array.isArray(d.tracks) ? d.tracks : [];
    d.blocks = Array.isArray(d.blocks) ? d.blocks : [];
    d.links = Array.isArray(d.links) ? d.links : [];
    d.document = d.document || {};
    d.document.html = d.document.html || '';
    d.notes = Array.isArray(d.notes) ? d.notes : [];
    d.engine = d.engine === 'escape' ? 'escape' : 'timeline';
    d.escape = d.engine === 'escape' ? normalizeEscape(d.escape) : null;
    // 每条剧情线可单独调整“每道”的宽/高（横向=行高，纵向=列宽）
    d.tracks.forEach(t => {
      if (!U.isNum(t.laneH) || t.laneH < 30) t.laneH = 68;
      if (!U.isNum(t.laneW) || t.laneW < 100) t.laneW = 170;
      if (!U.isNum(t.timeScale) || t.timeScale <= 0) t.timeScale = 1;
    });
    d.blocks.forEach(b => {
      if (!Array.isArray(b.tags)) b.tags = [];
      if (!Array.isArray(b.refs)) b.refs = [];
      // 锚定时间点（旧数据迁移：就近挂到最近的时间节点）
      if (!b.beatId) {
        const bs = d.timeline.beats.slice().sort((x, y) => x.pos - y.pos);
        let best = bs[0] || null, bestD = Infinity;
        bs.forEach(be => {
          const dd = Math.abs(be.pos - (b.start || 0));
          if (dd < bestD) { bestD = dd; best = be; }
        });
        b.beatId = best ? best.id : null;
        b.offset = best ? (b.start || 0) - best.pos : 0;
      }
      if (!U.isNum(b.duration) || b.duration <= 0) {
        b.duration = Math.max(0.15, (b.end || 0) - (b.start || 0));
      }
    });
    // 居中对齐迁移（一次性）：旧数据 offset 表示「起点偏移」，转为「中点偏移」以保持位置不变
    if (d.anchorCenter !== true) {
      d.blocks.forEach(b => {
        if (U.isNum(b.offset) && U.isNum(b.duration)) b.offset += b.duration / 2;
      });
      d.anchorCenter = true;
    }
    if (!d.timeline.beats.length) {
      d.timeline.beats = [
        { id: 'b1', pos: 0, label: '开始' },
        { id: 'b2', pos: 1, label: '结束' },
      ];
    }
    ensureBeatGaps(d.timeline.beats);
    syncBeatPositions(d.timeline.beats);
    return d;
  }

  /* ---------------- 历史（撤销/重做） ---------------- */
  // 快照同时包含当前文件 + 当前项目下的资料库 / 大纲（都是项目级数据）
  const snapshot = () => JSON.parse(JSON.stringify({
    file: state.project,
    lib: activeProject() ? activeProject().library : null,
    outline: activeProject() ? activeProject().outline : null,
  }));

  // 应用历史快照：直接就地覆盖现有对象，保持与工作区数组的引用一致
  function applySnapshot(s) {
    if (!s) return;
    if (s.file) Object.assign(state.project, normalize(s.file));
    const ap = activeProject();
    if (ap && s.lib) ap.library = normalizeLibrary(s.lib);
    if (ap && s.outline) ap.outline = normalizeOutline(s.outline);
    if (state.project && state.project.meta) state.project.meta.updatedAt = new Date().toISOString();
  }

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

  // 资料库 / 大纲：项目级数据变更（记入撤销历史）
  function mutateLib(label, fn) {
    const ap = activeProject();
    if (!ap) return;
    history.undo.push({ label, data: snapshot() });
    if (history.undo.length > history.max) history.undo.shift();
    history.redo.length = 0;
    fn(ap.library, ap.outline);
    touch();
    emit('lib', {});
  }

  // 资料库 / 大纲：静默变更（打字类，不记历史）
  function mutateLibSilent(fn, opts) {
    const ap = activeProject();
    if (!ap) return;
    fn(ap.library, ap.outline);
    touch(Object.assign({ label: 'lib-silent' }, opts));
    emit('lib', Object.assign({ silent: true }, opts));
  }

  function touch(opts) {
    const now = new Date().toISOString();
    state.project.meta.updatedAt = now;
    const ap = activeProject();
    if (ap) {
      ap.updatedAt = now;
      if (state.workspace) state.workspace.meta.updatedAt = now;
    }
    emit('change', opts || { label: 'mutate' });
    scheduleSave();
  }

  function undo() {
    const e = history.undo.pop();
    if (!e) return;
    history.redo.push({ label: e.label, data: snapshot() });
    applySnapshot(e.data);
    emit('change', { label: 'undo' });
    emit('lib', {});
    scheduleSave();
  }

  function redo() {
    const e = history.redo.pop();
    if (!e) return;
    history.undo.push({ label: e.label, data: snapshot() });
    applySnapshot(e.data);
    emit('change', { label: 'redo' });
    emit('lib', {});
    scheduleSave();
  }

  const canUndo = () => history.undo.length > 0;
  const canRedo = () => history.redo.length > 0;

  /* ---------------- 选择（支持 Ctrl/Shift 多选事件块 / 时间点） ---------------- */
  function select(sel, opts) {
    state.selection = sel;
    if (sel && sel.type === 'block') {
      if (opts && opts.additive) {
        // Ctrl/Shift 点击或「多选」开关开启：切换该块是否加入多选集合
        if (state.blockSet.has(sel.id)) {
          state.blockSet.delete(sel.id);
          const remaining = Array.from(state.blockSet);
          state.selection = remaining.length
            ? { type: 'block', id: remaining[remaining.length - 1] }
            : null;
        } else {
          state.blockSet.add(sel.id);
          state.selection = sel;
        }
      } else if (opts && opts.keepSet) {
        state.blockSet.add(sel.id);
      } else {
        state.blockSet.clear();
        state.blockSet.add(sel.id);
      }
    } else if (sel && sel.type === 'beat') {
      if (opts && opts.additive) {
        if (state.beatSet.has(sel.id)) {
          state.beatSet.delete(sel.id);
          const remaining = Array.from(state.beatSet);
          state.selection = remaining.length
            ? { type: 'beat', id: remaining[remaining.length - 1] }
            : null;
        } else {
          state.beatSet.add(sel.id);
          state.selection = sel;
        }
      } else if (opts && opts.keepSet) {
        state.beatSet.add(sel.id);
      } else {
        state.beatSet.clear();
        state.beatSet.add(sel.id);
      }
    } else {
      // 选中轨道/连线/取消选择时，退出事件块与时间点多选
      if (!sel || (sel.type !== 'block' && sel.type !== 'beat')) {
        state.blockSet.clear();
        state.beatSet.clear();
      }
    }
    emit('selection', sel);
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
    const p = state.project;
    if (!p) return [];
    return selectedBlockIds().map(id => p.blocks.find(b => b.id === id)).filter(Boolean);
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
    const p = state.project;
    if (!p) return [];
    const map = {};
    p.timeline.beats.forEach(b => { map[b.id] = b; });
    return selectedBeatIds().map(id => map[id]).filter(Boolean);
  }

  function selectedBlock() {
    const s = state.selection;
    if (!s || s.type !== 'block') return null;
    return state.project.blocks.find(b => b.id === s.id) || null;
  }

  /* ---------------- 工作区：多项目 / 文件夹 / 文件 ---------------- */
  const PROJECT_COLORS = ['#4f8cff', '#22c55e', '#ef4444', '#eab308', '#a855f7', '#06b6d4', '#f97316', '#ec4899'];

  function emptyFile(name) {
    const n = name || '新剧本';
    return {
      id: U.uid('f'), name: n, folderId: null, tags: [],
      meta: { title: n, author: '', updatedAt: new Date().toISOString() },
      timeline: {
        beats: [
          { id: U.uid('b'), pos: 0, label: '开始' },
          { id: U.uid('b'), pos: 1, label: '结束' },
        ],
        zoom: 1,
      },
      tracks: [], blocks: [], links: [],
      document: { html: '' },
      notes: [],
      engine: 'timeline',
      escape: null,
    };
  }

  function sampleWorkspace() {
    const f1 = sampleProject();
    f1.id = 'f1';
    f1.name = '示例剧本：雨夜来信';
    f1.folderId = null;
    f1.tags = ['主剧本'];
    const f2 = emptyFile('备选结局');
    f2.folderId = 'fd1';
    const lib = {
      categories: defaultLibCategories(),
      entries: [
        {
          id: 'e1', categoryId: null, name: '沈砚（主角）', template: 'character', status: '进行中',
          summary: '收到旧信、被迫面对十年前旧案的主角。',
          tags: ['主角'], refs: [],
          fields: [
            { id: 'appearance', label: '外貌', value: '清瘦，总穿一件旧风衣，眼睛很亮。' },
            { id: 'personality', label: '性格', value: '谨慎、重情，习惯把话藏在心里。' },
            { id: 'background', label: '背景', value: '十年前哥哥失踪后，独自撑起家里的旧书店。' },
            { id: 'goal', label: '目标', value: '查明哥哥失踪的真相。' },
            { id: 'motivation', label: '动机', value: '一封没有署名的信。' },
            { id: 'relationships', label: '关系', value: '哥哥（反派）、小雨（同伴）。' },
            { id: 'arc', label: '弧光', value: '从逃避到直面旧案。' },
          ],
          html: '<p>主线视角角色。</p>',
        },
        {
          id: 'e2', categoryId: null, name: '阿诚（反派 / 哥哥）', template: 'character', status: '进行中',
          summary: '失踪十年的哥哥，也是雨夜布局的黑衣人。',
          tags: ['反派'], refs: [],
          fields: [
            { id: 'appearance', label: '外貌', value: '兜帽下的脸与主角有七分相似。' },
            { id: 'personality', label: '性格', value: '隐忍、偏执。' },
            { id: 'background', label: '背景', value: '十年前为保护弟弟而失踪。' },
            { id: 'goal', label: '目标', value: '独自了结旧案。' },
            { id: 'motivation', label: '动机', value: '不想连累家人。' },
            { id: 'relationships', label: '关系', value: '主角的哥哥。' },
            { id: 'arc', label: '弧光', value: '从隐瞒到和解。' },
          ],
          html: '',
        },
        {
          id: 'e3', categoryId: null, name: '小雨（同伴）', template: 'character', status: '草稿',
          summary: '主角的搭档，负责吐槽与在关键时刻拨电话。',
          tags: ['同伴'], refs: [],
          fields: [
            { id: 'appearance', label: '外貌', value: '戴圆框眼镜。' },
            { id: 'personality', label: '性格', value: '乐观、机灵。' },
          ],
          html: '',
        },
        {
          id: 'e4', categoryId: null, name: '老码头', template: 'place', status: '已完成',
          summary: '雨夜追逐与对峙的发生地。',
          tags: ['地点'], refs: [],
          fields: [
            { id: 'geography', label: '地理', value: '废弃渔港，集装箱与旧仓库。' },
            { id: 'population', label: '人口', value: '夜间几乎无人。' },
            { id: 'power', label: '势力', value: '黑衣人的临时据点。' },
          ],
          html: '<p>雨夜的老码头。</p>',
        },
        {
          id: 'e5', categoryId: null, name: '旧雨伞', template: 'item', status: '进行中',
          summary: '贯穿全剧的伏笔物品，结尾被海水冲走。',
          tags: ['雨伞', '伏笔'], refs: [],
          fields: [
            { id: 'origin', label: '来历', value: '主角与哥哥小时候共用的一把伞。' },
            { id: 'function', label: '作用', value: '身份信物，暗示黑衣人身份。' },
            { id: 'foreshadow', label: '伏笔状态', value: '已回收（结尾冲走 = 和解）。' },
          ],
          html: '',
        },
        {
          id: 'e6', categoryId: null, name: '雨夜之城', template: 'setting', status: '草稿',
          summary: '故事发生的城市，常年多雨。',
          tags: ['世界观'], refs: [],
          fields: [
            { id: 'overview', label: '概述', value: '南方多雨的港口城市。' },
            { id: 'rules', label: '规则 / 细节', value: '雨声贯穿全片。' },
          ],
          html: '',
        },
      ],
    };
    lib.entries.forEach(e => {
      const cat = lib.categories.find(c => c.name === ({ e1: '角色', e2: '角色', e3: '角色', e4: '地点', e5: '物品', e6: '世界设定' })[e.id]);
      if (cat) e.categoryId = cat.id;
    });
    const outline = {
      nodes: [
        { id: 'o1', parent: null, type: 'premise', title: '前提：旧信重来', summary: '一封无名的信，把十年前未解的旧案重新拉回主角的生活。', color: '', sort: 0 },
        { id: 'o2', parent: 'o1', type: 'act', title: '第一幕 · 来信', summary: '主角收到信，决定赴约。', color: '#4f8cff', sort: 0 },
        { id: 'o3', parent: 'o2', type: 'chapter', title: '发现信件', summary: '信箱里的匿名信，约定今晚老码头见。', color: '', sort: 0 },
        { id: 'o4', parent: 'o2', type: 'chapter', title: '赴约前夜', summary: '同伴劝阻，反派开始部署。', color: '', sort: 1 },
        { id: 'o5', parent: 'o1', type: 'act', title: '第二幕 · 雨夜', summary: '追逐、求助与对峙。', color: '#ef4444', sort: 1 },
        { id: 'o6', parent: 'o5', type: 'chapter', title: '码头追逐', summary: '雨夜老码头，主角与黑衣人追逐。', color: '', sort: 0 },
        { id: 'o7', parent: 'o5', type: 'chapter', title: '天台对峙', summary: '真相大白，放下武器。', color: '', sort: 1 },
        { id: 'o8', parent: 'o6', type: 'beat', title: '电话求助', summary: '同伴报警，信号被干扰。', color: '', sort: 0 },
      ],
    };
    return {
      version: 2,
      meta: { updatedAt: new Date().toISOString() },
      projects: [{
        id: 'p1', name: '示例项目', color: '#4f8cff',
        folders: [{ id: 'fd1', name: '旧稿', parent: null }],
        files: [f1, f2],
        library: lib,
        outline,
      }],
      activeProjectId: 'p1',
      activeFileId: 'f1',
    };
  }

  function normalizeWorkspace(ws) {
    const w = ws || sampleWorkspace();
    w.meta = w.meta || {};
    w.projects = Array.isArray(w.projects) ? w.projects : [];
    if (!w.projects.length) {
      w.projects.push({ id: 'p1', name: '我的项目', color: PROJECT_COLORS[0], folders: [], files: [emptyFile('新剧本')], library: normalizeLibrary(), outline: normalizeOutline() });
    }
    w.projects.forEach(p => {
      p.id = p.id || U.uid('p');
      p.name = p.name || '未命名项目';
      p.color = p.color || PROJECT_COLORS[0];
      p.folders = Array.isArray(p.folders) ? p.folders : [];
      p.files = Array.isArray(p.files) ? p.files : [];
      p.library = normalizeLibrary(p.library);
      p.outline = normalizeOutline(p.outline);
      p.files.forEach(f => {
        f.id = f.id || U.uid('f');
        f.name = f.name || '未命名文件';
        f.folderId = f.folderId || null;
        f.tags = Array.isArray(f.tags) ? f.tags : [];
        // 只在显式声明 escape 时接管；缺失/其它值一律走时间轴引擎（不修改原数据）
        if (f.engine === 'escape') f.escape = normalizeEscape(f.escape);
        else if ('escape' in f) f.escape = null;
      });
      if (!p.files.length) p.files.push(emptyFile('新剧本'));
    });
    if (!w.activeProjectId || !w.projects.some(x => x.id === w.activeProjectId)) w.activeProjectId = w.projects[0].id;
    const ap = w.projects.find(x => x.id === w.activeProjectId);
    if (!w.activeFileId || !ap.files.some(x => x.id === w.activeFileId)) w.activeFileId = ap.files[0].id;
    return w;
  }

  // 设置整个工作区，并把当前活动文件挂到 state.project（与旧代码共用）
  function setWorkspace(ws) {
    state.workspace = normalizeWorkspace(ws);
    const ap = state.workspace.projects.find(x => x.id === state.workspace.activeProjectId) || state.workspace.projects[0];
    const file = ap.files.find(x => x.id === state.workspace.activeFileId) || ap.files[0];
    state.workspace.activeProjectId = ap.id;
    state.workspace.activeFileId = file.id;
    history.undo.length = 0;
    history.redo.length = 0;
    setProject(file);
    resetSessionBaseline();
    emit('workspace', state.workspace);
  }

  function activeProject() {
    if (!state.workspace) return null;
    return state.workspace.projects.find(x => x.id === state.workspace.activeProjectId) || state.workspace.projects[0] || null;
  }

  const activeFile = () => state.project;
  const engineOf = f => (f && f.engine === 'escape') ? 'escape' : 'timeline';

  // 切换到某个文件（state.project 将指向该文件对象）
  function setActiveFile(fileId, projectId) {
    const ws = state.workspace;
    let ap = projectId ? ws.projects.find(x => x.id === projectId) : activeProject();
    if (!ap) ap = ws.projects[0];
    let file = ap.files.find(f => f.id === fileId) || ap.files[0];
    ws.activeProjectId = ap.id;
    ws.activeFileId = file.id;
    history.undo.length = 0;
    history.redo.length = 0;
    state.trackTag = null;
    state.focusTrack = null;
    state.playhead = null;
    state.selection = null;
    setProject(file);
    if (session.projectId !== ap.id) resetSessionBaseline();
    emit('workspace', ws);
  }

  const wsTouch = () => { scheduleSave(); emit('workspace', state.workspace); };

  function createProject(name) {
    const p = {
      id: U.uid('p'),
      name: name || '新项目',
      color: PROJECT_COLORS[state.workspace.projects.length % PROJECT_COLORS.length],
      folders: [],
      files: [emptyFile('新剧本')],
      library: normalizeLibrary(),
      outline: normalizeOutline(),
    };
    state.workspace.projects.push(p);
    setActiveFile(p.files[0].id, p.id);
    wsTouch();
    return p;
  }

  function renameProject(id, name) {
    const p = state.workspace.projects.find(x => x.id === id);
    if (p && name && name.trim()) { p.name = name.trim(); wsTouch(); }
  }

  function deleteProject(id) {
    const ws = state.workspace;
    const i = ws.projects.findIndex(x => x.id === id);
    if (i < 0 || ws.projects.length <= 1) return;
    ws.projects.splice(i, 1);
    if (ws.activeProjectId === id) {
      setActiveFile(ws.projects[0].files[0].id, ws.projects[0].id);
    }
    wsTouch();
  }

  function createFolder(projectId, name, parent) {
    const p = projectId ? state.workspace.projects.find(x => x.id === projectId) : activeProject();
    if (!p) return null;
    const fd = { id: U.uid('fd'), name: name || '新文件夹', parent: parent || null };
    p.folders.push(fd);
    wsTouch();
    return fd;
  }

  function renameFolder(projectId, folderId, name) {
    const p = state.workspace.projects.find(x => x.id === projectId);
    const fd = p && p.folders.find(f => f.id === folderId);
    if (fd && name && name.trim()) { fd.name = name.trim(); wsTouch(); }
  }

  function deleteFolder(projectId, folderId) {
    const p = state.workspace.projects.find(x => x.id === projectId);
    if (!p) return;
    p.folders = p.folders.filter(f => f.id !== folderId);
    p.files.forEach(f => { if (f.folderId === folderId) f.folderId = null; });
    wsTouch();
  }

  function createFile(projectId, name, folderId) {
    const p = state.workspace.projects.find(x => x.id === projectId);
    if (!p) return null;
    const f = emptyFile(name);
    f.folderId = folderId || null;
    p.files.push(f);
    setActiveFile(f.id, p.id);
    wsTouch();
    return f;
  }

  // 新建一个「密室逃脱」引擎文件（同一工作区内与时间轴文件并列）
  function createEscapeFile(projectId, name, folderId, escapeData) {
    const p = state.workspace.projects.find(x => x.id === projectId);
    if (!p) return null;
    const f = emptyFile(name);
    f.folderId = folderId || null;
    f.engine = 'escape';
    f.escape = normalizeEscape(escapeData || { meta: { room: '', title: name || '未命名谜题' } });
    f.tags = ['谜题'];
    p.files.push(f);
    setActiveFile(f.id, p.id);
    wsTouch();
    return f;
  }

  function renameFile(fileId, name) {
    const f = state.workspace.projects.flatMap(p => p.files).find(x => x.id === fileId);
    if (f && name && name.trim()) { f.name = name.trim(); wsTouch(); }
  }

  function deleteFile(fileId) {
    const ws = state.workspace;
    const ap = activeProject();
    const i = ap.files.findIndex(f => f.id === fileId);
    if (i < 0) return;
    ap.files.splice(i, 1);
    if (ws.activeFileId === fileId) {
      if (!ap.files.length) ap.files.push(emptyFile('新剧本'));
      setActiveFile(ap.files[0].id, ap.id);
    }
    wsTouch();
  }

  function setFileTags(fileId, tags) {
    const f = state.workspace.projects.flatMap(p => p.files).find(x => x.id === fileId);
    if (f) { f.tags = Array.isArray(tags) ? tags.map(t => t.trim()).filter(Boolean) : []; wsTouch(); }
  }

  // 当前项目内所有“文件级标签”及其计数（用于项目面板）
  function allFileTags() {
    const ap = activeProject();
    if (!ap) return [];
    const map = {};
    ap.files.forEach(f => (f.tags || []).forEach(t => {
      const k = t.trim();
      if (k) map[k] = (map[k] || 0) + 1;
    }));
    return Object.keys(map)
      .sort((a, b) => map[b] - map[a] || a.localeCompare(b, 'zh'))
      .map(name => ({ name, count: map[name] }));
  }

  /* ---------------- 资料库（项目级） ---------------- */
  const library = () => activeProject() ? activeProject().library : null;
  const outline = () => activeProject() ? activeProject().outline : null;

  function libCategoryById(id) {
    const l = library();
    return l && l.categories.find(c => c.id === id) || null;
  }

  function libEntryById(id) {
    const l = library();
    return l && l.entries.find(e => e.id === id) || null;
  }

  // 条目所在的分类名（无分类显示「未分类」）
  function libEntryCategory(e) {
    if (!e || !e.categoryId) return { id: null, name: '未分类', icon: '🗂️' };
    const c = libCategoryById(e.categoryId);
    return c || { id: null, name: '未分类', icon: '🗂️' };
  }

  function createLibCategory(name, icon) {
    const l = library();
    if (!l) return null;
    let c = null;
    mutateLib('新建资料库分类', () => {
      c = { id: U.uid('cat'), name: name || '新分类', icon: icon || '📁' };
      l.categories.push(c);
    });
    return c;
  }

  function renameLibCategory(id, name) {
    const c = libCategoryById(id);
    if (c && name && name.trim()) mutateLib('重命名分类', () => { c.name = name.trim(); });
  }

  function deleteLibCategory(id) {
    const l = library();
    if (!l) return;
    mutateLib('删除资料库分类', () => {
      l.categories = l.categories.filter(c => c.id !== id);
      l.entries.forEach(e => { if (e.categoryId === id) e.categoryId = null; });
    });
  }

  function createLibEntry(categoryId, name) {
    const l = library();
    if (!l) return null;
    let e = null;
    mutateLib('新建资料库条目', () => {
      const now = new Date().toISOString();
      e = {
        id: U.uid('e'), categoryId: categoryId || null, name: name || '新条目',
        template: '', fields: [], html: '<p></p>', tags: [], refs: [],
        status: '草稿', summary: '', createdAt: now, updatedAt: now,
      };
      l.entries.push(e);
    });
    return e;
  }

  function deleteLibEntry(id) {
    const l = library();
    if (!l) return;
    mutateLib('删除资料库条目', () => {
      const i = l.entries.findIndex(e => e.id === id);
      if (i < 0) return;
      l.entries.splice(i, 1);
      // 清理其它条目 / 事件块对该条目的引用
      l.entries.forEach(e => { e.refs = (e.refs || []).filter(r => r !== id); });
      state.workspace.projects.forEach(p => p.files.forEach(f => {
        (f.blocks || []).forEach(b => { b.refs = (b.refs || []).filter(r => r !== id); });
      }));
    });
  }

  // 切换条目模板：合并预设字段，保留自定义字段
  function setLibEntryTemplate(id, template) {
    const e = libEntryById(id);
    if (!e) return;
    mutateLib('切换条目模板', () => {
      e.template = LIB_TEMPLATES[template] ? template : '';
      const preset = LIB_TEMPLATES[e.template] || LIB_TEMPLATES[''];
      const known = new Set(Object.values(LIB_TEMPLATES).flatMap(t => t.fields.map(f => f[0])));
      const keep = new Set(preset.fields.map(f => f[0]));
      // 移除旧模板预设字段（保留自定义字段）
      e.fields = (e.fields || []).filter(f => !known.has(f.id) || keep.has(f.id));
      // 补充新模板缺失字段
      const have = new Set(e.fields.map(f => f.id));
      preset.fields.forEach(([fid, label]) => {
        if (!have.has(fid)) e.fields.push({ id: fid, label, value: '' });
      });
    });
  }

  function moveLibEntry(id, categoryId) {
    const e = libEntryById(id);
    if (e) mutateLib('移动条目', () => { e.categoryId = categoryId || null; });
  }

  /* ---------------- 大纲（项目级） ---------------- */
  function outlineNodeById(id) {
    const o = outline();
    return o && o.nodes.find(n => n.id === id) || null;
  }

  function outlineChildren(parentId) {
    const o = outline();
    if (!o) return [];
    return o.nodes.filter(n => (n.parent || null) === (parentId || null))
      .sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.id.localeCompare(b.id));
  }

  function outlineTop() {
    return outlineChildren(null);
  }

  function outlineTypeById(id) {
    return OUTLINE_TYPES.find(t => t.id === id) || OUTLINE_TYPES[2];
  }

  // 节点可用的子节点类型（幕→章节→节拍，节拍可再细分）
  function outlineChildTypes(typeId) {
    const i = OUTLINE_TYPES.findIndex(t => t.id === typeId);
    if (i < 0) return ['chapter'];
    return [OUTLINE_TYPES[Math.min(i + 1, OUTLINE_TYPES.length - 1)].id];
  }

  function outlineEffectiveColor(n) {
    let cur = n;
    const seen = new Set();
    while (cur) {
      if (seen.has(cur.id)) break;
      seen.add(cur.id);
      if (cur.color) return cur.color;
      cur = cur.parent ? outlineNodeById(cur.parent) : null;
    }
    return OUTLINE_COLORS[0];
  }

  function outlineNextSort(parentId) {
    const kids = outlineChildren(parentId);
    return kids.length ? Math.max(...kids.map(k => k.sort || 0)) + 1 : 0;
  }

  function createOutlineNode(parentId, type, title) {
    const o = outline();
    if (!o) return null;
    let n = null;
    mutateLib('新建大纲节点', () => {
      n = {
        id: U.uid('on'), parent: parentId || null,
        type: type || (parentId ? outlineChildTypes(outlineNodeById(parentId).type)[0] : 'premise'),
        title: title || '未命名',
        summary: '', color: '', sort: outlineNextSort(parentId || null),
      };
      o.nodes.push(n);
    });
    return n;
  }

  function deleteOutlineNode(id) {
    const o = outline();
    if (!o) return;
    mutateLib('删除大纲节点', () => {
      const drop = new Set([id]);
      let changed = true;
      while (changed) {
        changed = false;
        o.nodes.forEach(n => { if (!drop.has(n.id) && n.parent && drop.has(n.parent)) { drop.add(n.id); changed = true; } });
      }
      o.nodes = o.nodes.filter(n => !drop.has(n.id));
    });
  }

  // 移动节点：pos = 'before' | 'after' | 'inside'，target 为目标节点 id
  function moveOutlineNode(id, targetId, pos) {
    const o = outline();
    const n = outlineNodeById(id);
    const t = outlineNodeById(targetId);
    if (!o || !n || !t || n.id === t.id) return;
    mutateLib('移动大纲节点', () => {
      const tType = OUTLINE_TYPES.findIndex(x => x.id === t.type);
      const nType = OUTLINE_TYPES.findIndex(x => x.id === n.type);
      if (pos === 'inside') {
        // 目标必须是更上层，且不能形成环
        if (tType >= nType) return;
        let anc = t;
        const seen = new Set([id]);
        while (anc) {
          if (anc.id === id) return;
          if (seen.has(anc.id)) return;
          seen.add(anc.id);
          anc = anc.parent ? outlineNodeById(anc.parent) : null;
        }
        n.parent = t.id;
        n.sort = outlineNextSort(t.id);
      } else {
        // before / after：与目标成为兄弟（目标类型不同则改为目标父级下）
        const parentId = (tType > nType) ? t.id : t.parent;
        const siblings = outlineChildren(parentId);
        const sibs = siblings.filter(s => s.id !== id);
        const ti = sibs.findIndex(s => s.id === t.id);
        if (ti < 0) return;
        const at = pos === 'before' ? ti : ti + 1;
        n.parent = parentId;
        sibs.splice(at, 0, n);
        sibs.forEach((s, i) => { s.sort = i; });
      }
    });
  }

  // 设置大纲节点颜色（含其后代清色，保证按幕着色直观）
  function setOutlineColor(id, color) {
    const o = outline();
    const n = outlineNodeById(id);
    if (!o || !n) return;
    mutateLib('设置大纲幕色', () => {
      n.color = color;
      const walk = pid => outlineChildren(pid).forEach(k => { k.color = ''; walk(k.id); });
      walk(id);
    });
  }

  /* ---------------- 保存 / 加载 ---------------- */
  const scheduleSave = U.debounce(() => {
    try {
      localStorage.setItem(WS_KEY, JSON.stringify(state.workspace));
      emit('saved');
    } catch (e) {
      console.error('保存失败', e);
      U.toast('保存失败：' + e.message, 'err');
    }
  }, 400);

  const flushSave = () => {
    try {
      localStorage.setItem(WS_KEY, JSON.stringify(state.workspace));
      emit('saved');
      return true;
    } catch (e) {
      U.toast('保存失败：' + e.message, 'err');
      return false;
    }
  };

  function load() {
    let ws = null;
    try {
      const raw = localStorage.getItem(WS_KEY);
      if (raw) ws = JSON.parse(raw);
    } catch (e) { console.warn('读取工作区失败，使用示例项目', e); }

    // 迁移旧版单一项目（v1）
    if (!ws) {
      try {
        const raw = localStorage.getItem(LS_KEY);
        if (raw) {
          const old = JSON.parse(raw);
          if (old && Array.isArray(old.tracks) && Array.isArray(old.blocks)) {
            const f = emptyFile((old.meta && old.meta.title) || '剧本');
            Object.assign(f, normalize(old));
            ws = {
              version: 2,
              meta: { updatedAt: new Date().toISOString() },
              projects: [{
                id: 'p1',
                name: (old.meta && old.meta.title) || '我的项目',
                color: PROJECT_COLORS[0],
                folders: [],
                files: [f],
              }],
              activeProjectId: 'p1',
              activeFileId: f.id,
            };
          }
        }
      } catch (e) { console.warn('旧版数据迁移失败', e); }
    }

    state.trackTag = null;
    state.focusTrack = null;
    state.layout = 'h';
    setWorkspace(ws || sampleWorkspace());
  }

  // 导出当前文件（兼容旧格式，可再导入）
  const PROJECT_EXPORT_KEYS = new Set(['projectExport','version','id','name','color','folders','files','library','outline','updatedAt']);
  const FILE_EXPORT_KEYS = new Set(['version','id','name','folderId','tags','meta','timeline','tracks','blocks','links','document','notes','engine','escape','anchorCenter']);
  function copyExtensions(source, target, known) {
    Object.keys(source || {}).forEach(k => {
      if (!known.has(k) && k !== '__proto__' && k !== 'prototype' && k !== 'constructor') {
        target[k] = JSON.parse(JSON.stringify(source[k]));
      }
    });
    return target;
  }

  function exportJSON() {
    const f = activeFile();
    const obj = {
      version: 1,
      meta: f.meta,
      timeline: f.timeline,
      tracks: f.tracks,
      blocks: f.blocks,
      links: f.links,
      document: f.document,
      notes: f.notes,
      engine: f.engine || 'timeline',
      escape: f.escape || null,
    };
    return JSON.stringify(copyExtensions(f, obj, FILE_EXPORT_KEYS), null, 2);
  }

  // 导出整个工作区（多项目 + 全部内容）
  function exportWorkspaceJSON() {
    return JSON.stringify(state.workspace, null, 2);
  }

  // 导出整个项目（含文件夹/文件/资料库/大纲），可再导入
  function exportProjectJSON() {
    const ap = activeProject();
    if (!ap) return null;
    const obj = {
      projectExport: true,
      version: 2,
      name: ap.name,
      color: ap.color,
      folders: ap.folders,
      files: ap.files,
      library: ap.library,
      outline: ap.outline,
    };
    return JSON.stringify(copyExtensions(ap, obj, PROJECT_EXPORT_KEYS), null, 2);
  }

  // 导入项目文件：作为新项目加入工作区
  function importJSON(text) {
    let p;
    try { p = JSON.parse(text); } catch (e) { throw new Error('项目 JSON 无法解析：' + e.message); }
    if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('不是有效的项目文件');
    const source = JSON.parse(JSON.stringify(p));
    const candidate = JSON.parse(JSON.stringify(state.workspace));
    const index = candidate.projects.length;
    let proj;
    if (source.projectExport) {
      if ('files' in source && !Array.isArray(source.files)) throw new Error('项目 files 必须是数组');
      const name = source.name || '导入的项目';
      proj = { id: U.uid('p'), name, color: source.color || PROJECT_COLORS[index % PROJECT_COLORS.length],
        folders: Array.isArray(source.folders) ? source.folders : [],
        files: Array.isArray(source.files) ? source.files.map(f => {
          if (!f || typeof f !== 'object' || Array.isArray(f)) throw new Error('项目文件结构无效');
          return normalize(f);
        }) : [emptyFile(name)], library: normalizeLibrary(source.library), outline: normalizeOutline(source.outline) };
      copyExtensions(source, proj, PROJECT_EXPORT_KEYS);
      if (!proj.files.length) proj.files.push(emptyFile(name));
    } else {
      if (!Array.isArray(source.tracks) || !Array.isArray(source.blocks)) throw new Error('不是有效的项目文件');
      const name = (source.meta && source.meta.title) || '导入的项目';
      const f = emptyFile(name); Object.assign(f, normalize(source));
      proj = { id: U.uid('p'), name, color: PROJECT_COLORS[index % PROJECT_COLORS.length], folders: [], files: [f], library: normalizeLibrary(), outline: normalizeOutline() };
    }
    candidate.projects.push(proj);
    candidate.activeProjectId = proj.id;
    candidate.activeFileId = proj.files[0].id;
    let serialized;
    try { serialized = JSON.stringify(candidate); } catch (e) { throw new Error('项目导入预检失败：' + e.message); }
    try { localStorage.setItem(WS_KEY, serialized); }
    catch (e) { U.toast('导入失败：' + e.message, 'err'); throw new Error('项目导入保存失败：' + e.message); }
    setWorkspace(candidate);
    return proj;
  }

  // 导入整个工作区（替换）
  function validateWorkspaceImportShape(ws) {
    if (!ws || typeof ws !== 'object' || Array.isArray(ws) || !Array.isArray(ws.projects)) {
      throw new Error('不是有效的工作区文件');
    }
    if (!ws.projects.length) throw new Error('工作区至少需要一个项目');
    ws.projects.forEach((p, i) => {
      if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('项目 #' + (i + 1) + ' 结构无效');
      if ('files' in p && !Array.isArray(p.files)) throw new Error('项目 #' + (i + 1) + ' 的 files 必须是数组');
      (p.files || []).forEach((f, j) => {
        if (!f || typeof f !== 'object' || Array.isArray(f)) throw new Error('项目 #' + (i + 1) + ' 的文件 #' + (j + 1) + ' 结构无效');
      });
    });
  }

  // 只在副本上规范化；此阶段不触碰当前工作区、历史或存储。
  function prepareWorkspaceImport(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch (e) { throw new Error('工作区 JSON 无法解析：' + e.message); }
    validateWorkspaceImportShape(parsed);
    let candidate;
    try {
      candidate = normalizeWorkspace(JSON.parse(JSON.stringify(parsed)));
      validateWorkspaceImportShape(candidate);
      return { candidate, serialized: JSON.stringify(candidate) };
    } catch (e) {
      throw new Error('工作区预检失败：' + e.message);
    }
  }

  function importWorkspaceJSON(text) {
    const prepared = prepareWorkspaceImport(text);
    try {
      localStorage.setItem(WS_KEY, prepared.serialized);
    } catch (e) {
      U.toast('导入失败：' + e.message, 'err');
      throw new Error('工作区导入保存失败：' + e.message);
    }
    setWorkspace(prepared.candidate);
    return true;
  }

  /* ---------------- 本次编辑修改包（多人协作） ----------------
     记录「会话起点」快照；导出时把起点 → 当前的全部改动生成补丁包；
     对方导入后自动应用，并返回一份可读的总结（含冲突提示）。 */
  const session = { baseline: null, startAt: null, projectId: null };

  function resetSessionBaseline() {
    const ap = activeProject();
    if (!ap) return false;
    session.baseline = JSON.parse(JSON.stringify(ap));
    session.startAt = new Date().toISOString();
    session.projectId = ap.id;
    return true;
  }

  const sessionBaselineAt = () => session.startAt;

  function diffCollection(oldList, newList) {
    const oldMap = {}, newMap = {};
    (oldList || []).forEach(x => { if (x && x.id) oldMap[x.id] = x; });
    (newList || []).forEach(x => { if (x && x.id) newMap[x.id] = x; });
    const added = [], removed = [], modified = [];
    (newList || []).forEach(x => {
      if (!x || !x.id) return;
      const o = oldMap[x.id];
      if (!o) added.push(x);
      else if (JSON.stringify(x) !== JSON.stringify(o)) modified.push({ id: x.id, old: o, new: x });
    });
    (oldList || []).forEach(x => { if (x && x.id && !newMap[x.id]) removed.push(x); });
    return { added, removed, modified };
  }

  const diffHas = d => !!(d && ((d.added && d.added.length) || (d.removed && d.removed.length) || (d.modified && d.modified.length)));

  function cleanMeta(m) {
    return { title: (m && m.title) || '', author: (m && m.author) || '' };
  }

  function diffFile(bf, f) {
    const d = {
      beats: diffCollection((bf.timeline || {}).beats, (f.timeline || {}).beats),
      tracks: diffCollection(bf.tracks, f.tracks),
      blocks: diffCollection(bf.blocks, f.blocks),
      links: diffCollection(bf.links, f.links),
      notes: diffCollection(bf.notes, f.notes),
    };
    const out = { id: f.id, name: f.name };
    if (diffHas(d.beats)) out.beats = d.beats;
    if (diffHas(d.tracks)) out.tracks = d.tracks;
    if (diffHas(d.blocks)) out.blocks = d.blocks;
    if (diffHas(d.links)) out.links = d.links;
    if (diffHas(d.notes)) out.notes = d.notes;
    if (((bf.document || {}).html || '') !== ((f.document || {}).html || '')) {
      out.document = { old: (bf.document || {}).html || '', new: (f.document || {}).html || '' };
    }
    if (JSON.stringify(bf.escape || null) !== JSON.stringify(f.escape || null)) {
      out.escape = { old: JSON.stringify(bf.escape || null), new: JSON.stringify(f.escape || null) };
    }
    if (JSON.stringify(cleanMeta(bf.meta)) !== JSON.stringify(cleanMeta(f.meta))) {
      out.meta = { old: cleanMeta(bf.meta), new: cleanMeta(f.meta) };
    }
    return out;
  }

  function computeSessionDiff() {
    const ap = activeProject();
    const bl = session.baseline;
    if (!ap || !bl) return null;
    const files = {};
    const blFiles = {};
    (bl.files || []).forEach(f => { blFiles[f.id] = f; });
    (ap.files || []).forEach(f => {
      const bf = blFiles[f.id];
      if (!bf) {
        files[f.id] = { id: f.id, name: f.name, addedFile: true, full: JSON.parse(JSON.stringify(f)) };
        return;
      }
      const d = diffFile(bf, f);
      if (['beats', 'tracks', 'blocks', 'links', 'notes', 'document', 'escape', 'meta'].some(k => d[k])) files[f.id] = d;
    });
    (bl.files || []).forEach(bf => {
      if (!(ap.files || []).some(x => x.id === bf.id)) files[bf.id] = { id: bf.id, name: bf.name, removed: true };
    });
    const lib = {
      categories: diffCollection((bl.library || {}).categories, (ap.library || {}).categories),
      entries: diffCollection((bl.library || {}).entries, (ap.library || {}).entries),
    };
    const outline = { nodes: diffCollection((bl.outline || {}).nodes, (ap.outline || {}).nodes) };
    const pkg = {
      type: 'change-package',
      version: 1,
      exportedAt: new Date().toISOString(),
      baselineAt: session.startAt,
      source: { projectName: ap.name || '' },
      files,
    };
    if (diffHas(lib.categories) || diffHas(lib.entries)) pkg.library = lib;
    if (diffHas(outline.nodes)) pkg.outline = outline;
    return pkg;
  }

  function exportChangePackageJSON() {
    const pkg = computeSessionDiff();
    if (!pkg || !Object.keys(pkg.files).length && !pkg.library && !pkg.outline) return null;
    return JSON.stringify(pkg, null, 2);
  }

  function diffName(kind, obj) {
    if (!obj) return '';
    if (kind === 'beats') return obj.label || '';
    if (kind === 'tracks') return obj.name || '';
    if (kind === 'blocks') return obj.title || U.stripHtml(obj.html).slice(0, 12) || '未命名';
    if (kind === 'links') return obj.label || ('连线 ' + obj.id);
    if (kind === 'notes') return U.stripHtml(obj.html).slice(0, 12) || '便签';
    if (kind === 'categories') return obj.name || '';
    if (kind === 'entries') return obj.name || '';
    if (kind === 'nodes') return obj.title || '';
    return obj.id || '';
  }

  function applyDiff(col, diff, label, report) {
    if (!diff) return;
    (diff.added || []).forEach(x => {
      const ex = col.find(y => y.id === x.id);
      if (ex) {
        if (JSON.stringify(ex) !== JSON.stringify(x)) {
          report.conflicts.push('「' + label + '」ID 冲突，已用导入内容覆盖：' + diffName(label, x));
          col[col.indexOf(ex)] = JSON.parse(JSON.stringify(x));
        } else {
          report.skipped.push('「' + label + '」' + diffName(label, x) + '：目标已存在且相同，跳过');
        }
        return;
      }
      col.push(JSON.parse(JSON.stringify(x)));
      report.applied.push('新增' + label + '「' + diffName(label, x) + '」');
    });
    (diff.removed || []).forEach(x => {
      const i = col.findIndex(y => y.id === x.id);
      if (i >= 0) { col.splice(i, 1); report.applied.push('删除' + label + '「' + diffName(label, x) + '」'); }
      else report.skipped.push('删除' + label + '「' + diffName(label, x) + '」：目标中不存在，跳过');
    });
    (diff.modified || []).forEach(m => {
      const i = col.findIndex(y => y.id === m.id);
      if (i < 0) {
        col.push(JSON.parse(JSON.stringify(m.new)));
        report.applied.push('新增' + label + '「' + diffName(label, m.new) + '」（本机缺失，按新增应用）');
        return;
      }
      if (JSON.stringify(col[i]) !== JSON.stringify(m.old)) {
        report.conflicts.push('「' + label + '」本地内容与修改包基线不一致，已用导入内容覆盖：' + diffName(label, m.new));
      } else {
        report.applied.push('修改' + label + '「' + diffName(label, m.new) + '」');
      }
      col[i] = JSON.parse(JSON.stringify(m.new));
    });
  }

  function validateChangePackageEnvelope(pkg) {
    if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg) || pkg.type !== 'change-package') {
      throw new Error('不是有效的修改包文件');
    }
    if ('files' in pkg && (!pkg.files || typeof pkg.files !== 'object' || Array.isArray(pkg.files))) {
      throw new Error('修改包 files 必须是对象');
    }
    if ('library' in pkg && (!pkg.library || typeof pkg.library !== 'object' || Array.isArray(pkg.library))) {
      throw new Error('修改包 library 结构无效');
    }
    if ('outline' in pkg && (!pkg.outline || typeof pkg.outline !== 'object' || Array.isArray(pkg.outline))) {
      throw new Error('修改包 outline 结构无效');
    }
  }

  // 只在指定项目副本上执行应用逻辑；调用方负责事务提交。
  function applyChangePackageToProject(ap, pkg, report) {
    const fileKeys = { beats: '时间节点', tracks: '剧情线', blocks: '事件块', links: '连线', notes: '便签' };

    Object.keys(pkg.files || {}).forEach(fid => {
      const fd = pkg.files[fid];
      if (!fd) return;
      if (fd.removed) {
        const i = ap.files.findIndex(x => x.id === fid);
        if (i >= 0) { ap.files.splice(i, 1); report.applied.push('删除文件「' + (fd.name || fid) + '」'); }
        else report.skipped.push('未找到文件「' + (fd.name || fid) + '」，跳过删除');
        return;
      }
      if (fd.addedFile && fd.full) {
        if (ap.files.some(x => x.id === fid)) {
          report.conflicts.push('文件「' + fd.name + '」已存在，已按导入内容覆盖');
          const i = ap.files.findIndex(x => x.id === fid);
          ap.files[i] = JSON.parse(JSON.stringify(fd.full));
        } else {
          ap.files.push(JSON.parse(JSON.stringify(fd.full)));
          report.applied.push('新增文件「' + fd.name + '」');
          report.addedFiles.push(fid);
        }
        return;
      }
      let f = ap.files.find(x => x.id === fid);
      if (!f) {
        f = ap.files.find(x => x.name === fd.name);
        if (!f) { report.skipped.push('未找到文件「' + (fd.name || fid) + '」，该文件的修改已跳过'); return; }
        report.conflicts.push('文件「' + fd.name + '」本机 id 不同，已按文件名匹配后应用');
      }
      f.timeline = f.timeline || { beats: [], zoom: 1 };
      f.document = f.document || {};
      f.notes = f.notes || [];
      Object.keys(fileKeys).forEach(k => {
        const target = k === 'beats' ? f.timeline.beats : (f[k] || (f[k] = []));
        applyDiff(target, fd[k], fileKeys[k], report);
      });
      if (fd.document) {
        if ((f.document.html || '') !== fd.document.old) {
          report.conflicts.push('文档「' + (fd.name || fid) + '」本地内容与修改包基线不一致，已用导入内容覆盖');
        }
        f.document.html = fd.document.new;
        report.applied.push('更新文档「' + (fd.name || fid) + '」');
      }
      if (fd.escape) {
        const cur = JSON.stringify(f.escape || null);
        if (cur !== fd.escape.old) {
          report.conflicts.push('谜题「' + (fd.name || fid) + '」本地内容与修改包基线不一致，已用导入内容覆盖');
        }
        f.escape = normalizeEscape(JSON.parse(fd.escape.new));
        f.engine = 'escape';
        report.applied.push('更新谜题「' + (fd.name || fid) + '」');
      }
      if (fd.meta) f.meta = Object.assign({}, f.meta || {}, fd.meta.new);
    });

    if (pkg.library) {
      const lib = ap.library || (ap.library = { categories: [], entries: [] });
      if (pkg.library.categories) applyDiff(lib.categories, pkg.library.categories, '资料库分类', report);
      if (pkg.library.entries) applyDiff(lib.entries, pkg.library.entries, '资料库条目', report);
    }
    if (pkg.outline && pkg.outline.nodes) {
      const ol = ap.outline || (ap.outline = { nodes: [] });
      applyDiff(ol.nodes, pkg.outline.nodes, '大纲节点', report);
    }
    return report;
  }

  function applyChangePackage(pkg) {
    // 保留公开旧入口的兼容边界；严格包络校验只属于用户文本导入事务。
    if (!pkg || pkg.type !== 'change-package') throw new Error('不是有效的修改包文件');
    const ap = activeProject();
    if (!ap) throw new Error('当前没有可用的项目');
    const report = { applied: [], conflicts: [], skipped: [], addedFiles: [] };
    applyChangePackageToProject(ap, pkg, report);
    touch();
    emit('workspace', state.workspace);
    emit('lib', {});
    return report;
  }

  function applyChangePackageFromText(text) {
    let pkg;
    try { pkg = JSON.parse(text); } catch (e) { throw new Error('修改包 JSON 无法解析：' + e.message); }
    validateChangePackageEnvelope(pkg);
    const current = state.workspace;
    const candidate = JSON.parse(JSON.stringify(current));
    const ap = candidate.projects.find(x => x.id === candidate.activeProjectId) || candidate.projects[0];
    if (!ap) throw new Error('当前没有可用的项目');
    const report = { applied: [], conflicts: [], skipped: [], addedFiles: [] };
    applyChangePackageToProject(ap, pkg, report);
    // 与既有 touch 保持相同的元数据变化，但只写在隔离候选上。
    const now = new Date().toISOString();
    const candidateFile = ap.files.find(f => f.id === candidate.activeFileId) || ap.files[0];
    if (candidateFile && candidateFile.meta) candidateFile.meta.updatedAt = now;
    ap.updatedAt = now;
    candidate.meta = candidate.meta || {};
    candidate.meta.updatedAt = now;
    let serialized;
    try { serialized = JSON.stringify(candidate); }
    catch (e) { throw new Error('修改包预检失败：' + e.message); }
    try { localStorage.setItem(WS_KEY, serialized); }
    catch (e) {
      U.toast('导入失败：' + e.message, 'err');
      throw new Error('修改包导入保存失败：' + e.message);
    }
    // 持久化成功后只提交已完成的候选，不重放修改包业务判断。
    state.workspace = candidate;
    const committedProject = state.workspace.projects.find(x => x.id === state.workspace.activeProjectId) || state.workspace.projects[0];
    state.project = committedProject.files.find(f => f.id === state.workspace.activeFileId) || committedProject.files[0];
    emit('change', { label: 'change-package' });
    emit('workspace', state.workspace);
    emit('lib', {});
    return report;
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
    let max = 0;
    bs.forEach(b => {
      const t = trackOf(b.trackId);
      const scale = t && U.isNum(t.timeScale) ? t.timeScale : 1;
      max = Math.max(max, (b.end || 0) * scale);
    });
    return max;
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

  function setLinkedMode(v) {
    state.linkedMode = !!v;
    state.beatMode = v ? 'linked' : 'independent';
    emit('change', {});
  }

  function setBeatMode(mode) {
    state.beatMode = ['ripple', 'linked', 'independent'].includes(mode) ? mode : 'ripple';
    state.linkedMode = state.beatMode === 'linked';
    emit('change', {});
  }

  const nextBeatMode = () => {
    const order = ['ripple', 'linked', 'independent'];
    return order[(order.indexOf(state.beatMode) + 1) % order.length];
  };

  function cycleBeatMode() {
    setBeatMode(nextBeatMode());
  }

  function setMultiSelectMode(v) {
    state.multiSelectMode = !!v;
    if (!state.multiSelectMode && state.blockSet.size > 1) {
      // 关闭多选开关时只保留当前主选中块
      const keep = state.selection && state.selection.type === 'block' ? state.selection.id : null;
      state.blockSet.clear();
      if (keep) state.blockSet.add(keep);
    }
    emit('change', {});
  }

  /* ---------------- 事件块锚定时间点 ----------------
     每个事件块都「标注」到具体的时间节点（beatId）：
     - 块的 start = 锚点节点.pos + offset（offset 是相对该时间点的偏移，默认 0）；
     - 块的 end = start + duration；
     - 时间点移动 / 均分 / 增删后调用 resyncBlocks()，块自动定位到正确位置；
     - 拖动时间点（或它上面的块）＝整体移动，时间点永不跨越相邻节点。 */
  const MIN_GAP = 0.06;

  function sortedBeats() {
    return state.project.timeline.beats.slice().sort((a, b) => a.pos - b.pos);
  }

  // gap = 到下一个时间点的间隔（最后一点为 null）。旧档没有 gap 时由 pos 差推导。
  function ensureBeatGaps(beats) {
    beats.sort((a, b) => (a.pos || 0) - (b.pos || 0));
    beats.forEach((b, i) => {
      if (i < beats.length - 1) {
        if (!U.isNum(b.gap) || b.gap < MIN_GAP) b.gap = Math.max(MIN_GAP, beats[i + 1].pos - b.pos);
      } else {
        b.gap = null;
      }
    });
  }

  // pos 是派生值：pos[0]=0，pos[i+1]=pos[i]+gap[i]
  function syncBeatPositions(beats) {
    let p = 0;
    beats.forEach((b, i) => {
      b.pos = p;
      if (i < beats.length - 1) {
        if (!U.isNum(b.gap) || b.gap < MIN_GAP) b.gap = MIN_GAP;
        p += b.gap;
      }
    });
  }

  function beatGap(b, beatsList) {
    const bs = beatsList || state.project.timeline.beats;
    const sorted = bs.slice().sort((x, y) => x.pos - y.pos);
    const i = sorted.findIndex(x => x.id === b.id);
    if (i < 0 || i >= sorted.length - 1) return null;
    const g = sorted[i].gap;
    return U.isNum(g) && g >= MIN_GAP ? g : MIN_GAP;
  }

  function setBeatGap(beatId, gap) {
    const beats = state.project.timeline.beats;
    const sorted = sortedBeats();
    const i = sorted.findIndex(x => x.id === beatId);
    if (i < 0 || i >= sorted.length - 1) return false;
    sorted[i].gap = Math.max(MIN_GAP, U.isNum(gap) ? gap : MIN_GAP);
    syncBeatPositions(beats);
    resyncBlocks();
    return true;
  }

  // 块锚定的时间点对象（锚点失效时就近重挂）
  function blockAnchor(b) {
    const beats = sortedBeats();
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
  function resyncBlocks() {
    const p = state.project;
    const beats = sortedBeats();
    p.blocks.forEach(b => {
      const be = blockAnchor(b);
      if (!be) return;
      if (!U.isNum(b.duration) || b.duration <= 0) b.duration = Math.max(0.15, (b.end || 0) - (b.start || 0));
      const center = be.pos + (U.isNum(b.offset) ? b.offset : 0);
      b.start = center - b.duration / 2;
      b.end = center + b.duration / 2;
    });
  }

  // 移动某个时间节点。mode:
  //   ripple   —— 只改前一个 gap，本点及后面所有点整体平移（PR 波纹编辑）
  //   linked   —— 改前后两个 gap（roll），左右邻居保持不动（旧联动）
  //   independent —— 不动时间点
  function moveBeat(beatId, newPos, mode) {
    const beats = state.project.timeline.beats;
    const sorted = sortedBeats();
    const i = sorted.findIndex(x => x.id === beatId);
    if (i < 0) return false;
    const mode2 = mode || state.beatMode;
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
      const np = U.clamp(newPos, lo, hi);
      const d = np - sorted[i].pos;
      if (Math.abs(d) < 1e-9) return false;
      if (prev) prev.gap = Math.max(MIN_GAP, prev.gap + d);
      if (next) sorted[i].gap = Math.max(MIN_GAP, (U.isNum(sorted[i].gap) ? sorted[i].gap : next.pos - sorted[i].pos) - d);
    }
    syncBeatPositions(beats);
    resyncBlocks();
    return true;
  }

  // 把时间点及后面所有点整体平移 delta（不越过前一点）
  function rippleBeatBy(beatId, delta) {
    const sorted = sortedBeats();
    const i = sorted.findIndex(x => x.id === beatId);
    if (i < 0 || i === 0) return false;
    const prev = sorted[i - 1];
    const d = Math.max(delta, MIN_GAP - prev.gap);
    prev.gap += d;
    syncBeatPositions(state.project.timeline.beats);
    resyncBlocks();
    return true;
  }

  // 全局均分：所有 gap = 1
  function evenAllBeats() {
    const beats = state.project.timeline.beats;
    beats.forEach((b, i) => { b.gap = i < beats.length - 1 ? 1 : null; });
    syncBeatPositions(beats);
    resyncBlocks();
  }

  // 局部均分：只重写 [first..last] 内部的 gap，区间外完全不动
  function evenBeatRange(firstId, lastId) {
    const sorted = sortedBeats();
    let i = sorted.findIndex(x => x.id === firstId);
    let j = sorted.findIndex(x => x.id === lastId);
    if (i < 0 || j < 0 || j - i < 1) return false;
    const span = sorted[j].pos - sorted[i].pos;
    const n = j - i;
    for (let k = i; k < j; k++) sorted[k].gap = span / n;
    syncBeatPositions(state.project.timeline.beats);
    resyncBlocks();
    return true;
  }

  // 按权重比例重写 [first..last] 内部 gap（总长不变）
  function scaleBeatRange(firstId, lastId, weights) {
    const sorted = sortedBeats();
    let i = sorted.findIndex(x => x.id === firstId);
    let j = sorted.findIndex(x => x.id === lastId);
    if (i < 0 || j < 0 || j - i < 1) return false;
    const w = Array.isArray(weights) ? weights : [];
    if (w.length !== j - i || !w.length || w.reduce((s, x) => s + (U.isNum(x) ? x : 0), 0) <= 0) return false;
    const span = sorted[j].pos - sorted[i].pos;
    const total = w.reduce((s, x) => s + x, 0);
    let acc = 0, prevFrac = 0;
    for (let k = i; k < j; k++) {
      acc += w[k - i];
      const frac = acc / total;
      sorted[k].gap = Math.max(MIN_GAP, span * (frac - prevFrac));
      prevFrac = frac;
    }
    syncBeatPositions(state.project.timeline.beats);
    resyncBlocks();
    return true;
  }

  // 时间点分组容器：一组连续节点可整体平移 / 组内拉伸 / 锁定
  function createBeatGroup(name, color, beatIds) {
    const p = state.project;
    const sorted = sortedBeats();
    const ids = (beatIds || []).filter(id => sorted.some(b => b.id === id));
    if (ids.length < 2) return null;
    const g = { id: U.uid('bg'), name: name || '分组', color: color || '#4f8cff', locked: false };
    p.timeline.beatGroups.push(g);
    p.timeline.beats.forEach(b => { if (ids.includes(b.id)) b.groupId = g.id; });
    return g;
  }

  function removeBeatGroup(groupId) {
    const p = state.project;
    p.timeline.beatGroups = p.timeline.beatGroups.filter(g => g.id !== groupId);
    p.timeline.beats.forEach(b => { if (b.groupId === groupId) b.groupId = null; });
  }

  function setBeatGroupLock(groupId, locked) {
    const g = state.project.timeline.beatGroups.find(x => x.id === groupId);
    if (g) g.locked = !!locked;
  }

  function beatGroupOf(beat) {
    const p = state.project;
    if (!beat || !beat.groupId) return null;
    return p.timeline.beatGroups.find(g => g.id === beat.groupId) || null;
  }

  // 整体平移分组：修改分组前一个 gap，分组及后续节点整体 ripple
  function moveBeatGroup(groupId, delta) {
    const p = state.project;
    const g = p.timeline.beatGroups.find(x => x.id === groupId);
    if (!g || g.locked) return false;
    const sorted = sortedBeats();
    const members = sorted.filter(b => b.groupId === groupId);
    if (!members.length) return false;
    return rippleBeatBy(members[0].id, delta);
  }

  // 组内拉伸：只缩放组内 gap，组外不动
  function scaleBeatGroup(groupId, factor) {
    const p = state.project;
    const g = p.timeline.beatGroups.find(x => x.id === groupId);
    if (!g || g.locked) return false;
    const sorted = sortedBeats();
    const members = sorted.filter(b => b.groupId === groupId);
    if (members.length < 2) return false;
    const i = sorted.findIndex(b => b.id === members[0].id);
    const j = sorted.findIndex(b => b.id === members[members.length - 1].id);
    const oldSpan = sorted[j].pos - sorted[i].pos;
    const newSpan = Math.max((j - i) * MIN_GAP, oldSpan * factor);
    const scale = newSpan / oldSpan;
    for (let k = i; k < j; k++) sorted[k].gap *= scale;
    syncBeatPositions(p.timeline.beats);
    resyncBlocks();
    return true;
  }

  function setTrackTimeScale(trackId, scale) {
    const t = trackOf(trackId);
    if (!t) return;
    t.timeScale = U.clamp(scale, 0.1, 10);
    emit('change', {});
  }

  function setBeatDate(beatId, date) {
    const b = beatById(beatId);
    if (!b) return;
    b.date = String(date || '');
    emit('change', {});
  }

  function setTimelineDateMode(mode) {
    const p = state.project;
    p.timeline.dateMode = mode === 'calendar' ? 'calendar' : 'abstract';
    emit('change', {});
  }
  function setBlockSpan(b, start, end) {
    const dur = Math.max(0.05, end - start);
    const center = start + dur / 2;
    const beats = sortedBeats();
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
  function setBlockAnchor(b, beatId, offset) {
    const beats = sortedBeats();
    const be = beats.find(x => x.id === beatId) || beats[0];
    if (!be) return;
    b.beatId = be.id;
    b.offset = U.isNum(offset) ? offset : 0;
    if (!U.isNum(b.duration) || b.duration <= 0) b.duration = Math.max(0.15, (b.end || 0) - (b.start || 0));
    const center = be.pos + b.offset;
    b.start = center - b.duration / 2;
    b.end = center + b.duration / 2;
  }

  // 块尾越过下一个时间点时，把下一个点 ripple 到块尾：尾对齐下一点头
  function rippleBlockTail(b) {
    let guard = 0;
    while (guard++ < 40) {
      const sorted = sortedBeats();
      const next = sorted.find(x => x.pos >= b.end - 1e-6);
      if (!next || Math.abs(next.pos - b.end) < 1e-6) break;
      if (next.pos > b.end) break;
      if (next.id === b.beatId) break;
      moveBeat(next.id, b.end, 'ripple');
    }
  }

  function setBlockSpanRipple(b, start, end) {
    setBlockSpan(b, start, end);
    rippleBlockTail(b);
  }

  function moveBlockToPlayhead(blockId) {
    const b = blockById(blockId);
    if (!b || state.playhead == null) return false;
    const dur = Math.max(0.05, b.end - b.start);
    setBlockSpanRipple(b, state.playhead, state.playhead + dur);
    return true;
  }

  /* ---------------- 全局检索（资料库 / 事件块 / 文档 / 便签） ---------------- */
  function searchProject(q) {
    q = (q || '').trim().toLowerCase();
    const res = { entries: [], blocks: [], documents: [], notes: [], escapes: [] };
    const ap = activeProject();
    if (!q || !ap) return res;

    const hit = (...vals) => vals.some(v => String(v == null ? '' : v).toLowerCase().includes(q));

    (ap.library.entries || []).forEach(e => {
      if (hit(e.name, e.summary, (e.tags || []).join(' '), (e.fields || []).map(f => f.label + ' ' + f.value).join(' '), U.stripHtml(e.html))) {
        res.entries.push(e);
      }
    });

    ap.files.forEach(f => {
      (f.blocks || []).forEach(b => {
        if (hit(b.title, U.stripHtml(b.html), (b.tags || []).join(' '), (b.note || ''))) {
          res.blocks.push({ file: f, block: b });
        }
      });
      if (f.document && hit(U.stripHtml(f.document.html))) res.documents.push({ file: f });
      if (f.escape && hit(f.name, f.escape.meta.title, f.escape.meta.room, JSON.stringify(f.escape))) res.escapes.push({ file: f });
      (f.notes || []).forEach(n => {
        if (hit(U.stripHtml(n.html))) res.notes.push({ file: f, note: n });
      });
    });
    return res;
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
    select, selectedBlock, isBlockSelected, selectedBlockIds, selectedBlocks,
    isBeatSelected, selectedBeatIds, selectedBeats,
    save: flushSave, exportJSON, importJSON,
    exportWorkspaceJSON, importWorkspaceJSON,
    workspace: () => state.workspace,
    activeProject, activeFile, engineOf, setActiveFile, setWorkspace,
    createProject, renameProject, deleteProject,
    createFolder, renameFolder, deleteFolder,
    createFile, createEscapeFile, renameFile, deleteFile, setFileTags, allFileTags,
    beats, tracks, blocks, links,
    trackOf, blockById, beatById, linkById,
    lastBeatPos, maxBlockEnd, timelineExtent, sortedBlocks,
    blockColor,
    blockHasTag, allTags, filteredBlocks, setTrackTag,
    setLayout, setLinkedMode, setBeatMode, cycleBeatMode, setMultiSelectMode,
    blockAnchor, resyncBlocks, moveBeat, rippleBeatBy, setBlockSpan, setBlockSpanRipple, moveBlockToPlayhead, setBlockAnchor,
    evenAllBeats, evenBeatRange, scaleBeatRange, setBeatGap, MIN_GAP,
    createBeatGroup, removeBeatGroup, setBeatGroupLock, beatGroupOf, moveBeatGroup, scaleBeatGroup,
    setTrackTimeScale, setBeatDate, setTimelineDateMode,
    LIB_TEMPLATES, LIB_STATUSES, OUTLINE_TYPES, OUTLINE_COLORS,
    library, outline, libCategoryById, libEntryById, libEntryCategory,
    createLibCategory, renameLibCategory, deleteLibCategory,
    createLibEntry, deleteLibEntry, setLibEntryTemplate, moveLibEntry,
    outlineNodeById, outlineChildren, outlineTop, outlineTypeById,
    outlineChildTypes, outlineEffectiveColor, outlineNextSort,
    createOutlineNode, deleteOutlineNode, moveOutlineNode, setOutlineColor,
    mutateLib, mutateLibSilent,
    exportProjectJSON, searchProject,
    normalizeEscape,
    resetSessionBaseline, sessionBaselineAt,
    exportChangePackageJSON, applyChangePackage, applyChangePackageFromText,
    on, emit,
  };
})();
