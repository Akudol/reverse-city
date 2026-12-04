// 逆流之城 · 界面
// 用词约定（全程统一）：
//   线索 —— 废墟里留下的事实，每条都要找到原因
//   条件 —— 一件事要做成，事先得成立的事（比如"老铁有撬棍"）；还缺的条件只能在更早的日子补上
//   救人 —— 结局没写到的人，可以让他们活下来
(function () {
  'use strict';
  const RC = globalThis.RC;
  const $ = (s) => document.querySelector(s);
  const SAVE_KEY = 'rc-save-v1';
  const TUT_KEY = 'rc-tutorial-done';
  const FATE_WORD = { dead: '死在', fled: '离开了城', hidden: '躲进了地窖' };

  let G = null;          // 当前对局
  let meta = null;       // { mode: 'tutorial'|'gen', seed, diff, ended }
  let selNeed = null;    // 选中的待办 id
  let coachMin = false;
  let pinned = false;    // 玩家是否手动选了某一项
  let scheduleOpen = true;

  const nm = (id) => RC.charName(G.puzzle, id);
  const ft = (f) => RC.factText(f, nm);
  const evLabel = (e) => RC.eventLabel(G.puzzle, e.tpl, e.b);
  const evText = (tpl, b) => RC.TPL[tpl].text(b, nm);

  // ---------------- 存档 ----------------
  function save() {
    if (!G) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(Object.assign({}, meta, G.toSave()))); } catch (e) { /* 忽略 */ }
  }
  function loadSave() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; }
  }

  function startGame(m, saved) {
    meta = Object.assign({ ended: false }, m);
    const pz = meta.mode === 'tutorial' ? RC.TUTORIAL : RC.generate(meta.seed, meta.diff);
    G = new RC.Game(pz, saved);
    selNeed = null; coachMin = false;
    save();
    render();
    if (!saved) showIntro();
    else closeModal();
  }

  // ---------------- 工具 ----------------
  const isOpen = (n) => n.closedBy === null;
  const canToday = (n) => isOpen(n) && (n.exact ? n.exact === G.day : n.before > G.day);
  function reqState(f) {
    if (G.init.has(f)) return 'have';
    if (G.ctx.forbids.has(f)) return 'never';
    if (/^(secret|trait|hate)\|/.test(f)) return 'never';
    return 'miss';
  }
  function needTitle(n) {
    if (n.src === 'trace') return G.puzzle.traces[n.traceIdx].text.replace(/^第 \d+ 天，/, '');
    if (n.src === 'rescue') return `救出${nm(RC.parseFact(n.fact)[1])}`;
    return ft(n.fact);
  }
  function needKind(n) {
    if (n.src === 'trace') return '线索';
    if (n.src === 'rescue') return '救人';
    return '条件';
  }
  function whenText(n) {
    if (n.exact) return `只能在第 ${n.exact} 天`;
    if (n.before > G.puzzle.days) return '';
    return `要在第 ${n.before} 天以前`;
  }
  function doneText(n) {
    if (n.closedBy === 'init') return '本来就有';
    const e = G.st.events[n.closedBy];
    return `第 ${e.day} 天：${evLabel(e)}`;
  }
  let toastTimer = null;
  function toast(msg, good) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = good ? 'good' : '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), good ? 1800 : 3200);
  }

  // 今天有没有至少一个能用的办法
  function hasWayToday(n) {
    return optionList(n).some((x) => !x.reason);
  }

  // 待办分组
  function groups() {
    const all = G.st.needs;
    const open = all.filter(isOpen);
    const today = [], later = [], doomed = [];
    for (const n of open) {
      if (G.doomReason(n)) doomed.push(n);
      else if (canToday(n) && (n.exact || hasWayToday(n))) today.push(n);
      else later.push(n);
    }
    const tut = G.puzzle.tutorial;
    // 教学关的顺序跟着引导走：先钟楼，再救阿岚，最后才是港口的船
    const rank = tut
      ? (n) => (n.exact === G.day ? 0 : n.src === 'trace' && n.traceIdx === 0 ? 1 : n.src === 'rescue' ? 2 : n.src === 'trace' ? 3 : 4)
      : (n) => (n.exact === G.day ? 0 : n.src === 'trace' ? 1 : n.src === 'rescue' ? (n.optional ? 3 : 2) : 4);
    today.sort((a, b) => rank(a) - rank(b) || a.id - b.id);
    later.sort((a, b) => b.before - a.before);
    const done = all.filter((n) => !isOpen(n) && n.closedBy !== 'init');
    return { today, later, doomed, done };
  }

  // ---------------- 渲染 ----------------
  function render() {
    document.body.classList.toggle('nogame', !G);
    if (!G) return;
    const gr = groups();
    // 默认选中今天第一件要处理的事；玩家自己点过的就保持不动
    const cur = selNeed !== null ? G.st.needs[selNeed] : null;
    if (!cur || (!pinned && !canToday(cur))) selNeed = gr.today.length ? gr.today[0].id : (cur && (pinned || isOpen(cur)) ? cur.id : null);
    renderHeader();
    renderTodo(gr);
    renderOptions();
    renderSchedule();
    renderCoach();
  }

  function renderHeader() {
    const P = G.puzzle;
    const diff = P.tutorial ? '教学' : RC.DIFF[P.difficulty].label;
    $('#cityline').textContent = `${P.city} · ${diff}`;
    $('#daynum').textContent = `第 ${G.day} 天`;
    const left = G.sandLeft();
    const sand = $('#sand');
    sand.innerHTML = `还能安排<b>${left}</b>件事`;
    sand.classList.toggle('low', left <= 2);
    sand.title = `这一局最多安排 ${P.sand} 件事，已经用了 ${P.sand - left} 件`;
    const noOpen = G.openNeeds(false).length === 0;
    const next = $('#btnNext');
    if (G.day > 1 && !noOpen) { next.textContent = `今天安排好了 → 去第 ${G.day - 1} 天`; next.classList.remove('hidden'); }
    else next.classList.add('hidden');
    $('#btnDone').classList.toggle('hidden', !(G.day === 1 || noOpen));
    $('#btnUndo').disabled = G.history.length === 0;
  }

  function itemHTML(n, cls) {
    const t = G.puzzle.traces[n.traceIdx];
    let badge = '';
    if (n.src === 'trace' && t.exact) badge = `<span class="badge">第 ${t.exact} 天</span>`;
    if (n.src === 'rescue') badge = n.optional ? '<span class="badge gray">可以救</span>' : '<span class="badge red">一定要救</span>';
    let note = '';
    if (cls === 'done') note = '✓ ' + doneText(n);
    else if (cls === 'doom') note = '✗ ' + G.doomReason(n);
    else if (cls === 'later') note = whenText(n) || (canToday(n) ? '今天做不到，更早的哪天都行' : '更早的哪天都行');
    else if (n.exact && !hasWayToday(n)) note = '<span style="color:var(--bad)">今天已经做不到了，看看右边的原因</span>';
    else if (typeof n.src === 'number') {
      const e = G.st.events[n.src];
      note = `因为第 ${e.day} 天${evLabel(e)}`;
    } else if (n.exact) note = whenText(n);
    const sel = selNeed === n.id ? ' sel' : '';
    return `<li class="item ${cls}${sel}" data-need="${n.id}"><div class="txt"><span class="kind">${needKind(n)}</span>${badge}${needTitle(n)}</div>${note ? `<div class="note">${note}</div>` : ''}</li>`;
  }

  function renderTodo(gr) {
    let h = '';
    h += `<div class="group"><h2>今天要处理 <span class="muted">点一项，右边会列出办法</span></h2>`;
    if (gr.today.length) h += `<ul class="list">${gr.today.map((n) => itemHTML(n, 'today')).join('')}</ul>`;
    else if (!gr.later.length && !gr.doomed.length && G.openNeeds(false).length === 0) h += `<div class="empty-ok">都交代清楚了，可以点右上角「完成」。</div>`;
    else h += `<div class="muted">今天没有能处理的事了，去前一天吧。</div>`;
    h += '</div>';
    if (gr.doomed.length) {
      h += `<div class="group"><h2 style="color:var(--bad)">已经办不到了 <span class="muted">只能撤销之前的安排</span></h2><ul class="list">${gr.doomed.map((n) => itemHTML(n, 'doom')).join('')}</ul></div>`;
    }
    if (gr.later.length) {
      h += `<div class="group"><h2>往前几天再处理 <span class="muted">它们得发生在更早的日子</span></h2><ul class="list">${gr.later.map((n) => itemHTML(n, 'later')).join('')}</ul></div>`;
    }
    const forbids = G.puzzle.traces.filter((t) => t.type === 'forbid');
    if (forbids.length) {
      h += `<div class="group"><h2>不能发生的事 <span class="muted">线索说它们没发生过</span></h2>${forbids.map((t) => `<div class="forbid">🚫 ${t.text}</div>`).join('')}</div>`;
    }
    if (gr.done.length) {
      h += `<details class="group"><summary>已经交代清楚的（${gr.done.length}）</summary><ul class="list">${gr.done.map((n) => itemHTML(n, 'done')).join('')}</ul></details>`;
    }
    $('#todo').innerHTML = h;
  }

  // 这一项是为了满足哪些更晚的条件（一路往上追）
  function ancestorFacts(n) {
    const facts = new Set([n.fact]);
    const seen = new Set();
    const stack = [n];
    while (stack.length) {
      const cur = stack.pop();
      if (typeof cur.src !== 'number' || seen.has(cur.src)) continue;
      seen.add(cur.src);
      for (const id of G.st.events[cur.src].closes) { const m = G.st.needs[id]; facts.add(m.fact); stack.push(m); }
    }
    return facts;
  }

  function optionList(n) {
    const out = [];
    const anc = ancestorFacts(n);
    for (const o of G.producersOf(n.fact)) {
      const tpl = RC.TPL[o.tpl];
      const reason = G.canPlace(o.tpl, o.b);
      const reqs = tpl.req(o.b).map((f) => ({ f, s: reqState(f) }));
      const never = reqs.find((r) => r.s === 'never');
      const loop = reqs.find((r) => r.s === 'miss' && anc.has(r.f));
      const also = tpl.prod(o.b).filter((f) => f !== n.fact);
      const cost = reqs.filter((r) => r.s === 'miss').length;
      out.push({ o, tpl, reason: reason || (never ? (G.ctx.forbids.has(never.f) ? `需要「${ft(never.f)}」，但这件事不能发生` : `需要「${ft(never.f)}」，但城里没有这回事`) : loop ? `又需要「${ft(loop.f)}」，绕回原来的问题了` : null), reqs, also, cost });
    }
    out.sort((a, b) => (!!a.reason - !!b.reason) || (a.cost - b.cost));
    return out;
  }

  function renderOptions() {
    const box = $('#options');
    const n = selNeed !== null ? G.st.needs[selNeed] : null;
    if (!n) {
      box.innerHTML = G.openNeeds(false).length === 0
        ? `<div class="blank">都交代清楚了。点右上角「完成」。</div>`
        : G.day > 1
          ? `<div class="blank">第 ${G.day} 天能做的都做完了。<br>点右上角「今天安排好了 → 去第 ${G.day - 1} 天」。</div>`
          : `<div class="blank">已经是第 1 天了，左边还有没处理完的事。可以撤销回去调整。</div>`;
      return;
    }
    const kind = needKind(n);
    const title = kind === '线索' ? `谁让这件事发生的？` : kind === '救人' ? `怎样让${nm(RC.parseFact(n.fact)[1])}活下来？` : `怎样让「${ft(n.fact)}」成立？`;
    let h = `<div class="opt-head"><h3>${title}</h3><div class="muted">${needTitle(n)}${whenText(n) ? ' · ' + whenText(n) : ''}</div></div>`;
    if (!isOpen(n)) { box.innerHTML = h + `<p class="blank">✓ 已经交代清楚：${doneText(n)}</p>`; return; }
    const doom = G.doomReason(n);
    if (doom) { box.innerHTML = h + `<p class="blank" style="color:var(--bad)">✗ ${doom}。只能撤销之前的安排来补救。</p>`; return; }
    if (!canToday(n)) {
      const msg = n.exact && n.exact < G.day
        ? `这条线索只能安排在第 ${n.exact} 天，到那天再来处理。`
        : `这是第 ${n.before} 天那件事需要的条件，得发生在<b>更早</b>的日子。先去前一天再处理。`;
      box.innerHTML = h + `<p class="blank">${msg}</p>`;
      return;
    }
    const list = optionList(n);
    const ok = list.filter((x) => !x.reason);
    const bad = list.filter((x) => x.reason);
    h += `<div class="legend">第 ${G.day} 天可以这样安排。 <span class="have">✓ 已经具备</span>　<span class="miss">○ 还缺，之后要在更早的日子补上</span></div>`;
    if (!ok.length) h += `<p class="blank">第 ${G.day} 天没有办法做到。看看下面的原因，或者撤销之前的安排。</p>`;
    else {
      const card = (x) => {
        const needs = x.reqs.length
          ? x.reqs.map((r) => (r.s === 'have' ? `<span class="have">✓ ${ft(r.f)}</span>` : `<span class="miss">○ ${ft(r.f)}</span>`)).join('')
          : '<span class="have">不需要别的条件</span>';
        const also = x.also.length ? `<div class="needs">${x.also.map((f) => `<span class="also">顺带：${ft(f)}</span>`).join('')}</div>` : '';
        return `<div class="opt"><div class="t"><span class="loc">${RC.locOf(x.tpl, x.o.b)}</span>${evText(x.o.tpl, x.o.b)}</div>
          <div class="needs">${needs}</div>${also}
          <div class="row"><button data-opt="${list.indexOf(x)}">就这么安排</button></div></div>`;
      };
      const SHOW = 4;
      h += `<div class="opts">${ok.slice(0, SHOW).map(card).join('')}</div>`;
      if (ok.length > SHOW) h += `<details style="margin-top:10px"><summary>其他办法（${ok.length - SHOW}）</summary><div class="opts">${ok.slice(SHOW).map(card).join('')}</div></details>`;
    }
    if (bad.length) {
      h += `<details style="margin-top:10px"><summary>今天做不到的办法（${bad.length}）</summary><ul class="cant">${
        bad.map((x) => `<li>${evText(x.o.tpl, x.o.b)} <span class="why">— ${x.reason}</span></li>`).join('')}</ul></details>`;
    }
    box.innerHTML = h;
    box._list = list;
  }

  function chipText(e, cid) {
    const b = e.b, isA = b.A === cid;
    switch (e.tpl) {
      case 'hand_over': return isA ? `交出【${b.X}】` : `收到【${b.X}】`;
      case 'steal': return isA ? `扒走【${b.X}】` : `被扒走【${b.X}】`;
      case 'bribe': return isA ? `收买${nm(b.B)}` : `被${nm(b.A)}收买`;
      case 'threaten': return isA ? `胁迫${nm(b.B)}` : `被${nm(b.A)}胁迫`;
      case 'eavesdrop': return isA ? `偷听${nm(b.B)}` : '去告解';
      case 'murder_hate': case 'murder_hire': return isA ? `毒杀${nm(b.B)}` : '被毒死';
      default: return RC.TPL[e.tpl].name;
    }
  }

  function profile(c) {
    const out = [];
    for (const f of G.puzzle.init) {
      const p = RC.parseFact(f);
      if (p[1] === c.id) out.push(ft(f));
    }
    return `${c.name}（${c.role}）\n${c.desc}\n\n一开始：${out.length ? out.join('，') : '一无所有'}`;
  }

  function renderSchedule() {
    const P = G.puzzle, st = G.st;
    let h = `<div class="head"><h3>日程表</h3><span class="muted">谁哪天在哪。一个人一天只能做一件事。</span><button id="btnSched">${scheduleOpen ? '收起' : '展开'}</button></div>`;
    if (!scheduleOpen) { $('#schedule').innerHTML = h; return; }
    h += '<div class="tlwrap"><table id="timeline"><thead><tr><th class="who"></th>';
    for (let d = 1; d <= P.days; d++) {
      const full = (st.dayCount[d] || 0) >= P.dayCap;
      h += `<th class="${d === G.day ? 'today' : d > G.day ? 'future' : ''}">第${d}天${full ? '<span class="full">满了</span>' : ''}</th>`;
    }
    h += '</tr></thead><tbody>';
    for (const c of P.chars) {
      const fate = st.fates[c.id];
      let tag = '';
      if (c.id === P.rescue.must) tag = ' <span class="badge red">救</span>';
      else if (P.rescue.optional.includes(c.id)) tag = ' <span class="badge gray">救</span>';
      h += `<tr><th class="who" title="${profile(c)}"><div class="n">${c.name}${tag}</div><div class="r">${c.role}</div></th>`;
      for (let d = 1; d <= P.days; d++) {
        const cls = [d === G.day ? 'today' : d > G.day ? 'future' : ''];
        if (fate && d > fate.day) cls.push('gone');
        const pid = st.slots[d] && st.slots[d][c.id];
        let inner = '';
        if (pid !== undefined) {
          const e = st.events[pid];
          const tpl = RC.TPL[e.tpl];
          const fc = tpl.fate && e.b[tpl.fate.who] === c.id ? ` fate-${tpl.fate.type}` : '';
          const rm = d === G.day ? ' removable' : '';
          inner = `<div class="chip${fc}${rm}" data-pid="${pid}" title="${evText(e.tpl, e.b)}"><span class="l">${e.loc}</span>${chipText(e, c.id)}${rm ? `<button class="x" data-rm="${pid}" title="撤掉这件事">×</button>` : ''}</div>`;
        }
        h += `<td class="${cls.join(' ')}">${inner}</td>`;
      }
      h += '</tr>';
    }
    h += '</tbody></table></div>';
    $('#schedule').innerHTML = h;
    $('#timeline').style.minWidth = (P.days * 54 + 92) + 'px';
    const th = document.querySelector('#timeline thead th.today');
    const wrap = document.querySelector('.tlwrap');
    if (th && (th.offsetLeft + th.offsetWidth > wrap.scrollLeft + wrap.clientWidth || th.offsetLeft < wrap.scrollLeft + 92)) {
      wrap.scrollLeft = th.offsetLeft - wrap.clientWidth / 2;
    }
  }

  function renderCoach() {
    const el = $('#coach');
    if (!G.puzzle.tutorial || meta.ended) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.innerHTML = `<div class="ct"><span>教学</span><button id="coachToggle">${coachMin ? '展开' : '收起'}</button></div>` +
      (coachMin ? '' : `<div>${RC.tutorialCoach(G)}</div>`);
  }

  // ---------------- 弹窗 ----------------
  function openModal(html) { $('#modalCard').innerHTML = html; $('#modal').classList.remove('hidden'); $('#moreMenu').classList.add('hidden'); }
  function closeModal() { $('#modal').classList.add('hidden'); }

  function showMenu() {
    const sv = loadSave();
    const tutDone = localStorage.getItem(TUT_KEY);
    const canContinue = sv && !sv.ended;
    openModal(`
      <div class="title-big">逆流之城</div>
      <div class="title-sub">城已经毁了。倒着走回过去，弄清它是怎么毁的，<br>再想办法救下几个人。</div>
      <div class="modes">
        ${canContinue ? `<button class="mode" data-act="continue"><b>继续</b><span>${sv.mode === 'tutorial' ? '教学' : RC.DIFF[sv.diff].label} · 第 ${sv.day} 天</span></button>` : ''}
        <button class="mode${tutDone ? '' : ' first'}" data-act="tutorial"><b>教学</b><span>${tutDone ? '' : '第一次玩从这里开始 · '}5 天、4 个人，约 5 分钟</span></button>
        <button class="mode" data-act="new" data-diff="easy"><b>简单</b><span>12 天、5 个人，约 20 分钟</span></button>
        <button class="mode" data-act="new" data-diff="normal"><b>普通</b><span>12 天、6 个人，约 40 分钟</span></button>
        <button class="mode" data-act="new" data-diff="hard"><b>困难</b><span>12 天、7 个人，每天最多 2 件事</span></button>
      </div>
      <details style="margin-top:14px"><summary>更多</summary>
        <div class="seedrow">用编号开局（和朋友玩同一座城）：<input id="seedIn" type="number" min="1" placeholder="随机">
          <select id="diffIn"><option value="easy">简单</option><option value="normal" selected>普通</option><option value="hard">困难</option></select>
          <button data-act="seed">开始</button></div>
        <div class="seedrow"><button data-act="rules">规则</button>${G ? '<button data-act="close">返回游戏</button>' : ''}</div>
      </details>
    `);
  }

  function rulesHTML() {
    return `<h2>规则</h2>
      <h3>怎么玩</h3>
      <ul>
        <li>城在最后一天夜里毁了，废墟里留下了几条<b>线索</b>。</li>
        <li>你从最后一天开始，<b>一天一天往回走</b>，给每条线索安排一个原因：谁、在哪、做了什么。</li>
        <li>每件事都需要一些<b>条件</b>，比如"老铁有撬棍"。已经具备的打 ✓；还缺的打 ○，要在<b>更早</b>的日子补上。</li>
        <li>走到第 1 天时，所有线索都有了原因、所有条件都补上了、一定要救的人活下来了——就成功了。</li>
      </ul>
      <h3>要注意</h3>
      <ul>
        <li>一个人一天只能做一件事。</li>
        <li>人死了或离开了城，之后的日子就不能再出现。</li>
        <li>同一件事只会发生一次，比如钟楼只能塌一次。</li>
        <li>写了日期的线索，只能安排在那一天。</li>
        <li>"不能发生的事"绝不能安排。</li>
        <li>整局能安排的事件数有限，看右上角"还能安排"。</li>
      </ul>
      <p class="muted">走错了随时可以撤销。卡住了可以在 ⋯ 菜单里点"提示一步"。</p>
      <div class="btns"><button class="primary" data-act="close">知道了</button></div>`;
  }

  function showIntro() {
    const P = G.puzzle;
    const opt = P.rescue.optional.map(nm).join('、');
    const nClues = P.traces.filter((t) => t.type === 'need').length;
    openModal(`<h2>${P.city}</h2>
      <p class="lead">第 ${P.days} 天夜里，${P.disaster.text}</p>
      <p>废墟里留下了 ${nClues} 条线索。从第 ${P.days} 天开始往回走，给每条线索找到原因。</p>
      <p>一定要救下：<b style="color:var(--gold)">${nm(P.rescue.must)}</b>${opt ? `。有余力的话，也可以救下：<b>${opt}</b>` : ''}。</p>
      <p class="muted">这一局最多能安排 ${P.sand} 件事。</p>
      <div class="btns"><button class="primary" data-act="close">开始</button>${P.tutorial ? '' : '<button data-act="rules">先看规则</button>'}</div>`);
  }

  function chronicleHTML() {
    const evs = G.st.events.slice().sort((a, b) => a.day - b.day);
    const P = G.puzzle;
    let h = '<div class="chron">';
    for (const e of evs) h += `<div><span class="d">第 ${e.day} 天</span>${evText(e.tpl, e.b)}</div>`;
    h += `<div><span class="d">那天夜里</span>${P.disaster.text}</div></div>`;
    return h;
  }

  function chainHTML() {
    const st = G.st;
    const seen = new Set();
    const nodeNeed = (n, depth) => {
      let cls = 'n-open', mark = '○', tail = '（还缺）';
      if (n.closedBy === 'init') { cls = 'n-have'; mark = '✓'; tail = '（本来就有）'; }
      else if (n.closedBy !== null) { cls = 'n-ok'; mark = '✓'; tail = ''; }
      let h = `<li><span class="${cls}">${mark} ${n.src === 'trace' || n.src === 'rescue' ? needTitle(n) : ft(n.fact)}${tail}</span>`;
      if (typeof n.closedBy === 'number' && depth < 12) {
        const e = st.events[n.closedBy];
        h += '<ul>';
        if (seen.has(e.pid)) h += `<li class="n-ev">← 第 ${e.day} 天：${evLabel(e)}（同上）</li>`;
        else {
          seen.add(e.pid);
          h += `<li><span class="n-ev">← 第 ${e.day} 天，${e.loc}：${evLabel(e)}</span>`;
          if (e.needIds.length) h += '<ul>' + e.needIds.map((id) => nodeNeed(st.needs[id], depth + 1)).join('') + '</ul>';
          h += '</li>';
        }
        h += '</ul>';
      }
      return h + '</li>';
    };
    let h = '<div class="chain"><ul>';
    st.needs.filter((n) => n.src === 'trace' || n.src === 'rescue').forEach((n) => { h += nodeNeed(n, 0); });
    return h + '</ul></div>';
  }

  function seal() {
    const ev = G.evaluate();
    const P = G.puzzle;
    if (ev.ok) {
      meta.ended = true; save();
      let stars = 1;
      if (ev.optSaved === ev.optTotal) stars++;
      if (ev.sandUsed <= P.par) stars++;
      const savedNames = [P.rescue.must].concat(P.rescue.optional.filter((c) => G.st.needs.some((n) => n.fact === RC.F.saved(c) && n.closedBy !== null))).map(nm);
      if (P.tutorial) localStorage.setItem(TUT_KEY, '1');
      renderCoach();
      openModal(`<h2>完成了！</h2>
        <div class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
        <p class="lead">每条线索都有了原因。${savedNames.join('、')}活了下来。</p>
        <p class="muted">${ev.optTotal ? `可以救的人救下了 ${ev.optSaved}/${ev.optTotal} · ` : ''}用了 ${ev.sandUsed} 件事（参考答案用了 ${P.par} 件）</p>
        <h3>这座城最后的 ${P.days} 天</h3>${chronicleHTML()}
        <div class="btns">
          ${P.tutorial ? '<button class="primary" data-act="new" data-diff="easy">开始第一座城（简单）</button>'
            : `<button class="primary" data-act="new" data-diff="${P.difficulty}">再来一座城</button>`}
          <button data-act="close">留下来看看</button>
          <button data-act="menu">主菜单</button></div>`);
    } else {
      const lines = ev.open.map((n) => `<li><span class="kind">${needKind(n)}</span>${needTitle(n)}${G.doomReason(n) ? ` <span style="color:var(--bad)">（${G.doomReason(n)}）</span>` : ''}</li>`).join('');
      openModal(`<h2 style="color:var(--bad)">还没完成</h2>
        <p class="lead">还有 ${ev.open.length} 件事没交代清楚：</p><ul>${lines}</ul>
        <p class="muted">可以撤销回去修改。</p>
        <div class="btns"><button class="primary" data-act="close">回去修改</button>
        <button data-act="restart">从头再来</button><button data-act="menu">主菜单</button></div>`);
    }
  }

  function hint() {
    const P = G.puzzle;
    const placed = new Set(G.placements.map((p) => p.day + p.tpl + JSON.stringify(p.b)));
    const cands = P.witness.filter((e) => e.day <= G.day && !placed.has(e.day + e.tpl + JSON.stringify(e.b)));
    const useful = (e) => RC.TPL[e.tpl].prod(e.b).some((f) => G.openNeeds(true).some((n) => n.fact === f));
    cands.sort((a, b) => (b.day === G.day) - (a.day === G.day) || useful(b) - useful(a) || b.day - a.day);
    const e = cands[0];
    G.hintsUsed++; save();
    if (!e) {
      openModal(`<h2>提示</h2><p>你的安排已经和参考答案走上了不同的路，这不一定是坏事。看看左边还有什么没处理，或者撤销几步。</p><div class="btns"><button class="primary" data-act="close">好</button></div>`);
      return;
    }
    const can = e.day === G.day ? G.canPlace(e.tpl, e.b) : `要到第 ${e.day} 天`;
    openModal(`<h2>提示</h2>
      <p class="lead">参考答案里，第 ${e.day} 天：${evText(e.tpl, e.b)}</p>
      <p class="muted">${can ? '现在还不能这么安排：' + can + '。' : '今天就可以这么安排。'}答案不止一种。</p>
      <div class="btns"><button class="primary" data-act="close">好</button></div>`);
  }

  // ---------------- 交互 ----------------
  function doUndo() { if (G && G.undo()) { selNeed = null; save(); render(); } }

  document.addEventListener('click', (ev) => {
    const t = ev.target;
    if (!t.closest('.more')) $('#moreMenu').classList.add('hidden');
    const act = t.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'close') { closeModal(); render(); return; }
      if (a === 'rules') { openModal(rulesHTML()); return; }
      if (a === 'menu') { showMenu(); return; }
      if (a === 'hint') { hint(); return; }
      if (a === 'chain') { openModal(`<h2>来龙去脉</h2><p class="muted">每条线索是怎么来的，一层层往前追。</p>${chainHTML()}<div class="btns"><button class="primary" data-act="close">关闭</button></div>`); return; }
      if (a === 'continue') { const sv = loadSave(); startGame({ mode: sv.mode, seed: sv.seed, diff: sv.diff }, sv); return; }
      if (a === 'tutorial') { startGame({ mode: 'tutorial', seed: 0, diff: 'tutorial' }); return; }
      if (a === 'new') { startGame({ mode: 'gen', seed: 1 + Math.floor(Math.random() * 999999), diff: act.dataset.diff }); return; }
      if (a === 'seed') {
        const s = parseInt($('#seedIn').value, 10);
        startGame({ mode: 'gen', seed: s > 0 ? s : 1 + Math.floor(Math.random() * 999999), diff: $('#diffIn').value });
        return;
      }
      if (a === 'restart') { startGame({ mode: meta.mode, seed: meta.seed, diff: meta.diff }); return; }
    }
    if (!G) return;
    if (t.id === 'btnSched') { scheduleOpen = !scheduleOpen; renderSchedule(); return; }
    if (t.id === 'coachToggle') { coachMin = !coachMin; renderCoach(); return; }
    const rm = t.closest('[data-rm]');
    if (rm) { const r = G.remove(+rm.dataset.rm); if (r) toast(r); else { save(); render(); } return; }
    const opt = t.closest('[data-opt]');
    if (opt) {
      const x = $('#options')._list[+opt.dataset.opt];
      const r = G.place(x.o.tpl, x.o.b);
      if (r) { toast(r); return; }
      pinned = false; save(); render();
      return;
    }
    const nd = t.closest('[data-need]');
    if (nd) { selNeed = +nd.dataset.need; pinned = true; render(); }
  });

  // 悬停待办时，高亮日程表里相关的事
  document.addEventListener('mouseover', (ev) => {
    const el = ev.target.closest('[data-need],[data-pid]');
    document.querySelectorAll('.chip.hl').forEach((c) => c.classList.remove('hl'));
    if (!el || !G) return;
    let pid = null;
    if (el.dataset.pid !== undefined) pid = +el.dataset.pid;
    else {
      const n = G.st.needs[+el.dataset.need];
      if (n) pid = typeof n.closedBy === 'number' ? n.closedBy : typeof n.src === 'number' ? n.src : null;
    }
    if (pid !== null) document.querySelectorAll(`.chip[data-pid="${pid}"]`).forEach((c) => c.classList.add('hl'));
  });

  $('#btnNext').onclick = () => {
    const r = G.advance();
    if (r) { toast(r); return; }
    selNeed = null; pinned = false; save(); render();
    toast(`现在是第 ${G.day} 天`, true);
  };
  $('#btnDone').onclick = () => seal();
  $('#btnUndo').onclick = () => doUndo();
  $('#btnMore').onclick = () => $('#moreMenu').classList.toggle('hidden');
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); doUndo(); }
    if (e.key === 'Escape' && G && !$('#modal').classList.contains('hidden')) closeModal();
  });

  // ---------------- 启动 ----------------
  const sv = loadSave();
  if (sv && !sv.ended) {
    try { startGame({ mode: sv.mode, seed: sv.seed, diff: sv.diff }, sv); showMenu(); }
    catch (e) { console.error('读取存档失败', e); localStorage.removeItem(SAVE_KEY); showMenu(); }
  } else {
    showMenu();
  }
  globalThis.RC_UI = { get game() { return G; }, startGame, seal, render };
})();
