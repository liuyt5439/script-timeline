/* ============================================================
   数据层 store.js
   - 数据模型（时间节点/轨道/事件块/连线/文档/便签）
   - 自动保存、JSON 导入导出（持久化工作区由 WorkspaceRepository 适配）
   - 编辑事务（快照/恢复由本层提供，流程由 EditTransactions 协调）
   - 轻量事件总线 + 示例剧本
   ============================================================ */
'use strict';

window.Store = (function () {
  const Persistence = window.WorkspacePersistence;
  if (!Persistence) throw new Error('WorkspacePersistence must be loaded before Store');
  const RepositoryFactory = window.WorkspaceRepository;
  if (!RepositoryFactory) throw new Error('WorkspaceRepository must be loaded before Store');
  const Repository = RepositoryFactory.create(Persistence);
  const History = window.EditHistory;
  if (!History) throw new Error('EditHistory must be loaded before Store');
  const SnapshotFactory = window.EditSnapshots;
  if (!SnapshotFactory) throw new Error('EditSnapshots must be loaded before Store');
  const TransactionFactory = window.EditTransactions;
  if (!TransactionFactory) throw new Error('EditTransactions must be loaded before Store');
  const Events = window.EventBus;
  if (!Events) throw new Error('EventBus must be loaded before Store');
  const SessionFactory = window.EditorSession;
  if (!SessionFactory) throw new Error('EditorSession must be loaded before Store');
  const TimelineQueryFactory = window.TimelineQueries;
  if (!TimelineQueryFactory) throw new Error('TimelineQueries must be loaded before Store');
  const WorkspaceNavigationFactory = window.WorkspaceNavigation;
  if (!WorkspaceNavigationFactory) throw new Error('WorkspaceNavigation must be loaded before Store');
  const OutlineQueryFactory = window.OutlineQueries;
  if (!OutlineQueryFactory) throw new Error('OutlineQueries must be loaded before Store');
  const WorkspaceSaveFactory = window.WorkspaceSaveCoordinator;
  if (!WorkspaceSaveFactory) throw new Error('WorkspaceSaveCoordinator must be loaded before Store');
  const ProjectContentQueryFactory = window.ProjectContentQueries;
  if (!ProjectContentQueryFactory) throw new Error('ProjectContentQueries must be loaded before Store');

  const BeatEdits = window.TimelineEditModel;
  if (!BeatEdits) throw new Error('TimelineEditModel must be loaded before Store');
  const BeatCommandFactory = window.TimelineEditCommands;
  if (!BeatCommandFactory) throw new Error('TimelineEditCommands must be loaded before Store');

  const EntryEdits = window.LibraryEntryEditModel;
  if (!EntryEdits) throw new Error('LibraryEntryEditModel must be loaded before Store');
  const EntryCommandFactory = window.LibraryEntryEditCommands;
  if (!EntryCommandFactory) throw new Error('LibraryEntryEditCommands must be loaded before Store');

  const BlockEdits = window.BlockEditModel;
  const BlockCommandFactory = window.BlockEditCommands;
  if (!BlockEdits || !BlockCommandFactory) throw new Error('Block edit dependencies must be loaded before Store');

  const TrackEdits = window.TrackEditModel;
  const TrackCommandFactory = window.TrackEditCommands;
  if (!TrackEdits || !TrackCommandFactory) throw new Error('Track edit dependencies must be loaded before Store');

  const OutlineEdits = window.OutlineEditModel;
  const OutlineCommandFactory = window.OutlineEditCommands;
  if (!OutlineEdits || !OutlineCommandFactory) throw new Error('Outline edit dependencies must be loaded before Store');

  const state = Object.assign({
    workspace: null,       // 工作区：{ projects:[...], activeProjectId, activeFileId }
    project: null,         // 当前打开的文件内容（兼容旧代码，始终等于工作区里的活动文件对象）
  }, SessionFactory.createState());
  const session = { baseline: null, startAt: null, projectId: null };
  let loadProblem = null;
  const loadProtectionMessage = '原始存档加载失败，已暂停保存。请先导出原始存档，再导入有效的工作区恢复。';

  function workspaceLoadFailure() {
    return loadProblem && { source: loadProblem.source, message: loadProblem.message, hasRawText: typeof loadProblem.text === 'string' };
  }

  function exportFailedWorkspaceText() {
    if (!loadProblem || typeof loadProblem.text !== 'string') throw new Error('原始存档当前不可读取，请先恢复存储访问后重新打开');
    return loadProblem.text;
  }

  function assertWorkspaceWritable() {
    if (loadProblem) throw new Error(loadProtectionMessage);
  }

  const history = History.create(120);
  const events = Events.create();
  const on = events.on;
  const emit = events.emit;
  const editorSession = SessionFactory.create({ state, emit });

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
  const timelineQueries = TimelineQueryFactory.create({ state, isNum: U.isNum, typeById });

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
  const editSnapshots = SnapshotFactory.create({
    normalizeFile: normalize,
    normalizeLibrary,
    normalizeOutline,
    now: () => new Date().toISOString(),
  });
  const snapshot = () => editSnapshots.capture(state.project, activeProject());
  const applySnapshot = value => editSnapshots.restore(state.project, activeProject(), value);

  function mutate(label, fn) {
    transactions.run(label, () => fn(state.project));
  }

  // 静默修改：不记入历史（如文档打字、便签内容），只触发变更与自动保存
  // opts.skipRefresh: true 表示不需要重绘时间轴（如便签/文档打字时）
  function mutateSilent(fn, opts) {
    transactions.runSilent(() => fn(state.project), Object.assign({ label: 'silent' }, opts));
  }

  // 资料库 / 大纲：项目级数据变更（记入撤销历史）
  function mutateLib(label, fn) {
    const ap = activeProject();
    if (!ap) return;
    transactions.run(label, () => fn(ap.library, ap.outline));
    emit('lib', {});
  }

  // 资料库 / 大纲：静默变更（打字类，不记历史）
  function mutateLibSilent(fn, opts) {
    const ap = activeProject();
    if (!ap) return;
    transactions.runSilent(() => fn(ap.library, ap.outline), Object.assign({ label: 'lib-silent' }, opts));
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

  const transactions = TransactionFactory.create({
    history,
    capture: snapshot,
    restore: applySnapshot,
    captureRollback: data => {
      const project = activeProject();
      return {
        data,
        workspaceMeta: JSON.parse(JSON.stringify(state.workspace.meta)),
        hasProjectUpdatedAt: Object.prototype.hasOwnProperty.call(project, 'updatedAt'),
        projectUpdatedAt: project.updatedAt,
      };
    },
    rollback: before => {
      const project = activeProject();
      editSnapshots.restoreExact(state.project, project, before.data);
      state.workspace.meta = before.workspaceMeta;
      if (before.hasProjectUpdatedAt) project.updatedAt = before.projectUpdatedAt;
      else delete project.updatedAt;
    },
    commit: touch,
    replay: direction => {
      emit('change', { label: direction });
      emit('lib', {});
      scheduleSave();
    },
  });

  function undo() {
    transactions.undo();
  }

  function redo() {
    transactions.redo();
  }

  const canUndo = () => transactions.canUndo();
  const canRedo = () => transactions.canRedo();

  /* ---------------- 选择（支持 Ctrl/Shift 多选事件块 / 时间点） ---------------- */
  const select = editorSession.select;
  const selectedBlock = editorSession.selectedBlock;
  const isBlockSelected = editorSession.isBlockSelected;
  const selectedBlockIds = editorSession.selectedBlockIds;
  const selectedBlocks = editorSession.selectedBlocks;
  const isBeatSelected = editorSession.isBeatSelected;
  const selectedBeatIds = editorSession.selectedBeatIds;
  const selectedBeats = editorSession.selectedBeats;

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

  const workspaceNavigation = WorkspaceNavigationFactory.create({
    state,
    normalizeWorkspace,
    clearTransactions: transactions.clear,
    resetEditorSession: editorSession.resetForFileSwitch,
    prepareProject: normalize,
    setProject: file => { state.project = file; emit('project', file); },
    prepareSessionBaseline: project => JSON.parse(JSON.stringify(project)),
    resetSessionBaseline,
    getSessionProjectId: () => session.projectId,
    emit,
  });
  const workspace = workspaceNavigation.workspace;
  const activeProject = workspaceNavigation.activeProject;
  const activeFile = workspaceNavigation.activeFile;
  const engineOf = workspaceNavigation.engineOf;
  const setWorkspace = workspaceNavigation.setWorkspace;
  const setActiveFile = workspaceNavigation.setActiveFile;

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

  /* ---------------- 资料库（项目级） ---------------- */
  const projectContentQueries = ProjectContentQueryFactory.create({
    getActiveProject: activeProject,
    stripHtml: U.stripHtml,
  });
  const allFileTags = projectContentQueries.allFileTags;
  const library = projectContentQueries.library;
  const libCategoryById = projectContentQueries.categoryById;
  const libEntryById = projectContentQueries.entryById;
  const libEntryCategory = projectContentQueries.entryCategory;
  const searchProject = projectContentQueries.searchProject;
  const libraryEdits = EntryCommandFactory.create({
    model: EntryEdits, getLibrary: library, templates: LIB_TEMPLATES, uid: U.uid,
    mutate: mutateLib, mutateSilent: mutateLibSilent, feedback: U.toast,
  });
  const outlineQueries = OutlineQueryFactory.create({
    getActiveProject: activeProject,
    types: OUTLINE_TYPES,
    colors: OUTLINE_COLORS,
  });
  const outline = outlineQueries.outline;
  const outlineNodeById = outlineQueries.nodeById;
  const outlineChildren = outlineQueries.children;
  const outlineTop = outlineQueries.top;
  const outlineTypeById = outlineQueries.typeById;
  const outlineChildTypes = outlineQueries.childTypes;
  const outlineEffectiveColor = outlineQueries.effectiveColor;
  const outlineNextSort = outlineQueries.nextSort;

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
  function setLibEntryTemplate(id, template) { libraryEdits.setTemplate(id, template); }

  function moveLibEntry(id, categoryId) { libraryEdits.move(id, categoryId); }

  /* ---------------- 大纲（项目级） ---------------- */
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

  const outlineEdits = OutlineCommandFactory.create({ model: OutlineEdits, types: OUTLINE_TYPES, getOutline: outline, mutate: mutateLib, mutateSilent: mutateLibSilent });

  function moveOutlineNode(id, targetId, pos) { outlineEdits.move(id, targetId, pos); }

  function setOutlineColor(id, color) { outlineEdits.setColor(id, color); }

  /* ---------------- 保存 / 加载 ---------------- */
  const saveCoordinator = WorkspaceSaveFactory.create({
    repository: Repository,
    getWorkspace: () => state.workspace,
    emit,
    toast: (...args) => U.toast(...args),
    logError: (...args) => console.error(...args),
    debounce: U.debounce,
    delay: 400,
    getSaveBlockReason: () => loadProblem && loadProtectionMessage,
  });
  const scheduleSave = saveCoordinator.scheduleSave;
  const flushSave = saveCoordinator.save;

  function load() {
    let ws = null;
    let raw = null;
    let source = 'workspace';
    editorSession.resetForLoad();
    try {
      ws = Repository.readWorkspace(text => { raw = text; });
      // 只有存储键缺失才尝试旧档；损坏或空文本不等于不存在。
      if (raw === null) {
        source = 'legacy';
        const old = Repository.readLegacyProject(text => { raw = text; });
        if (raw !== null) {
          if (!old || !Array.isArray(old.tracks) || !Array.isArray(old.blocks)) throw new Error('旧版项目结构无效');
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
      } else {
        validateWorkspaceImportShape(ws);
      }
      setWorkspace(ws || sampleWorkspace());
      loadProblem = null;
      emit('load-status', null);
    } catch (error) {
      loadProblem = { source, message: error.message, text: raw };
      console.warn('原始存档加载失败，已启用保存保护', error);
      setWorkspace(sampleWorkspace());
      U.toast(loadProtectionMessage, 'err');
    }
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
    assertWorkspaceWritable();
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
    validateWorkspaceImportShape(candidate);
    const activation = workspaceNavigation.prepareWorkspace(candidate);
    let serialized;
    try { serialized = Repository.serializeWorkspace(candidate); } catch (e) { throw new Error('项目导入预检失败：' + e.message); }
    try { Repository.writeSerializedWorkspace(serialized); }
    catch (e) { U.toast('导入失败：' + e.message, 'err'); throw new Error('项目导入保存失败：' + e.message); }
    workspaceNavigation.commitWorkspace(activation);
    return proj;
  }

  // 导入整个工作区（替换）
  function validateWorkspaceImportShape(ws) {
    if (!ws || typeof ws !== 'object' || Array.isArray(ws) || !Array.isArray(ws.projects)) {
      throw new Error('不是有效的工作区文件');
    }
    if (!ws.projects.length) throw new Error('工作区至少需要一个项目');
    function object(value, label) {
      if (value != null && (typeof value !== 'object' || Array.isArray(value))) throw new Error(label + ' 必须是对象');
    }
    function list(owner, key, label, strings) {
      if (!owner || owner[key] == null) return;
      if (!Array.isArray(owner[key])) throw new Error(label + ' 必须是数组');
      owner[key].forEach(item => {
        if (strings ? typeof item !== 'string' : (!item || typeof item !== 'object' || Array.isArray(item))) {
          throw new Error(label + ' 含无效元素');
        }
      });
    }
    object(ws.meta, '工作区 meta');
    ws.projects.forEach((p, i) => {
      if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('项目 #' + (i + 1) + ' 结构无效');
      if ('files' in p && !Array.isArray(p.files)) throw new Error('项目 #' + (i + 1) + ' 的 files 必须是数组');
      list(p, 'folders', 'folders');
      object(p.library, 'library'); object(p.outline, 'outline');
      list(p.library, 'categories', 'library.categories'); list(p.library, 'entries', 'library.entries');
      ((p.library && p.library.entries) || []).forEach(entry => {
        list(entry, 'fields', 'entry.fields'); list(entry, 'tags', 'entry.tags', true);
      });
      list(p.outline, 'nodes', 'outline.nodes');
      (p.files || []).forEach((f, j) => {
        if (!f || typeof f !== 'object' || Array.isArray(f)) throw new Error('项目 #' + (i + 1) + ' 的文件 #' + (j + 1) + ' 结构无效');
        object(f.meta, 'file.meta'); object(f.timeline, 'file.timeline'); object(f.document, 'file.document');
        list(f, 'tags', 'file.tags', true);
        ['tracks', 'blocks', 'links', 'notes'].forEach(key => list(f, key, 'file.' + key));
        list(f.timeline, 'beats', 'timeline.beats'); list(f.timeline, 'beatGroups', 'timeline.beatGroups');
        (f.blocks || []).forEach(block => list(block, 'tags', 'block.tags', true));
        if (f.engine === 'escape') {
          object(f.escape, 'file.escape');
          if (f.escape) { object(f.escape.meta, 'escape.meta'); object(f.escape.vars, 'escape.vars'); list(f.escape, 'menus', 'escape.menus'); }
        }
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
      candidate = JSON.parse(JSON.stringify(parsed));
      const activation = workspaceNavigation.prepareWorkspace(candidate);
      validateWorkspaceImportShape(candidate);
      return { candidate, activation, serialized: Repository.serializeWorkspace(candidate) };
    } catch (e) {
      throw new Error('工作区预检失败：' + e.message);
    }
  }

  function importWorkspaceJSON(text) {
    const prepared = prepareWorkspaceImport(text);
    try {
      Repository.writeSerializedWorkspace(prepared.serialized);
    } catch (e) {
      U.toast('导入失败：' + e.message, 'err');
      throw new Error('工作区导入保存失败：' + e.message);
    }
    workspaceNavigation.commitWorkspace(prepared.activation);
    loadProblem = null;
    emit('load-status', null);
    return true;
  }

  /* ---------------- 本次编辑修改包（多人协作） ----------------
     记录「会话起点」快照；导出时把起点 → 当前的全部改动生成补丁包；
     对方导入后自动应用，并返回一份可读的总结（含冲突提示）。 */
  function resetSessionBaseline(preparedBaseline) {
    const ap = activeProject();
    if (!ap) return false;
    session.baseline = preparedBaseline || JSON.parse(JSON.stringify(ap));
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
    assertWorkspaceWritable();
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
    assertWorkspaceWritable();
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
    validateWorkspaceImportShape(candidate);
    const now = new Date().toISOString();
    const candidateFile = ap.files.find(f => f.id === candidate.activeFileId) || ap.files[0];
    if (candidateFile && candidateFile.meta) candidateFile.meta.updatedAt = now;
    ap.updatedAt = now;
    candidate.meta = candidate.meta || {};
    candidate.meta.updatedAt = now;
    let serialized;
    try { serialized = Repository.serializeWorkspace(candidate); }
    catch (e) { throw new Error('修改包预检失败：' + e.message); }
    try { Repository.writeSerializedWorkspace(serialized); }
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
  const beats = timelineQueries.beats;
  const tracks = timelineQueries.tracks;
  const blocks = timelineQueries.blocks;
  const links = timelineQueries.links;
  const trackOf = timelineQueries.trackOf;
  const blockById = timelineQueries.blockById;
  const beatById = timelineQueries.beatById;
  const linkById = timelineQueries.linkById;
  const lastBeatPos = timelineQueries.lastBeatPos;
  const maxBlockEnd = timelineQueries.maxBlockEnd;
  const timelineExtent = timelineQueries.timelineExtent;
  const sortedBlocks = timelineQueries.sortedBlocks;
  const sortedBeats = timelineQueries.sortedBeats;
  const blockHasTag = timelineQueries.blockHasTag;
  const allTags = timelineQueries.allTags;
  const filteredBlocks = timelineQueries.filteredBlocks;
  const blockColor = timelineQueries.blockColor;

  const setTrackTag = editorSession.setTrackTag;
  const setLayout = editorSession.setLayout;
  const setLinkedMode = editorSession.setLinkedMode;
  const setBeatMode = editorSession.setBeatMode;
  const cycleBeatMode = editorSession.cycleBeatMode;
  const setMultiSelectMode = editorSession.setMultiSelectMode;
  const setPlayhead = editorSession.setPlayhead;
  const setLinkFrom = editorSession.setLinkFrom;
  const setFocusTrack = editorSession.setFocusTrack;
  const toggleFocusTrack = editorSession.toggleFocusTrack;

  /* ---------------- 事件块锚定时间点 ----------------
     每个事件块都「标注」到具体的时间节点（beatId）：
     - 块的 start = 锚点节点.pos + offset（offset 是相对该时间点的偏移，默认 0）；
     - 块的 end = start + duration；
     - 时间点移动 / 均分 / 增删后调用 resyncBlocks()，块自动定位到正确位置；
     - 拖动时间点（或它上面的块）＝整体移动，时间点永不跨越相邻节点。 */
  const MIN_GAP = BeatEdits.MIN_GAP;

  // gap = 到下一个时间点的间隔（最后一点为 null）。旧档没有 gap 时由 pos 差推导。
  const ensureBeatGaps = BeatEdits.ensureBeatGaps;

  // pos 是派生值：pos[0]=0，pos[i+1]=pos[i]+gap[i]
  const syncBeatPositions = BeatEdits.syncBeatPositions;

  function beatGap(b, beatsList) { return BeatEdits.beatGap(b, beatsList || state.project.timeline.beats); }

  function setBeatGap(beatId, gap) {
    const result = BeatEdits.setBeatGap(state.project.timeline.beats, beatId, gap);
    if (result !== false) resyncBlocks();
    return result;
  }

  // 块锚定的时间点对象（锚点失效时就近重挂）
  function blockAnchor(b) { return BlockEdits.blockAnchor(state.project.timeline.beats, b); }

  function resyncBlocks() { BlockEdits.resyncBlocks(state.project.timeline.beats, state.project.blocks); }

  // 移动某个时间节点。mode:
  //   ripple   —— 只改前一个 gap，本点及后面所有点整体平移（PR 波纹编辑）
  //   linked   —— 改前后两个 gap（roll），左右邻居保持不动（旧联动）
  //   independent —— 不动时间点
  function moveBeat(beatId, newPos, mode) {
    const result = BeatEdits.moveBeat(state.project.timeline.beats, beatId, newPos, mode || state.beatMode);
    if (result !== false) resyncBlocks();
    return result;
  }

  // 把时间点及后面所有点整体平移 delta（不越过前一点）
  function rippleBeatBy(beatId, delta) {
    const result = BeatEdits.rippleBeatBy(state.project.timeline.beats, beatId, delta);
    if (result !== false) resyncBlocks();
    return result;
  }

  // 全局均分：所有 gap = 1
  function evenAllBeats() {
    const result = BeatEdits.evenAllBeats(state.project.timeline.beats);
    if (result !== false) resyncBlocks();
    return result;
  }

  // 局部均分：只重写 [first..last] 内部的 gap，区间外完全不动
  function evenBeatRange(firstId, lastId) {
    const result = BeatEdits.evenBeatRange(state.project.timeline.beats, firstId, lastId);
    if (result !== false) resyncBlocks();
    return result;
  }

  // 按权重比例重写 [first..last] 内部 gap（总长不变）
  function scaleBeatRange(firstId, lastId, weights) {
    const result = BeatEdits.scaleBeatRange(state.project.timeline.beats, firstId, lastId, weights);
    if (result !== false) resyncBlocks();
    return result;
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
    const result = BeatEdits.moveBeatGroup(state.project.timeline.beats, state.project.timeline.beatGroups, groupId, delta);
    if (result !== false) resyncBlocks();
    return result;
  }

  // 组内拉伸：只缩放组内 gap，组外不动
  function scaleBeatGroup(groupId, factor) {
    const result = BeatEdits.scaleBeatGroup(state.project.timeline.beats, state.project.timeline.beatGroups, groupId, factor);
    if (result !== false) resyncBlocks();
    return result;
  }

  const timelineEdits = BeatCommandFactory.create({
    model: BeatEdits, getFile: () => state.project, getMode: () => state.beatMode,
    mutate, resyncBlocks,
  });

  function setTrackTimeScale(trackId, scale) {
    const t = trackOf(trackId);
    if (!t) return;
    t.timeScale = U.clamp(scale, 0.1, 10);
    emit('change', {});
  }
  const trackEdits = TrackCommandFactory.create({ model: TrackEdits, getFile: () => state.project, mutate, setTimeScale: setTrackTimeScale });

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
  function setBlockSpan(b, start, end) { BlockEdits.setBlockSpan(state.project.timeline.beats, b, start, end); }

  function setBlockAnchor(b, beatId, offset) { BlockEdits.setBlockAnchor(state.project.timeline.beats, b, beatId, offset); }

  function setBlockSpanRipple(b, start, end) { BlockEdits.setBlockSpanRipple(state.project.timeline.beats, state.project.blocks, b, start, end, BeatEdits); }

  function moveBlockToPlayhead(blockId) {
    const b = blockById(blockId);
    if (!b || state.playhead == null) return false;
    const dur = Math.max(0.05, b.end - b.start);
    setBlockSpanRipple(b, state.playhead, state.playhead + dur);
    return true;
  }

  const blockEdits = BlockCommandFactory.create({ model: BlockEdits, beatModel: BeatEdits, types: TYPES, getFile: () => state.project, getPlayhead: () => state.playhead, mutate });

  /* ---------------- 类型 ---------------- */
  function init() {
    load();
  }

  return {
    state, TYPES, NOTE_COLORS, typeById,
    init, load, mutate, mutateSilent, touch,
    workspaceLoadFailure, exportFailedWorkspaceText,
    undo, redo, canUndo, canRedo,
    select, selectedBlock, isBlockSelected, selectedBlockIds, selectedBlocks,
    isBeatSelected, selectedBeatIds, selectedBeats,
    save: flushSave, exportJSON, importJSON,
    exportWorkspaceJSON, importWorkspaceJSON,
    workspace,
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
    setPlayhead, setLinkFrom, setFocusTrack, toggleFocusTrack,
    blockEdits, blockAnchor, resyncBlocks, moveBeat, rippleBeatBy, setBlockSpan, setBlockSpanRipple, moveBlockToPlayhead, setBlockAnchor,
    evenAllBeats, evenBeatRange, scaleBeatRange, setBeatGap, MIN_GAP, timelineEdits, trackEdits,
    createBeatGroup, removeBeatGroup, setBeatGroupLock, beatGroupOf, moveBeatGroup, scaleBeatGroup,
    setTrackTimeScale, setBeatDate, setTimelineDateMode,
    LIB_TEMPLATES, LIB_STATUSES, OUTLINE_TYPES, OUTLINE_COLORS,
    library, outline, libCategoryById, libEntryById, libEntryCategory,
    createLibCategory, renameLibCategory, deleteLibCategory,
    createLibEntry, deleteLibEntry, setLibEntryTemplate, moveLibEntry, libraryEdits,
    outlineNodeById, outlineChildren, outlineTop, outlineTypeById,
    outlineChildTypes, outlineEffectiveColor, outlineNextSort,
    outlineEdits, createOutlineNode, deleteOutlineNode, moveOutlineNode, setOutlineColor,
    mutateLib, mutateLibSilent,
    exportProjectJSON, searchProject,
    normalizeEscape,
    resetSessionBaseline, sessionBaselineAt,
    exportChangePackageJSON, applyChangePackage, applyChangePackageFromText,
    on, emit,
  };
})();
