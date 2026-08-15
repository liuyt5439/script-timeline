/* ============================================================
   密室逃脱引擎 escape.js
   与「时间轴引擎」并列的第二个工具箱（file.engine === 'escape'）：
     ▶ 试玩         —— 忠实还原三层菜单选项树：调查 → 分析 → 解谜 → 离开/再看看
     🧩 谜题设计    —— 菜单 / 选项的可视化编辑
     📝 数据        —— 同一份 JSON 数据
   同一工作区、同一界面：切换文件时由 app.js 分派到不同引擎。
   ============================================================ */
'use strict';

window.Escape = (function () {
  const $ = (window.U && window.U.$) || (sel => document.querySelector(sel));
  const $$ = (window.U && window.U.$$) || ((sel, root) => Array.from((root || document).querySelectorAll(sel)));

  /* ============================================================
     一、谜题数据（纯数据，可在 Node 中加载）
     ============================================================ */

  function sampleEscape() {
    return {
      version: 1,
      meta: { room: 'A', title: '书房', subtitle: '书是人类进步的阶梯' },
      bg: '书房',
      vars: { doorUnlocked: false, recordFound: false },
      globalLeave: { text: '开门离开', when: { var: 'doorUnlocked' } },
      menus: [
        {
          id: 'main', name: '调查 · 书房', root: true,
          items: [
            { id: 'm-books', text: '书架区域', kind: 'menu', to: 'books' },
            { id: 'm-desk', text: '画和书桌', kind: 'menu', to: 'desk' },
            { id: 'm-cabs', text: '柜子区域', kind: 'menu', to: 'cabs' },
            {
              id: 'm-analyze', text: '整理线索，开始分析', kind: 'menu', to: 'analyze', dynamic: true,
              when: { all: ['FLAG_SHELF', 'FLAG_PAINT', 'FLAG_DESK', 'FLAG_LOCK'] },
            },
          ],
        },
        {
          id: 'books', name: '书架区域', back: 'main',
          items: [
            {
              id: 'books-a', text: '大致浏览类别', kind: 'puzzle', add: ['FLAG_SHELF'],
              output: '大部分是习题册和文学名著，分区清晰。有三层不对劲——习题册和文学作品混在一起，其他层都是严格分开的。',
            },
            {
              id: 'books-b', text: '看有没有常被翻阅的书', kind: 'clue', twice: true,
              first: '大多数书脊崭新，几乎没翻过。唯独一本《植物学分类图谱》**书脊磨损明显**。',
              second: '抽出来翻开——书页被掏空了，里面塞着一个牛皮纸信封。信封是空的，没有寄件人也没有收件人。',
              add: ['CLUE_HOLLOW'],
            },
            {
              id: 'books-c', text: '抽几本翻翻内容', kind: 'distractor',
              output: '翻开一本习题册，高中数学。又抽一本，还是数学。再抽一本——还是高中数学。博士是植物学家，这半墙数学习题册本身就挺奇怪的。但这和开门有什么关系？',
            },
            {
              id: 'books-record', text: '右手边第三个书架，第二排', kind: 'clue', dynamic: true,
              when: { flag: 'COORDINATE' }, once: true,
              output: '假书壳。抽出来，背面贴着一页纸。\n\n博士日记残页 ——\n“我邀请了四个人。罗杰想知道自己是谁。艾莉在找一封从未被打开的信。常藏着三封我没寄出的道歉。薇拉替阿特拉斯盯着我。每个人都有一个只有我能回答的问题——但我不会回答。我想看他们自己找到答案。”',
              add: ['RECORD_FOUND'], setVar: { recordFound: true },
            },
            { id: 'books-d', text: '看看别的', kind: 'back' },
          ],
        },
        {
          id: 'desk', name: '画和书桌', back: 'main',
          items: [
            {
              id: 'desk-a', text: '查看画', kind: 'puzzle', add: ['FLAG_PAINT'],
              output: '竖框装横画。三勇士右臂指向同一方向。如果按竖框方向挂——他们指的是画的上方。',
            },
            {
              id: 'desk-b', text: '查看书桌', kind: 'clue', add: ['FLAG_DESK', 'CLUE_HALF'],
              output: '纸条写着“progress”。拉开抽屉，一叠空白稿纸、一支钢笔、半张被撕破的纸。纸上只剩：“……知道他们……会来……”',
            },
            {
              id: 'desk-c', text: '看看抽屉深处', kind: 'distractor',
              output: '稿纸下面压着一本旧日历，翻到上周某一页折了角。那天是博士发出邀请函的日子。除此之外没了。',
            },
            { id: 'desk-d', text: '看看别的', kind: 'back' },
          ],
        },
        {
          id: 'cabs', name: '柜子区域', back: 'main',
          items: [
            {
              id: 'cabs-a', text: '左边柜子', kind: 'puzzle', add: ['FLAG_LOCK'],
              output: '3位数字密码锁。柜门是木质的，敲了敲，实心的，里面确实有东西。',
            },
            {
              id: 'cabs-b', text: '右边柜子', kind: 'puzzle',
              output: '钥匙锁。锁孔是普通的弹子锁，没有钥匙打不开。',
            },
            {
              id: 'cabs-c', text: '搬开柜子看后面', kind: 'distractor',
              output: '柜子太重了，纹丝不动。紧贴着墙壁，应该没有暗门之类的东西。',
            },
            { id: 'cabs-d', text: '看看别的', kind: 'back' },
          ],
        },
        {
          id: 'analyze', name: '分析 · 找到什么就分析什么', back: 'main',
          items: [
            {
              id: 'an-paint', text: '画框方向不对', kind: 'analysis', once: true,
              when: { flag: 'FLAG_PAINT' }, add: ['ANALYZED_PAINT'],
              output: '竖框横挂。按竖框方向——三勇士手臂指向画的上方。站椅子上去看，墙体上方有一行极小字：laddof。',
            },
            {
              id: 'an-shelf', text: '三层书架排列异常', kind: 'analysis', once: true,
              when: { flag: 'FLAG_SHELF' }, add: ['ANALYZED_SHELF'],
              output: '三层混放的书，习题册和文学作品长短交替。每两本一组，勉强可以看成摩斯密码——但需要对照表和方向。',
            },
            {
              id: 'an-paper', text: '纸条上写着 progress', kind: 'analysis', once: true,
              when: { flag: 'FLAG_DESK' }, add: ['ANALYZED_PAPER'],
              output: 'progress。高尔基——书是人类进步的阶梯。画里三勇士是人，书架里全是书。书架上有且仅有一本高尔基的书：《母亲》。翻开，一张摩斯密码对照表夹在书页里。',
            },
            {
              id: 'an-hollow', text: '空心书壳', kind: 'analysis', once: true,
              when: { flag: 'CLUE_HOLLOW' }, add: ['ANALYZED_HOLLOW'],
              output: '《植物学分类图谱》。书芯被整个挖掉了。塞进去一个牛皮纸信封——空的，没寄件人没收件人。掏空一本书，就为了藏一个空信封？',
            },
            {
              id: 'an-half', text: '半张纸', kind: 'analysis', once: true,
              when: { flag: 'CLUE_HALF' }, add: ['ANALYZED_HALF'],
              output: '毛边，不是剪刀裁的——是被人直接撕开的。“……知道他们……会来……”——博士提前知道有人要来。缺了另一半。',
            },
            {
              id: 'an-merge-puzzle', text: '串联结论', kind: 'analysis', once: true, dynamic: true,
              when: { all: ['ANALYZED_PAINT', 'ANALYZED_SHELF', 'ANALYZED_PAPER'] }, add: ['MERGED_PUZZLE'],
              output: '高尔基名言 →《母亲》→ 摩斯密码对照表。三层书架从下往上——“阶梯”方向——得出 426。',
            },
            {
              id: 'an-merge-clue', text: '对照分析', kind: 'analysis', once: true, dynamic: true,
              when: { all: ['ANALYZED_HOLLOW', 'ANALYZED_HALF'] }, add: ['MERGED_CLUE', 'COORDINATE'],
              output: '信封尺寸和半张纸刚好吻合。放进去——纸背面在某个角度下浮现一行字：「右手边第三个书架，第二排。」',
            },
            { id: 'an-puzzle', text: '先去解谜', kind: 'puzzle', unlock: true },
          ],
        },
      ],
      puzzle: {
        title: '解谜 · 左边的柜子',
        note: '三位数字密码锁',
        answer: '426',
        accept: ['426', '971'],
        autoIf: 'MERGED_PUZZLE',
        successAdd: ['DOOR_UNLOCKED'],
        successOutput: '咔嚓。柜子打开——里面放着一枚徽章、一份庄园平面图、一把钥匙。钥匙可以打开书房门。',
        failOutput: '锁没有反应。再想想？',
      },
      popup: {
        title: '门已经可以打开了',
        textConditional: [
          { when: { flag: 'RECORD_FOUND' }, text: '应该没什么值得探索的了，要不要出去呢？' },
          { default: true, text: '既然门已经开了，感觉也没必要探索了，要不要出去呢？' },
        ],
        actions: [
          { id: 'pop-leave', text: '开门离开', kind: 'end' },
          { id: 'pop-again', text: '再看看', kind: 'goto', to: 'main' },
        ],
      },
      ending: {
        title: '离开书房',
        sub: '第一片博士记录：已找到（隐藏）\n\n下一个房间：二楼浴室 —— 谜题B（待设计）',
      },
    };
  }

  /* ============================================================
     二、条件 / 运行状态
     ============================================================ */

  function condOK(c, rt) {
    if (!c) return true;
    if (c.flag) return rt.flags.has(c.flag);
    if (c.var) {
      if (!(c.var in rt.vars)) return false;
      if ('eq' in c) return rt.vars[c.var] === c.eq;
      return !!rt.vars[c.var];
    }
    if (c.all) return c.all.every(f => rt.flags.has(f));
    if (c.any) return c.any.some(f => rt.flags.has(f));
    if (c.not) return !condOK(c.not, rt);
    return true;
  }

  function freshRuntime(data) {
    return {
      fileId: Store.activeFile().id,
      data,
      menuId: (data.menus.find(m => m.root) || data.menus[0] || { id: null }).id,
      vars: Object.assign({}, data.vars || {}),
      flags: new Set(),
      visited: {},       // itemId -> 次数
      analyzed: new Set(), // 分析过（once 的 itemId）
      ended: false,
      puzzle: null,      // { ok, message }
      popup: false,
    };
  }

  const menuById = (data, id) => data.menus.find(m => m.id === id) || null;

  function addFlags(item, rt) {
    (item.add || []).forEach(f => rt.flags.add(f));
    if (item.setVar) Object.keys(item.setVar).forEach(k => { rt.vars[k] = item.setVar[k]; });
  }

  function itemText(item) {
    return (item || {}).text || '未命名选项';
  }

  function fmtText(s) {
    if (s == null) return '';
    return U.escapeHtml(String(s))
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/\n/g, '<br>');
  }

  /* ============================================================
     三、试玩渲染
     ============================================================ */

  const BG_MAP = {
    '书房': 'linear-gradient(160deg,#2c1e10,#4a2f14 55%,#1a0f08)',
    '浴室': 'linear-gradient(160deg,#15222c,#23414f 55%,#0b1216)',
    '阁楼': 'linear-gradient(160deg,#15121f,#2c2440 55%,#0b0812)',
    '茶水间': 'linear-gradient(160deg,#1c2430,#2f3d4d 55%,#10151c)',
    '温室': 'linear-gradient(160deg,#14261a,#2f4a30 55%,#0a130d)',
    '档案室': 'linear-gradient(160deg,#181a1f,#2e3038 55%,#0b0c10)',
    '标本室': 'linear-gradient(160deg,#1d1a12,#3a3020 55%,#0e0b06)',
    '酒窖': 'linear-gradient(160deg,#1a1210,#3d2218 55%,#0d0806)',
    '宴会厅': 'linear-gradient(160deg,#26190f,#5a3415 55%,#170d07)',
    '配电室': 'linear-gradient(160deg,#101418,#26343c 55%,#070a0d)',
  };

  function bgFor(data) {
    if (BG_MAP[data.bg]) return BG_MAP[data.bg];
    let h = 0;
    for (let i = 0; i < (data.bg || '').length; i++) h = (h * 31 + (data.bg || '').charCodeAt(i)) % 360;
    return 'linear-gradient(160deg, hsl(' + h + ' 38% 10%), hsl(' + ((h + 40) % 360) + ' 45% 22%) 60%, hsl(' + ((h + 80) % 360) + ' 35% 8%))';
  }

  let rt = null;

  function dataOf() {
    const f = Store.activeFile();
    return (f && f.engine === 'escape' && f.escape) ? f.escape : null;
  }

  function start() {
    const data = dataOf();
    if (!data) { renderPlayEmpty('这个谜题文件没有 escape 数据：请在「📝 数据」页粘贴谜题 JSON，或点下面的按钮载入谜题A示例。'); return; }
    rt = freshRuntime(data);
    renderPlay();
  }

  function setMenu(id) {
    if (!rt) return;
    const data = rt.data;
    if (!menuById(data, id)) id = (data.menus.find(m => m.root) || data.menus[0]).id;
    rt.menuId = id;
    rt.popup = false;
    rt.puzzle = null;
    renderPlay();
  }

  function showOutput(phase, text) {
    if (!rt) return;
    const out = $('#esc-output');
    out.hidden = false;
    out.innerHTML = '<div class="esc-output-phase">' + U.escapeHtml(phase) + '</div>' +
      '<div class="esc-output-text">' + fmtText(text) + '</div>';
    $('#esc-menu-box').hidden = true;
    $('#esc-puzzle').hidden = true;
    $('#esc-popup').hidden = true;
  }

  function renderPlay() {
    try { renderPlayInner(); }
    catch (e) {
      console.error('密室逃脱试玩渲染失败', e);
      renderPlayEmpty('渲染出错：' + (e && e.message ? e.message : e));
    }
  }

  function renderPlayInner() {
    const data = dataOf();
    if (!data) { renderPlayEmpty('这个文件没有密室逃脱数据：请在「📝 数据」页粘贴谜题 JSON。'); return; }
    const bg = $('#esc-bg');
    bg.style.background = bgFor(data);
    $('#esc-room-label').textContent = '谜题' + (data.meta.room ? data.meta.room + ' · ' : ' ') + data.meta.title + (data.meta.subtitle ? ' —— ' + data.meta.subtitle : '');
    renderStatePanel();
    $('#esc-end').hidden = true;
    $('#esc-popup').hidden = true;

    if (!rt) {
      renderPlayEmpty('还没有开始试玩：点上方「↺ 重开」即可开始。');
      return;
    }
    if (rt.ended) { renderEnd(); return; }
    if (rt.popup) { renderPopup(); return; }
    if (rt.puzzle) { renderPuzzle(); return; }
    renderMenu();
  }

  function renderMenu() {
    const data = rt.data;
    const menu = menuById(data, rt.menuId);
    const box = $('#esc-menu-box');
    $('#esc-output').hidden = true;
    $('#esc-puzzle').hidden = true;
    box.hidden = false;
    $('#esc-menu-title').textContent = menu ? menu.name : '';
    $('#esc-phase-label').textContent = menu && menu.id === 'analyze' ? '阶段 · 分析' : '阶段 · 调查';
    const wrap = $('#esc-menu-items');
    wrap.innerHTML = '';
    const list = [];
    (menu.items || []).forEach(it => {
      if (it.dynamic && !condOK(it.when, rt)) return;
      if ((it.kind === 'analysis' || it.once) && rt.analyzed.has(it.id)) return;
      if (!condOK(it.when, rt)) return;
      list.push(it);
    });
    // 全局浮动选项：门开了以后，所有层级菜单底部出现「开门离开」
    const leaveRule = rt.data.globalLeave || { text: '开门离开', when: { var: 'doorUnlocked' } };
    if (condOK(leaveRule.when, rt) && !list.some(it => it.kind === 'leave')) {
      list.push({ id: '__leave', text: leaveRule.text || '开门离开', kind: 'leave', global: true });
    }
    list.forEach((it, i) => {
      const btn = document.createElement('button');
      const used = (rt.visited[it.id] || 0) > 0;
      const analyzed = rt.analyzed.has(it.id);
      btn.className = 'esc-menu-item' + (it.kind === 'leave' ? ' esc-item-leave' : '') + (used || analyzed ? ' esc-item-used' : '');
      btn.innerHTML = '<span class="esc-num">' + (i + 1) + '</span>' +
        '<span class="esc-item-text">' + U.escapeHtml(it.text) + '</span>' +
        '<span class="esc-item-mark">' + (analyzed ? '← 已分析' : (used && it.kind !== 'menu' && it.kind !== 'back' && it.kind !== 'leave' ? '← 已查过' : '')) + '</span>';
      btn.addEventListener('click', () => clickItem(it, menu));
      wrap.appendChild(btn);
    });
  }

  function clickItem(it, menu) {
    if (!rt) return;
    if (rt.ended) return;
    rt.visited[it.id] = (rt.visited[it.id] || 0) + 1;

    if (it.kind === 'menu') { setMenu(it.to); return; }
    if (it.kind === 'back') { setMenu(menu.back || (rt.data.menus.find(m => m.root) || rt.data.menus[0]).id); return; }
    if (it.kind === 'leave') { rt.popup = true; rt.puzzle = null; renderPlay(); return; }
    if (it.kind === 'puzzle' && it.unlock) { openPuzzle(); return; }
    if (it.kind === 'puzzle') {
      // 普通调查行为：显示文本
      addFlags(it, rt);
      showOutput(menu.name, it.output || '');
      renderMenuLater();
      return;
    }
    if (it.kind === 'clue' && it.twice) {
      const n = rt.visited[it.id] || 1;
      if (n === 1) {
        showOutput(menu.name, it.first || it.output || '');
      } else {
        addFlags(it, rt);
        if (it.once) rt.analyzed.add(it.id);
        showOutput(menu.name, it.second || it.output || '');
      }
      renderMenuLater();
      return;
    }
    if (it.kind === 'analysis') {
      if (rt.analyzed.has(it.id)) return;
      addFlags(it, rt);
      rt.analyzed.add(it.id);
      showOutput('分析', it.output || '');
      renderMenuLater();
      return;
    }
    // clue / distractor / 其它
    addFlags(it, rt);
    if (it.once) rt.analyzed.add(it.id);
    showOutput(menu.name, it.output || it.first || '');
    renderMenuLater();
  }

  // 显示输出后，菜单仍留在原处（带“已查过”标记）
  function renderMenuLater() {
    // 输出卡片与菜单同时渲染：输出在上、菜单在下，方便连续调查
    const menu = menuById(rt.data, rt.menuId);
    if (!menu) return;
    $('#esc-output').hidden = false;
    renderMenuItems(menu);
  }

  function renderMenuItems(menu) {
    const box = $('#esc-menu-box');
    box.hidden = false;
    $('#esc-menu-title').textContent = menu.name;
    $('#esc-phase-label').textContent = menu.id === 'analyze' ? '阶段 · 分析' : '阶段 · 调查';
    const wrap = $('#esc-menu-items');
    wrap.innerHTML = '';
    const list = [];
    (menu.items || []).forEach(it => {
      if (it.dynamic && !condOK(it.when, rt)) return;
      if ((it.kind === 'analysis' || it.once) && rt.analyzed.has(it.id)) return;
      if (!condOK(it.when, rt)) return;
      list.push(it);
    });
    const leaveRule = rt.data.globalLeave || { text: '开门离开', when: { var: 'doorUnlocked' } };
    if (condOK(leaveRule.when, rt) && !list.some(it => it.kind === 'leave')) {
      list.push({ id: '__leave', text: leaveRule.text || '开门离开', kind: 'leave', global: true });
    }
    list.forEach((it, i) => {
      const btn = document.createElement('button');
      const used = (rt.visited[it.id] || 0) > 0;
      const analyzed = rt.analyzed.has(it.id);
      btn.className = 'esc-menu-item' + (it.kind === 'leave' ? ' esc-item-leave' : '') + (used || analyzed ? ' esc-item-used' : '');
      btn.innerHTML = '<span class="esc-num">' + (i + 1) + '</span>' +
        '<span class="esc-item-text">' + U.escapeHtml(it.text) + '</span>' +
        '<span class="esc-item-mark">' + (analyzed ? '← 已分析' : (used && it.kind !== 'menu' && it.kind !== 'back' && it.kind !== 'leave' ? '← 已查过' : '')) + '</span>';
      btn.addEventListener('click', () => clickItem(it, menu));
      wrap.appendChild(btn);
    });
  }

  function openPuzzle() {
    if (!rt) return;
    rt.puzzle = { ok: false, message: '' };
    rt.popup = false;
    renderPlay();
  }

  function renderPuzzle() {
    const data = rt.data;
    const pz = data.puzzle || {};
    const box = $('#esc-puzzle');
    $('#esc-output').hidden = true;
    $('#esc-menu-box').hidden = true;
    box.hidden = false;
    $('#esc-phase-label').textContent = '阶段 · 解谜';
    $('#esc-puzzle-title').textContent = pz.title || '解谜';
    const body = $('#esc-puzzle-body');
    const auto = pz.autoIf && rt.flags.has(pz.autoIf);
    body.innerHTML = '';
    const note = document.createElement('div');
    note.className = 'esc-puzzle-note';
    note.textContent = auto ? '串联结论已经指向：' + (pz.answer || '') + '。' : (pz.note || '');
    body.appendChild(note);
    const row = document.createElement('div');
    row.className = 'esc-input-row';
    const input = document.createElement('input');
    input.maxLength = 8;
    input.placeholder = auto ? (pz.answer || '') : '输入密码…';
    if (auto) input.value = pz.answer || '';
    row.appendChild(input);
    const btn = document.createElement('button');
    btn.className = 'primary';
    btn.textContent = '开锁';
    btn.addEventListener('click', () => submitPuzzle(input.value.trim()));
    row.appendChild(btn);
    body.appendChild(row);
    if (rt.puzzle && rt.puzzle.message) {
      const msg = document.createElement('div');
      msg.className = rt.puzzle.ok ? 'esc-ok' : 'esc-puzzle-fail';
      msg.textContent = rt.puzzle.message;
      body.appendChild(msg);
    }
    const acts = $('#esc-puzzle-actions');
    acts.innerHTML = '';
    if (rt.puzzle && rt.puzzle.ok) {
      const cont = document.createElement('button');
      cont.className = 'primary';
      cont.textContent = '继续';
      cont.addEventListener('click', () => { rt.popup = true; rt.puzzle = null; renderPlay(); });
      acts.appendChild(cont);
    } else {
      const back = document.createElement('button');
      back.textContent = '先回去分析';
      back.addEventListener('click', () => setMenu('analyze'));
      acts.appendChild(back);
    }
  }

  function submitPuzzle(val) {
    const pz = rt.data.puzzle || {};
    const ok = (pz.accept || [pz.answer]).some(a => String(a).trim() === val) || val === String(pz.answer);
    if (ok) {
      (pz.successAdd || []).forEach(f => rt.flags.add(f));
      rt.vars.doorUnlocked = true;
      rt.puzzle = { ok: true, message: pz.successOutput || '锁开了。' };
      renderPuzzle();
    } else {
      rt.puzzle = { ok: false, message: pz.failOutput || '不对。' };
      renderPuzzle();
    }
  }

  function renderPopup() {
    const data = rt.data;
    const pop = data.popup || {};
    $('#esc-output').hidden = true;
    $('#esc-menu-box').hidden = true;
    $('#esc-puzzle').hidden = true;
    const box = $('#esc-popup');
    box.hidden = false;
    $('#esc-phase-label').textContent = '门可以打开了';
    const tagEl = $('#esc-popup-tag');
    if (tagEl) {
      const found = rt.flags.has('RECORD_FOUND') || rt.vars.recordFound === true;
      tagEl.textContent = found ? '隐藏内容：已找到第一片博士记录' : '隐藏内容：尚未找到（还可以选“再看看”回去找）';
      tagEl.className = 'esc-popup-tag ' + (found ? 'found' : 'missed');
    }
    const textEl = $('#esc-popup-text');
    let text = '';
    (pop.textConditional || []).some(c => {
      if (condOK(c.when || (c.default ? null : undefined), rt) || c.default) { text = c.text; return true; }
      return false;
    });
    textEl.textContent = text || (pop.title || '');
    const acts = $('#esc-popup-actions');
    acts.innerHTML = '';
    (pop.actions || []).forEach(a => {
      const b = document.createElement('button');
      b.className = 'esc-menu-item';
      b.innerHTML = '<span class="esc-item-text">' + U.escapeHtml(a.text) + '</span>';
      b.addEventListener('click', () => {
        if (a.kind === 'end') { rt.popup = false; rt.ended = true; renderPlay(); }
        else if (a.kind === 'goto') setMenu(a.to);
      });
      acts.appendChild(b);
    });
  }

  function renderEnd() {
    const data = rt.data;
    const end = $('#esc-end');
    end.hidden = false;
    $('#esc-output').hidden = true;
    $('#esc-menu-box').hidden = true;
    $('#esc-puzzle').hidden = true;
    $('#esc-popup').hidden = true;
    $('#esc-phase-label').textContent = '谜题完成';
    const e = data.ending || { title: '离开房间', sub: '' };
    end.innerHTML = '<div class="ee-title">' + U.escapeHtml(e.title || '离开房间') + '</div>' +
      '<div class="ee-sub">' + U.escapeHtml(e.sub || '').replace(/\n/g, '<br>') + '</div>' +
      '<div class="ee-actions"><button id="esc-end-restart">↺ 重开本谜题</button></div>';
    $('#esc-end-restart').addEventListener('click', start);
  }

  function renderStatePanel() {
    const p = $('#esc-state-panel');
    if (!p || p.hidden) return;
    p.innerHTML = '';
    if (!rt) return;
    const rows = [];
    Array.from(rt.flags).sort().forEach(f => rows.push([f, 'true']));
    Object.keys(rt.vars).sort().forEach(k => {
      if (rows.some(r => r[0] === k)) return;
      rows.push([k, JSON.stringify(rt.vars[k])]);
    });
    if (!rows.length) { p.innerHTML = '<div class="dim">（暂无状态）</div>'; return; }
    rows.forEach(r => {
      const d = document.createElement('div');
      d.className = 'es-row';
      d.innerHTML = '<span>' + U.escapeHtml(r[0]) + '</span><span>' + U.escapeHtml(r[1]) + '</span>';
      p.appendChild(d);
    });
  }

  function savePlay() {
    if (!rt) return;
    try {
      localStorage.setItem('escape-play-' + rt.fileId, JSON.stringify({
        menuId: rt.menuId, vars: rt.vars, flags: Array.from(rt.flags),
        visited: rt.visited, analyzed: Array.from(rt.analyzed), ended: rt.ended,
      }));
      U.toast('已存档', 'ok');
    } catch (e) { U.toast('存档失败：' + e.message, 'err'); }
  }

  function loadPlay() {
    const f = Store.activeFile();
    let s = null;
    try { s = JSON.parse(localStorage.getItem('escape-play-' + f.id) || 'null'); }
    catch (e) { s = null; }
    if (!s) { U.toast('这个谜题还没有存档', 'err'); return; }
    const data = dataOf();
    if (!data) return;
    rt = {
      fileId: f.id, data, menuId: s.menuId, vars: s.vars || Object.assign({}, data.vars),
      flags: new Set(s.flags || []), visited: s.visited || {},
      analyzed: new Set(s.analyzed || []), ended: s.ended || false, puzzle: null, popup: false,
    };
    renderPlay();
    U.toast('已读档', 'ok');
  }

  // 舞台 DOM 在 index.html 中固定，展示空状态时保持结构不被清空。
  function renderPlayEmpty(msg) {
    const stage = $('#esc-stage');
    if (!stage) return;
    $('#esc-bg').style.background = 'linear-gradient(160deg,#10131c,#252b3d 60%,#0b0e16)';
    $('#esc-output').hidden = true;
    $('#esc-menu-box').hidden = true;
    $('#esc-puzzle').hidden = true;
    $('#esc-popup').hidden = true;
    $('#esc-end').hidden = false;
    $('#esc-end').innerHTML = '<div class="ee-title">密室逃脱</div><div class="ee-sub">' + U.escapeHtml(msg || '这个文件没有谜题数据') + '</div>' +
      '<div class="ee-actions"><button id="esc-empty-sample">载入谜题A示例</button></div>';
    const btn = $('#esc-empty-sample');
    if (btn) btn.addEventListener('click', () => {
      const f = Store.activeFile();
      Store.mutate('载入谜题A示例', () => { f.escape = Store.normalizeEscape(sampleEscape()); });
      rt = null;
      start();
    });
  }

  /* ============================================================
     四、谜题设计台
     ============================================================ */

  let selMenuId = null, selItemId = null;

  function renderDesign() {
    const data = dataOf();
    if (!data) return;
    if (!selMenuId || !menuById(data, selMenuId)) selMenuId = (data.menus.find(m => m.root) || data.menus[0] || {}).id;
    renderRules(data);
    renderMenuList(data);
    renderMenuDetail(data);
    renderItemEditor(data);
    updateDesignStatus(data);
  }

  function condText(c) {
    if (!c) return '始终显示';
    if (c.flag) return '标记 ' + c.flag;
    if (c.var) return '变量 ' + c.var + (('eq' in c) ? ' == ' + JSON.stringify(c.eq) : ' 为真');
    if (c.all) return c.all.join(' + ');
    if (c.any) return c.any.join(' 或 ');
    if (c.not) return '非（' + condText(c.not) + '）';
    return JSON.stringify(c);
  }

  function renderRules(data) {
    const box = $('#esc-rules');
    if (!box) return;
    const rules = [];
    const gl = data.globalLeave;
    if (gl) rules.push({ icon: '🌊', title: gl.text, text: '全局浮动选项：条件「' + condText(gl.when) + '」成立后，出现在**所有层级菜单**底部。' });
    (data.menus || []).forEach(m => (m.items || []).forEach(it => {
      if (it.dynamic || it.when) {
        rules.push({ icon: it.dynamic ? '◈' : '▸', title: it.text, text: '位于「' + m.name + '」；出现条件：' + condText(it.when) + (it.once ? '；仅一次' : '') + (it.twice ? '；二次触发' : '') });
      }
    }));
    box.innerHTML = '<div class="esc-rules-title">📐 动态选项规则</div>' +
      (rules.length ? rules.map(r =>
        '<div class="esc-rule"><b>' + r.icon + ' ' + U.escapeHtml(r.title) + '</b><div>' + U.escapeHtml(r.text) + '</div></div>'
      ).join('') : '<div class="dim">暂无动态选项</div>');
  }

  function renderMenuList(data) {
    const box = $('#esc-menu-tree');
    if (!box) return;
    box.innerHTML = '';
    data.menus.forEach(m => {
      const el = document.createElement('div');
      el.className = 'esc-menu-node' + (m.id === selMenuId ? ' active' : '') + (m.root ? ' emn-root' : '') + (m.id === 'analyze' ? ' emn-analyze' : '');
      el.innerHTML = '<div class="emn-title">' + U.escapeHtml(m.name) + '</div>' +
        '<div class="emn-meta">' + (m.items || []).length + ' 选项' + (m.back ? ' · 返回 ' + U.escapeHtml(m.back) : '') + '</div>';
      el.addEventListener('click', () => { selMenuId = m.id; selItemId = null; renderDesign(); });
      box.appendChild(el);
    });
  }

  function renderMenuDetail(data) {
    const head = $('#esc-menu-detail-head');
    const table = $('#esc-menu-items-table');
    const menu = menuById(data, selMenuId);
    if (!menu) { head.innerHTML = ''; table.innerHTML = ''; return; }
    head.innerHTML = '';
    const lab = document.createElement('span');
    lab.textContent = '菜单名';
    const inp = document.createElement('input');
    inp.value = menu.name || '';
    inp.addEventListener('change', () => {
      if (inp.value.trim()) Store.mutateSilent(() => { menu.name = inp.value.trim(); }, { skipRefresh: true });
      updateDesignStatus(data);
    });
    const cnt = document.createElement('span');
    cnt.className = 'dim';
    cnt.textContent = (menu.items || []).length + ' 个选项' + (menu.root ? ' · 根菜单' : '');
    head.append(lab, inp, cnt);

    table.innerHTML = '';
    (menu.items || []).forEach((it, i) => {
      const el = document.createElement('div');
      el.className = 'esc-design-item' + (it.id === selItemId ? ' selected' : '');
      const kinds = { menu: '跳转', back: '返回', puzzle: '谜题', clue: '线索', distractor: '干扰', analysis: '分析', leave: '离开' };
      el.innerHTML = '<span class="esc-num">' + (i + 1) + '</span>' +
        '<span class="edi-text">' + U.escapeHtml(it.text) +
          (it.dynamic ? '<span class="edi-tag">动态</span>' : '') +
          (it.twice ? '<span class="edi-tag">二次触发</span>' : '') +
          (it.once ? '<span class="edi-tag">一次</span>' : '') +
          (it.when ? '<span class="edi-cond">条件：' + U.escapeHtml(condText(it.when)) + '</span>' : '') +
          ((it.add || []).length ? '<span class="edi-cond edi-add">设置：' + U.escapeHtml(it.add.join(' / ')) + '</span>' : '') +
        '</span>' +
        '<span class="edi-kind k-' + (it.kind || '') + '">' + (kinds[it.kind] || it.kind || '?') + '</span>';
      el.addEventListener('click', () => { selItemId = it.id; renderDesign(); });
      table.appendChild(el);
    });
  }

  function renderItemEditor(data) {
    const wrap = $('#esc-item-editor');
    const menu = menuById(data, selMenuId);
    const item = menu && (menu.items || []).find(it => it.id === selItemId);
    wrap.hidden = !item;
    if (!item) return;
    const head = $('#esc-item-editor-head');
    head.innerHTML = '<b>✏️ 编辑选项</b>';
    const body = $('#esc-item-editor-body');
    body.innerHTML = '';
    const fields = [
      ['text', '选项文本', 'text', item.text || '', ''],
      ['kind', '类型', 'select', item.kind || 'puzzle', 'menu=跳转菜单 back=返回上级 puzzle=谜题/调查 clue=线索 distractor=干扰 analysis=分析 leave=开门离开'],
    ];
    const grid = document.createElement('div');
    grid.className = 'esc-edit-grid';
    fields.forEach(([key, label, type, val, hint]) => {
      const l = document.createElement('label');
      l.innerHTML = '<span>' + label + '</span>';
      let ctrl;
      if (type === 'select') {
        ctrl = document.createElement('select');
        [['menu', '跳转菜单'], ['back', '返回上级'], ['puzzle', '谜题/调查'], ['clue', '线索'], ['distractor', '干扰'], ['analysis', '分析'], ['leave', '开门离开']].forEach(([v, n]) => {
          const o = document.createElement('option');
          o.value = v; o.textContent = n; if (v === val) o.selected = true;
          ctrl.appendChild(o);
        });
        ctrl.addEventListener('change', () => { item.kind = ctrl.value; Store.mutateSilent(() => {}, { skipRefresh: true }); renderDesign(); });
      } else {
        ctrl = document.createElement('input');
        ctrl.type = type;
        ctrl.value = val;
        ctrl.addEventListener('change', () => {
          item.text = ctrl.value.trim();
          Store.mutateSilent(() => {}, { skipRefresh: true });
          renderDesign();
        });
      }
      l.appendChild(ctrl);
      if (hint) { const h = document.createElement('span'); h.className = 'hint'; h.textContent = hint; l.appendChild(h); }
      grid.appendChild(l);
    });

    const toLabel = document.createElement('label');
    toLabel.innerHTML = '<span>跳转目标（kind=menu 时使用）</span>';
    const toInput = document.createElement('input');
    toInput.value = item.to || '';
    toInput.addEventListener('change', () => { item.to = toInput.value.trim() || undefined; Store.mutateSilent(() => {}, { skipRefresh: true }); });
    toLabel.appendChild(toInput);
    grid.appendChild(toLabel);

    const whenLabel = document.createElement('label');
    whenLabel.className = 'full';
    whenLabel.innerHTML = '<span>出现条件 when（JSON，如 {"flag":"CLUE_HOLLOW"} 或 {"all":["A","B"]}）</span>';
    const whenTa = document.createElement('textarea');
    whenTa.value = item.when ? JSON.stringify(item.when) : '';
    whenTa.addEventListener('change', () => {
      try { item.when = whenTa.value.trim() ? JSON.parse(whenTa.value) : undefined; }
      catch (e) { U.toast('when 不是合法 JSON：' + e.message, 'err'); return; }
      Store.mutateSilent(() => {}, { skipRefresh: true });
    });
    whenLabel.appendChild(whenTa);
    const whenHint = document.createElement('span');
    whenHint.className = 'hint';
    whenHint.textContent = '留空 = 始终显示。可用 {"flag":"FLAG_SHELF"}、{"all":["A","B"]}、{"var":"doorUnlocked"}、{"not":{...}}';
    whenLabel.appendChild(whenHint);
    grid.appendChild(whenLabel);

    const outLabel = document.createElement('label');
    outLabel.className = 'full';
    outLabel.innerHTML = '<span>输出文本（**加粗** = 强调；二次触发填 first / second）</span>';
    const outTa = document.createElement('textarea');
    outTa.value = item.output || '';
    outTa.addEventListener('change', () => { item.output = outTa.value; Store.mutateSilent(() => {}, { skipRefresh: true }); });
    outLabel.appendChild(outTa);
    grid.appendChild(outLabel);

    const firstLabel = document.createElement('label');
    firstLabel.className = 'full';
    firstLabel.innerHTML = '<span>第一次输出（twice 选项）</span>';
    const firstTa = document.createElement('textarea');
    firstTa.value = item.first || '';
    firstTa.addEventListener('change', () => { item.first = firstTa.value; Store.mutateSilent(() => {}, { skipRefresh: true }); });
    firstLabel.appendChild(firstTa);
    grid.appendChild(firstLabel);

    const secondLabel = document.createElement('label');
    secondLabel.className = 'full';
    secondLabel.innerHTML = '<span>第二次输出（twice 选项）</span>';
    const secondTa = document.createElement('textarea');
    secondTa.value = item.second || '';
    secondTa.addEventListener('change', () => { item.second = secondTa.value; Store.mutateSilent(() => {}, { skipRefresh: true }); });
    secondLabel.appendChild(secondTa);
    grid.appendChild(secondLabel);

    const flagsLabel = document.createElement('label');
    flagsLabel.className = 'full';
    flagsLabel.innerHTML = '<span>add 标记（逗号分隔，例如 FLAG_SHELF, CLUE_HOLLOW）</span>';
    const flagsInput = document.createElement('input');
    flagsInput.value = (item.add || []).join(',');
    flagsInput.addEventListener('change', () => { item.add = flagsInput.value.split(/[,，]/).map(s => s.trim()).filter(Boolean); Store.mutateSilent(() => {}, { skipRefresh: true }); });
    flagsLabel.appendChild(flagsInput);
    grid.appendChild(flagsLabel);

    const checks = document.createElement('div');
    checks.className = 'esc-edit-grid';
    ['dynamic', 'twice', 'once'].forEach(k => {
      const l = document.createElement('label');
      l.innerHTML = '<span>' + { dynamic: '动态出现', twice: '二次触发', once: '只可分析一次' }[k] + '</span>';
      const c = document.createElement('input');
      c.type = 'checkbox';
      c.checked = !!item[k];
      c.addEventListener('change', () => { item[k] = c.checked; Store.mutateSilent(() => {}, { skipRefresh: true }); });
      l.appendChild(c);
      checks.appendChild(l);
    });
    grid.appendChild(checks);

    body.appendChild(grid);
    const saveBtn = document.createElement('button');
    saveBtn.className = 'primary';
    saveBtn.textContent = '完成（自动保存）';
    saveBtn.addEventListener('click', () => { selItemId = null; renderDesign(); });
    body.appendChild(saveBtn);
  }

  function updateDesignStatus(data) {
    const el = $('#esc-design-status');
    if (!el) return;
    const items = (data.menus || []).reduce((s, m) => s + (m.items || []).length, 0);
    el.textContent = (data.menus || []).length + ' 菜单 · ' + items + ' 选项';
  }

  function validateData(data) {
    const errors = [];
    if (!data) return ['没有谜题数据'];
    const ids = new Set((data.menus || []).map(m => m.id));
    (data.menus || []).forEach(m => {
      if (!m.name) errors.push('菜单缺少名称（id=' + m.id + '）');
      (m.items || []).forEach(it => {
        if (!it.text) errors.push('菜单「' + m.name + '」存在空文本选项');
        if (it.kind === 'menu' && !it.to) errors.push('选项「' + it.text + '」是 menu 类型但没有 to');
        if (it.kind === 'menu' && it.to && !ids.has(it.to)) errors.push('选项「' + it.text + '」指向不存在的菜单 ' + it.to);
        if (it.kind === 'back' && !m.back) errors.push('选项「' + it.text + '」是返回类型，但菜单「' + m.name + '」没有 back');
        if (it.when != null && typeof it.when !== 'object') errors.push('选项「' + it.text + '」的 when 不是对象');
      });
    });
    if (!(data.menus || []).some(m => m.root)) errors.push('缺少根菜单（root:true）');
    if (data.puzzle && !data.puzzle.answer) errors.push('解谜缺少 answer');
    if (data.globalLeave && !data.globalLeave.text) errors.push('globalLeave 缺少 text');
    return errors;
  }

  function addMenu() {
    const data = dataOf();
    if (!data) return;
    const name = prompt('新菜单名称：', '新菜单');
    if (!name || !name.trim()) return;
    const id = 'menu_' + Date.now().toString(36);
    Store.mutate('新增谜题菜单', () => {
      data.menus.push({ id, name: name.trim(), back: 'main', items: [{ id: 'item_' + Date.now().toString(36), text: '看看别的', kind: 'back' }] });
    });
    selMenuId = id;
    renderDesign();
  }

  function addItem() {
    const data = dataOf();
    const menu = menuById(data, selMenuId);
    if (!menu) return;
    Store.mutate('新增谜题选项', () => {
      menu.items = menu.items || [];
      menu.items.push({ id: 'item_' + Date.now().toString(36), text: '新选项', kind: 'puzzle', output: '' });
    });
    renderDesign();
  }

  function duplicateItem() {
    const data = dataOf();
    const menu = menuById(data, selMenuId);
    const item = menu && (menu.items || []).find(it => it.id === selItemId);
    if (!item) { U.toast('请先选中一个选项', 'err'); return; }
    Store.mutate('复制谜题选项', () => {
      const copy = JSON.parse(JSON.stringify(item));
      copy.id = 'item_' + Date.now().toString(36);
      copy.text = item.text + ' 副本';
      menu.items.splice(menu.items.indexOf(item) + 1, 0, copy);
    });
    renderDesign();
  }

  function deleteItem() {
    const data = dataOf();
    const menu = menuById(data, selMenuId);
    const item = menu && (menu.items || []).find(it => it.id === selItemId);
    if (!item) { U.toast('请先选中一个选项', 'err'); return; }
    if (!confirm('删除选项「' + item.text + '」？')) return;
    Store.mutate('删除谜题选项', () => {
      menu.items.splice(menu.items.indexOf(item), 1);
    });
    selItemId = null;
    renderDesign();
  }

  function validateUI() {
    const errors = validateData(dataOf());
    const box = $('#esc-errors');
    if (box) {
      box.innerHTML = '';
      if (!errors.length) box.innerHTML = '<div class="esc-ok">数据校验通过。</div>';
      else errors.forEach(e => {
        const d = document.createElement('div');
        d.className = 'esc-error';
        d.textContent = e;
        box.appendChild(d);
      });
    }
    U.toast(errors.length ? '有 ' + errors.length + ' 个问题' : '校验通过', errors.length ? 'err' : 'ok');
  }

  /* ============================================================
     五、数据（JSON）视图
     ============================================================ */

  function renderSource() {
    const data = dataOf();
    const ta = $('#esc-source');
    if (!ta) return;
    ta.value = data ? JSON.stringify(data, null, 2) : '';
    $('#esc-errors').innerHTML = '';
  }

  function applySource() {
    const ta = $('#esc-source');
    const f = Store.activeFile();
    if (!f || f.engine !== 'escape') return;
    try {
      const obj = JSON.parse(ta.value);
      const errors = validateData(obj);
      Store.mutate('应用谜题数据', () => { f.escape = Store.normalizeEscape(obj); });
      $('#esc-errors').innerHTML = errors.length
        ? errors.map(e => '<div class="esc-error">' + U.escapeHtml(e) + '</div>').join('')
        : '<div class="esc-ok">已应用，校验通过。</div>';
      U.toast('已应用谜题数据', errors.length ? 'err' : 'ok');
      rt = null;
      renderSource();
    } catch (e) {
      $('#esc-errors').innerHTML = '<div class="esc-error">' + U.escapeHtml(e.message) + '</div>';
      U.toast('JSON 解析失败：' + e.message, 'err');
    }
  }

  function exportSource() {
    const f = Store.activeFile();
    const data = dataOf();
    if (!data) return;
    U.download((f.name || '谜题') + '.json', JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
  }

  /* ============================================================
     六、装配 / 引擎切换
     ============================================================ */

  function show(tabName) {
    const data = dataOf();
    if (!data) {
      if (tabName === 'escape-play') renderPlayEmpty('这个文件没有密室逃脱数据：请在「📝 数据」页粘贴谜题 JSON，或点下面的按钮载入谜题A示例。');
      else if (tabName === 'escape-design') renderPlayEmpty('这个文件没有密室逃脱数据。');
      else if (tabName === 'escape-source') renderSource();
      return;
    }
    if (tabName === 'escape-play') {
      // 每次进入试玩页都从当前谜题开头开始：状态不跨标签页残留，
      // 避免“上一把找到了隐藏”污染“这一把没找”的条件判断。
      start();
    } else if (tabName === 'escape-design') {
      renderDesign();
    } else if (tabName === 'escape-source') {
      renderSource();
    }
  }

  function onProject() {
    rt = null;
    selMenuId = null;
    selItemId = null;
    const f = Store.activeFile();
    if (f && f.engine === 'escape') show('escape-play');
  }

  function init() {
    $('#esc-restart').addEventListener('click', start);
    $('#esc-save').addEventListener('click', savePlay);
    $('#esc-load').addEventListener('click', loadPlay);
    $('#esc-vars').addEventListener('click', () => {
      const p = $('#esc-state-panel');
      p.hidden = !p.hidden;
      renderStatePanel();
    });
    $('#esc-toggle-project').addEventListener('click', () => { if (window.Projects) Projects.togglePanel(); });
    $('#esc-add-menu').addEventListener('click', addMenu);
    $('#esc-add-item').addEventListener('click', addItem);
    $('#esc-duplicate-item').addEventListener('click', duplicateItem);
    $('#esc-delete-item').addEventListener('click', deleteItem);
    $('#esc-validate').addEventListener('click', validateUI);
    $('#esc-design-toggle-project').addEventListener('click', () => { if (window.Projects) Projects.togglePanel(); });
    $('#esc-source-validate').addEventListener('click', applySource);
    $('#esc-source-export').addEventListener('click', exportSource);
    $('#esc-source-toggle-project').addEventListener('click', () => { if (window.Projects) Projects.togglePanel(); });
  }

  return {
    init, show, onProject, start,
    sampleEscape, validateData, condOK, freshRuntime,
  };
})();
