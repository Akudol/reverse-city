// 逆流之城 · 界面
(function () {
  'use strict';
  const RC = globalThis.RC;
  const $ = (s) => document.querySelector(s);
  const SAVE_KEY = 'rc-save-v1';
  const TUT_KEY = 'rc-tutorial-done';
  const FATE_WORD = { dead: '死在', fled: '离城', hidden: '藏进地窖' };

  let G = null;          // 当前对局
  let meta = null;       // { mode: 'tutorial'|'gen', seed, diff, ended }
  let selNeed = null;    // 选中的需求 id
  let tab = 'needs';
  let showInvalid = false;
  let coachMin = false;

  const nm = (id) => RC.charName(G.puzzle, id);
  const ft = (f) => RC.factText(f, nm);
  const tplName = (id) => RC.TPL[id].name;
  const evLabel = (e) => RC.eventLabel(G.puzzle, e.tpl, e.b);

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
    selNeed = null; showInvalid = false; coachMin = false;
    save();
    render();
    if (!saved) showIntro();
    else closeModal();
  }

  // ---------------- 工具 ----------------
  function closableToday(n) {
    return n.closedBy === null && (n.exact ? n.exact === G.day : n.before > G.day);
  }
  function reqStatus(f) {
    if (G.init.has(f)) return 'init';
    if (/^(secret|trait|hate)\|/.test(f)) return 'x';
    return 'new';
  }
  function deadlineText(n) {
    if (n.exact) return `必须发生在第 ${n.exact} 天`;
    if (n.before > G.puzzle.days) return '任意一天';
    return `须在第 ${n.before} 天之前成立`;
  }
  function closedText(n) {
    if (n.closedBy === 'init') return '城中旧事，早已成立';
    const e = G.st.events[n.closedBy];
    return `第 ${e.day} 天 · ${evLabel(e)}`;
  }
  let toastTimer = null;
  function toast(msg, good) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = good ? 'good' : '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), good ? 1800 : 3200);
  }

  // ---------------- 渲染 ----------------
  function render() {
    document.body.classList.toggle('nogame', !G);
    if (!G) return;
    renderHeader();
    renderLeft();
    renderTimeline();
    renderOptions();
    renderRight();
    renderChars();
    renderCoach();
  }

  function renderHeader() {
    const P = G.puzzle;
    const diff = P.tutorial ? '教学关' : RC.DIFF[P.difficulty].label;
    $('#cityline').textContent = `${P.city} · ${P.disaster.name}之后 · ${diff}${P.tutorial ? '' : ' · 种子 ' + P.seed}`;
    $('#daynum').innerHTML = `第 ${G.day} 天 <span style="font-size:13px;color:var(--dim)">/ ${P.days}</span>`;
    const used = G.placements.length;
    let pips = '';
    for (let i = 0; i < P.sand; i++) pips += `<i class="${i < P.sand - used ? '' : 'used'}"></i>`;
    $('#sand').innerHTML = pips;
    $('#sand').title = `时之沙：还能安排 ${P.sand - used} 件事（共 ${P.sand}）`;
    const adv = $('#btnAdvance');
    adv.classList.toggle('hidden', G.day <= 1);
    adv.textContent = `← 回到第 ${G.day - 1} 天`;
    const noOpen = G.openNeeds(false).length === 0;
    $('#btnSeal').classList.toggle('hidden', !(G.day === 1 || noOpen));
    $('#btnUndo').disabled = G.history.length === 0;
  }

  function traceNeed(i) { return G.st.needs.find((n) => n.src === 'trace' && n.traceIdx === i); }

  function needItemHTML(n, text, extra) {
    const doom = G.doomReason(n);
    const cls = ['item'];
    if (n.closedBy !== null) cls.push('done');
    else if (doom) cls.push('doom');
    if (selNeed === n.id) cls.push('sel');
    let metaLine = '';
    if (n.closedBy !== null) metaLine = `<div class="meta">✓ <b>${closedText(n)}</b></div>`;
    else metaLine = `<div class="meta">${deadlineText(n)}${closableToday(n) ? ' · <span style="color:var(--gold)">今天可以解决</span>' : ''}</div>`;
    return `<li class="${cls.join(' ')}" data-need="${n.id}">${extra || ''}<div class="txt">${text}</div>${metaLine}${doom ? `<div class="warn">✗ ${doom}</div>` : ''}</li>`;
  }

  function renderLeft() {
    const P = G.puzzle;
    let h = '';
    P.traces.forEach((t, i) => {
      if (t.type === 'forbid') {
        h += `<li class="item forbid"><div class="txt">🚫 ${t.text}</div><div class="meta">禁忌：这意味着某件事<b style="color:var(--bad)">绝不能发生</b></div></li>`;
        return;
      }
      const n = traceNeed(i);
      const badge = t.exact ? `<span class="badge">第 ${t.exact} 天</span>` : '';
      h += needItemHTML(n, `${badge}${t.text.replace(/^第 \d+ 天，/, '')}`);
    });
    $('#traces').innerHTML = h;
    let r = '';
    G.st.needs.filter((n) => n.src === 'rescue').forEach((n) => {
      const who = nm(RC.parseFact(n.fact)[1]);
      const badge = n.rescue === 'must' ? '<span class="badge bad">必须</span>' : '<span class="badge gray">可选</span>';
      r += needItemHTML(n, `${badge}救出${who}`);
    });
    $('#rescues').innerHTML = r;
  }

  function renderTimeline() {
    const P = G.puzzle, st = G.st;
    let h = '<thead><tr><th class="who"></th>';
    for (let d = 1; d <= P.days; d++) {
      const cls = d === G.day ? 'today' : d > G.day ? 'future' : 'past';
      h += `<th class="${cls}">第${d}天<span class="daycount">${st.dayCount[d] || 0}/${P.dayCap}</span></th>`;
    }
    h += '</tr></thead><tbody>';
    for (const c of P.chars) {
      const fate = st.fates[c.id];
      let tag = '';
      if (c.id === P.rescue.must) tag = '<span class="badge bad tag">必救</span>';
      else if (P.rescue.optional.includes(c.id)) tag = '<span class="badge gray tag">可选</span>';
      h += `<tr><th class="who"><div class="n">${c.name}</div><div class="r">${c.role}</div>${tag}</th>`;
      for (let d = 1; d <= P.days; d++) {
        const cls = [d === G.day ? 'today' : d > G.day ? 'future' : 'past'];
        if (fate && d > fate.day) cls.push('gone');
        const pid = st.slots[d] && st.slots[d][c.id];
        let inner = '';
        if (pid !== undefined) {
          const e = st.events[pid];
          const tpl = RC.TPL[e.tpl];
          const fc = tpl.fate && e.b[tpl.fate.who] === c.id ? ` fate-${tpl.fate.type}` : '';
          const rm = d === G.day ? ' removable' : '';
          inner = `<div class="chip${fc}${rm}" data-pid="${pid}" title="${evLabel(e)}"><span class="l">${e.loc}</span>${chipText(e, c.id)}${rm ? `<button class="x" data-rm="${pid}" title="撤回这件事">×</button>` : ''}</div>`;
        }
        h += `<td class="${cls.join(' ')}">${inner}</td>`;
      }
      h += '</tr>';
    }
    h += '</tbody>';
    $('#timeline').innerHTML = h;
    $('#timeline').style.minWidth = (P.days * 50 + 88) + 'px';
    const todayTh = document.querySelector('#timeline thead th.today');
    const wrap = $('#timelineWrap');
    if (todayTh && (todayTh.offsetLeft + todayTh.offsetWidth > wrap.scrollLeft + wrap.clientWidth || todayTh.offsetLeft < wrap.scrollLeft + 88)) wrap.scrollLeft = todayTh.offsetLeft - wrap.clientWidth / 2;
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

  function optionList(n) {
    const out = [];
    for (const o of G.producersOf(n.fact)) {
      const tpl = RC.TPL[o.tpl];
      const reason = G.canPlace(o.tpl, o.b);
      const reqs = tpl.req(o.b).map((f) => ({ f, s: reqStatus(f) }));
      const dead = reqs.some((r) => r.s === 'x');
      const also = tpl.prod(o.b).filter((f) => f !== n.fact);
      const cost = reqs.filter((r) => r.s === 'new').length;
      out.push({ o, tpl, reason, reqs, dead, also, cost });
    }
    out.sort((a, b) => (!!a.reason - !!b.reason) || (a.dead - b.dead) || (a.cost - b.cost));
    return out;
  }

  function renderOptions() {
    const box = $('#options');
    if (selNeed === null || !G.st.needs[selNeed]) {
      box.innerHTML = `<div class="opt-empty">点左边的<b>痕迹</b>或<b>拯救目标</b>，或右边的<b>前提</b>，看看第 ${G.day} 天能安排哪些事。<br>
        <span class="muted">前提必须在更早的日子成立；今天解决不了的，就回到前一天再处理。</span></div>`;
      return;
    }
    const n = G.st.needs[selNeed];
    let h = `<div class="opt-head"><h3>${ft(n.fact)}</h3><span class="sub">${deadlineText(n)}</span></div>`;
    if (n.closedBy !== null) {
      box.innerHTML = h + `<div class="opt-empty">✓ 已闭合：${closedText(n)}</div>`;
      return;
    }
    const doom = G.doomReason(n);
    if (doom) { box.innerHTML = h + `<div class="opt-empty" style="color:var(--bad)">✗ ${doom}。只能撤销之前的安排来补救。</div>`; return; }
    if (!closableToday(n)) {
      let msg;
      if (n.exact && n.exact < G.day) msg = `痕迹写明这件事发生在第 ${n.exact} 天。继续往回走，到第 ${n.exact} 天再安排。`;
      else msg = `这条前提是第 ${n.before} 天的事件带来的，必须在<b>更早</b>的日子成立。点「← 回到第 ${G.day - 1} 天」后再处理。`;
      box.innerHTML = h + `<div class="opt-empty">${msg}</div>`;
      return;
    }
    const list = optionList(n);
    const ok = list.filter((x) => !x.reason);
    const bad = list.filter((x) => x.reason);
    h = h.replace('</div>', `<label class="filters"><input type="checkbox" id="chkInvalid" ${showInvalid ? 'checked' : ''}> 显示今天做不了的选项（${bad.length}）</label></div>`);
    const shown = showInvalid ? list : ok;
    if (!shown.length) {
      box.innerHTML = h + `<div class="opt-empty">第 ${G.day} 天没有可行的安排。${bad.length ? '勾选上方查看原因。' : ''}</div>`;
      bindOptionEvents();
      return;
    }
    h += '<div class="opts">';
    shown.forEach((x, i) => {
      const reqs = x.reqs.map((r) => {
        if (r.s === 'init') return `<span class="r-init" title="城中旧事，已经成立">✓ ${ft(r.f)}</span>`;
        if (r.s === 'x') return `<span class="r-x" title="城中没有这回事，也没有任何事件能让它成立">✗ ${ft(r.f)}</span>`;
        return `<span class="r-new" title="会成为新的前提，要在更早的日子闭合">○ ${ft(r.f)}</span>`;
      }).join('');
      const also = x.also.map((f) => `<span class="r-also" title="这件事同时造成的结果">＋ ${ft(f)}</span>`).join('');
      h += `<div class="opt${x.reason ? ' bad' : ''}">
        <div class="t"><span class="loc">${RC.locOf(x.tpl, x.o.b)}</span>${RC.eventLabel(G.puzzle, x.o.tpl, x.o.b)}</div>
        <div class="reqs">${reqs || '<span class="r-init">无需前提</span>'}${also}</div>
        <div class="row">${x.reason ? `<span class="why">${x.reason}</span>` : x.dead ? '<span class="why">有无法达成的前提，会成为死路</span>' : '<span></span>'}
        <button data-opt="${list.indexOf(x)}" ${x.reason ? 'disabled' : ''}>安排</button></div></div>`;
    });
    h += '</div>';
    box.innerHTML = h;
    box._list = list;
    bindOptionEvents();
  }

  function bindOptionEvents() {
    const chk = $('#chkInvalid');
    if (chk) chk.onchange = () => { showInvalid = chk.checked; renderOptions(); };
  }

  function renderRight() {
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const body = $('#rightBody');
    if (tab === 'chain') { body.innerHTML = chainHTML(); return; }
    const pre = G.st.needs.filter((n) => typeof n.src === 'number');
    const open = pre.filter((n) => n.closedBy === null);
    const closed = pre.filter((n) => n.closedBy !== null);
    open.sort((a, b) => (!!G.doomReason(b) - !!G.doomReason(a)) || (closableToday(b) - closableToday(a)) || (b.before - a.before));
    let h = '';
    if (!open.length) h += `<div class="opt-empty">没有未闭合的前提。${G.openNeeds(false).length ? '' : '<br>所有线都闭合了，可以封存时间线。'}</div>`;
    h += '<ul class="list">';
    for (const n of open) {
      const src = G.st.events[n.src];
      h += needItemHTML(n, ft(n.fact)).replace('</li>', `<div class="from">来自：第 ${src.day} 天 · ${evLabel(src)}</div></li>`).replace('class="item', 'class="item need');
    }
    h += '</ul>';
    if (closed.length) {
      h += `<details><summary>已闭合（${closed.length}）</summary><ul class="list">`;
      for (const n of closed) h += needItemHTML(n, ft(n.fact));
      h += '</ul></details>';
    }
    body.innerHTML = h;
  }

  function chainHTML() {
    const st = G.st;
    const seen = new Set();
    const nodeNeed = (n, depth) => {
      let cls = 'n-open', txt = ft(n.fact), tail = '';
      if (n.closedBy === 'init') { cls = 'n-init'; tail = '（旧事）'; }
      else if (n.closedBy !== null) cls = 'n-ok';
      else tail = ` · ${deadlineText(n)}`;
      let h = `<li><span class="node ${cls}" data-need="${n.id}">${n.closedBy === null ? '○' : '✓'} ${txt}${tail}</span>`;
      if (typeof n.closedBy === 'number' && depth < 12) {
        const e = st.events[n.closedBy];
        h += '<ul>';
        if (seen.has(e.pid)) h += `<li><span class="node n-ev">第 ${e.day} 天 · ${evLabel(e)}（见上）</span></li>`;
        else {
          seen.add(e.pid);
          h += `<li><span class="node n-ev" data-pid="${e.pid}">第 ${e.day} 天 · ${e.loc} · ${evLabel(e)}</span>`;
          if (e.needIds.length) h += '<ul>' + e.needIds.map((id) => nodeNeed(st.needs[id], depth + 1)).join('') + '</ul>';
          h += '</li>';
        }
        h += '</ul>';
      }
      return h + '</li>';
    };
    let h = '<div class="chain">';
    G.puzzle.traces.forEach((t, i) => {
      if (t.type !== 'need') return;
      h += `<div class="root">${t.text}</div><ul>${nodeNeed(traceNeed(i), 0)}</ul>`;
    });
    st.needs.filter((n) => n.src === 'rescue').forEach((n) => {
      h += `<div class="root">${n.rescue === 'must' ? '【必须】' : '【可选】'}救出${nm(RC.parseFact(n.fact)[1])}</div><ul>${nodeNeed(n, 0)}</ul>`;
    });
    // 没有挂在任何根上的事件（例如解释的痕迹被撤回后留下的）
    const orphans = st.events.filter((e) => !seen.has(e.pid));
    if (orphans.length) {
      h += '<div class="root">其他事件（没有闭合任何线）</div><ul>';
      orphans.forEach((e) => { h += `<li><span class="node n-ev" data-pid="${e.pid}">第 ${e.day} 天 · ${evLabel(e)}</span></li>`; });
      h += '</ul>';
    }
    return h + '</div>';
  }

  function renderChars() {
    const P = G.puzzle;
    let h = '';
    for (const c of P.chars) {
      const facts = [];
      for (const f of G.puzzle.init) {
        const p = RC.parseFact(f);
        if (p[1] !== c.id) continue;
        if (p[0] === 'has') facts.push(`<span class="f item">【${p[2]}】</span>`);
        else if (p[0] === 'driven') facts.push('<span class="f">走投无路（已有动机）</span>');
        else if (p[0] === 'secret') facts.push('<span class="f">藏着秘密</span>');
        else if (p[0] === 'hate') facts.push(`<span class="f">憎恨${nm(p[2])}</span>`);
        else if (p[0] === 'knows') facts.push(`<span class="f">知道${nm(p[2])}的秘密</span>`);
        else if (p[0] === 'trait') facts.push(`<span class="f">${p[2] === '巧手' ? '巧手（会扒窃）' : p[2]}</span>`);
      }
      const fate = G.st.fates[c.id];
      let fateTxt = '';
      if (fate) fateTxt = `<div class="fate" style="color:${fate.type === 'dead' ? 'var(--bad)' : 'var(--ok)'}">第 ${fate.day} 天${FATE_WORD[fate.type]}${fate.type === 'dead' ? fate.loc : ''}</div>`;
      const must = c.id === P.rescue.must ? ' must' : '';
      h += `<div class="card${must}"><span class="n">${c.name}</span><span class="r">${c.role}</span><div class="d">${c.desc}</div>
        <div class="facts">${facts.join('') || '<span class="f">一无所有</span>'}</div>${fateTxt}</div>`;
    }
    $('#chars').innerHTML = h;
  }

  function renderCoach() {
    const el = $('#coach');
    if (!G.puzzle.tutorial || meta.ended) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.innerHTML = `<div class="ct"><span>教学 · 第 ${G.day} 天</span><button id="coachToggle">${coachMin ? '展开' : '收起'}</button></div>` +
      (coachMin ? '' : `<div>${RC.tutorialCoach(G)}</div>`);
    $('#coachToggle').onclick = () => { coachMin = !coachMin; renderCoach(); };
  }

  // ---------------- 弹窗 ----------------
  function openModal(html) { $('#modalCard').innerHTML = html; $('#modal').classList.remove('hidden'); }
  function closeModal() { $('#modal').classList.add('hidden'); }

  function showMenu() {
    const sv = loadSave();
    const tutDone = localStorage.getItem(TUT_KEY);
    const canContinue = sv && !sv.ended;
    openModal(`
      <div class="title-big">逆流之城</div>
      <div class="title-sub">结局已经写好，城一定会毁。<br>但结局没写到的空白里，你还能救下一些人。</div>
      <div class="modes">
        ${canContinue ? `<button class="mode" data-act="continue"><b>继续上一局</b><span>${sv.mode === 'tutorial' ? '教学关' : RC.DIFF[sv.diff].label + ' · 种子 ' + sv.seed} · 第 ${sv.day} 天</span></button>` : ''}
        <button class="mode" data-act="tutorial"><b>教学关${tutDone ? '' : '（第一次玩请从这里开始）'}</b><span>5 天、4 个人，一步步教你倒推因果，约 5 分钟。</span></button>
        <button class="mode" data-act="new" data-diff="easy"><b>见习</b><span>5 人、约 7 条痕迹、宽裕的时之沙。约 20 分钟。</span></button>
        <button class="mode" data-act="new" data-diff="normal"><b>正式</b><span>6 人、约 10 条痕迹，有禁忌和指定日期。约 40 分钟。</span></button>
        <button class="mode" data-act="new" data-diff="hard"><b>大师</b><span>7 人、更多痕迹，每天最多 2 件事，时之沙很紧。</span></button>
      </div>
      <div class="seedrow">指定种子：<input id="seedIn" type="number" min="1" placeholder="随机">
        <select id="diffIn"><option value="easy">见习</option><option value="normal" selected>正式</option><option value="hard">大师</option></select>
        <button data-act="seed">开始</button>
        <span style="margin-left:auto"><button data-act="rules">规则</button> ${G ? '<button data-act="close">返回</button>' : ''}</span></div>
    `);
  }

  function rulesHTML() {
    return `<h2>规则</h2>
      <p class="lead">城已经毁了。你是逆时者，从最后一天往回走，为废墟里的每一条痕迹安排"原因"。</p>
      <h3>一天的流程</h3>
      <ul>
        <li>你站在某一天（从第 12 天开始）。点一条<b>痕迹</b>、<b>拯救目标</b>或<b>前提</b>，选择当天发生的事件来解释它。</li>
        <li>每个事件都带着<b>前提</b>（比如"老铁持有撬棍""老铁有了动手的理由"）。前提必须在<b>更早的日子</b>成立——同一天不行。</li>
        <li>前提有三种状态：<span class="r-init">✓ 城中旧事</span> 开局就成立；<span class="r-new">○ 新前提</span> 要靠更早的事件闭合；<span class="r-x">✗ 死路</span> 城里根本没有这回事。</li>
        <li>今天安排完了，点「← 回到前一天」。<b>时间只能往回走</b>，已经过去的日子会被写定（可以撤销）。</li>
      </ul>
      <h3>约束</h3>
      <ul>
        <li><b>不能分身</b>：每个人每天只能出现在一个地方、做一件事。</li>
        <li><b>结局唯一</b>：一个人死去或离城后，之后的日子里不能再出现。所以如果你在第 10 天安排他做事，就不能让他在第 6 天离城。</li>
        <li><b>只发生一次</b>：钟楼只能塌一次、下水道只能挖开一次……想用它的人，必须排在它之后。</li>
        <li><b>带日期的痕迹</b>只能在那一天解释；<b>禁忌</b>（🚫）描述的事情绝不能发生。</li>
        <li>每天最多发生的事件数有限（时间线上方的 n/上限）；整局能安排的事件总数是<b>时之沙</b>。</li>
      </ul>
      <h3>胜负</h3>
      <ul>
        <li>到第 1 天封存时间线时，所有痕迹都有原因、所有前提都闭合、<b>必救目标</b>活了下来（离城或藏身）——成功。</li>
        <li>任何一条线没闭合——<b>时间线崩塌</b>。你可以撤销回去修改。</li>
        <li>额外救下<b>可选目标</b>、少用时之沙，会得到更高的评价。卡住时可以求助「神谕」，它会透露参考解里的一件事。</li>
      </ul>
      <div class="btns"><button class="primary" data-act="close">知道了</button></div>`;
  }

  function showIntro() {
    const P = G.puzzle;
    const must = nm(P.rescue.must);
    const opt = P.rescue.optional.map(nm).join('、');
    openModal(`<h2>${P.city}</h2>
      <p class="lead">第 ${P.days} 天夜里，${P.disaster.text}</p>
      <p>你在废墟中醒来，逆着时间往回走。废墟里留下了 ${P.traces.length} 条痕迹，它们都会成真——但痕迹没写到的地方，还有空白。</p>
      <p>你必须救下 <b style="color:var(--gold)">${must}</b>${opt ? `，也可以试着救下 <b>${opt}</b>` : ''}。</p>
      <p class="muted">时之沙：${P.sand} 件事。参考解用了 ${P.par} 件。</p>
      <div class="btns"><button class="primary" data-act="close">开始回溯</button><button data-act="rules">先看规则</button></div>`);
  }

  function chronicleHTML() {
    const evs = G.st.events.slice().sort((a, b) => a.day - b.day);
    const P = G.puzzle;
    let h = '<div class="chron">';
    for (const e of evs) h += `<div><span class="d">第 ${e.day} 天</span>${RC.TPL[e.tpl].text(e.b, nm)}</div>`;
    h += `<div><span class="d">第 ${P.days} 夜</span>${P.disaster.text}</div></div>`;
    return h;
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
      openModal(`<h2>时间线已封存</h2>
        <div class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
        <p class="lead">所有痕迹都找到了原因。${savedNames.join('、')}活了下来。</p>
        <p class="muted">可选目标 ${ev.optSaved}/${ev.optTotal} · 用了 ${ev.sandUsed} 件事（参考解 ${P.par}）· 神谕 ${G.hintsUsed} 次</p>
        <h3>这座城最后的 ${P.days} 天</h3>${chronicleHTML()}
        <div class="btns">
          ${P.tutorial ? '<button class="primary" data-act="new" data-diff="easy">去第一座城（见习）</button><button data-act="new" data-diff="normal">直接挑战正式</button>'
            : `<button class="primary" data-act="new" data-diff="${P.difficulty}">再来一座城</button>`}
          <button data-act="view">留下来看看时间线</button>
          <button data-act="menu">菜单</button></div>`);
    } else {
      const lines = ev.open.map((n) => {
        const d = G.doomReason(n);
        return `<li>${n.src === 'trace' ? '痕迹' : n.src === 'rescue' ? '拯救' : '前提'}：${ft(n.fact)}${d ? ` <span style="color:var(--bad)">（${d}）</span>` : ''}</li>`;
      }).join('');
      openModal(`<h2 style="color:var(--bad)">时间线崩塌</h2>
        <p class="lead">还有 ${ev.open.length} 条线没有闭合，因果撑不住了。</p><ul>${lines}</ul>
        <p class="muted">可以撤销回去修改——崩塌不会写进存档。</p>
        <div class="btns"><button class="primary" data-act="close">回到时间线修改</button>
        <button data-act="restart">从第 ${P.days} 天重来</button><button data-act="menu">菜单</button></div>`);
    }
  }

  function hint() {
    const P = G.puzzle;
    const placed = new Set(G.placements.map((p) => p.day + p.tpl + JSON.stringify(p.b)));
    const cands = P.witness.filter((e) => e.day <= G.day && !placed.has(e.day + e.tpl + JSON.stringify(e.b)));
    // 优先：今天就能放、且能闭合某条开着的线
    const useful = (e) => RC.TPL[e.tpl].prod(e.b).some((f) => G.openNeeds(true).some((n) => n.fact === f));
    cands.sort((a, b) => (b.day === G.day) - (a.day === G.day) || useful(b) - useful(a) || b.day - a.day);
    const e = cands[0];
    G.hintsUsed++; save();
    if (!e) {
      openModal(`<h2>神谕</h2><p>神谕沉默了。你的时间线已经和参考解走上了不同的路——这不一定是坏事。试试撤销，或者看看右边哪条前提还开着。</p><div class="btns"><button class="primary" data-act="close">好</button></div>`);
      return;
    }
    const can = e.day === G.day ? G.canPlace(e.tpl, e.b) : '还没到那一天';
    openModal(`<h2>神谕</h2>
      <p class="lead">在参考解里，第 ${e.day} 天：${RC.TPL[e.tpl].text(e.b, nm)}</p>
      <p class="muted">${can ? '（现在还不能这么安排：' + can + '）' : '今天就可以这么安排。'} 你的时间线不必和参考解一样，条条道路都可以通向同一个结局。</p>
      <div class="btns"><button class="primary" data-act="close">好</button></div>`);
  }

  // ---------------- 交互 ----------------
  document.addEventListener('click', (ev) => {
    const t = ev.target;
    const act = t.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'close' || a === 'view') { closeModal(); if (a === 'view') render(); return; }
      if (a === 'rules') { openModal(rulesHTML()); return; }
      if (a === 'menu') { showMenu(); return; }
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
    const rm = t.closest('[data-rm]');
    if (rm) { const r = G.remove(+rm.dataset.rm); if (r) toast(r); else { save(); render(); } return; }
    const opt = t.closest('[data-opt]');
    if (opt) {
      const x = $('#options')._list[+opt.dataset.opt];
      const r = G.place(x.o.tpl, x.o.b);
      if (r) { toast(r); return; }
      const n = G.st.needs[selNeed];
      if (n && n.closedBy !== null) selNeed = null;
      save(); render();
      return;
    }
    const nd = t.closest('[data-need]');
    if (nd) { selNeed = +nd.dataset.need; showInvalid = false; render(); return; }
    const tb = t.closest('.tab');
    if (tb) { tab = tb.dataset.tab; renderRight(); }
  });

  // 悬停高亮来源事件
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

  $('#btnAdvance').onclick = () => {
    const r = G.advance();
    if (r) { toast(r); return; }
    selNeed = null; save(); render();
    toast(`时间退回到第 ${G.day} 天`, true);
  };
  $('#btnSeal').onclick = () => seal();
  $('#btnUndo').onclick = () => { if (G.undo()) { selNeed = null; save(); render(); } };
  $('#btnHint').onclick = () => hint();
  $('#btnRules').onclick = () => openModal(rulesHTML());
  $('#btnMenu').onclick = () => showMenu();
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'z' && G) { e.preventDefault(); if (G.undo()) { selNeed = null; save(); render(); } }
    if (e.key === 'Escape' && G && !$('#modal').classList.contains('hidden')) closeModal();
  });

  // ---------------- 启动 ----------------
  const sv = loadSave();
  if (sv && !sv.ended) {
    try { startGame({ mode: sv.mode, seed: sv.seed, diff: sv.diff }, sv); showMenu(); }
    catch (e) { localStorage.removeItem(SAVE_KEY); showMenu(); }
  } else {
    showMenu();
  }
  globalThis.RC_UI = { get game() { return G; }, startGame, seal, render };
})();
