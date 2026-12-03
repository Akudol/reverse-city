// 逆流之城 · 关卡生成器
// 思路：先随机规划出一条完整、自洽的时间线（参考解），再从它的结果里提取痕迹，
// 最后用真正的规则引擎把参考解从第 12 天倒着重放一遍，确认它在玩家规则下确实可解。
(function (RC) {
  'use strict';

  RC.DIFF = {
    easy:   { label: '见习', nChars: 5, deaths: [1, 1], world: [3, 3], optional: 1, forbids: [1, 1], exact: 1, slack: 5, cap: 3,
              maxDepth: 2, seedP: [0.3, 0.6, 1], decoys: 3, maxTraces: 8, events: [8, 15], extraFled: 0 },
    normal: { label: '正式', nChars: 6, deaths: [1, 2], world: [4, 5], optional: 2, forbids: [1, 2], exact: 2, slack: 3, cap: 3,
              maxDepth: 3, seedP: [0.2, 0.45, 0.75, 1], decoys: 4, maxTraces: 11, events: [14, 23], extraFled: 0.35 },
    hard:   { label: '大师', nChars: 7, deaths: [2, 2], world: [5, 6], optional: 2, forbids: [2, 2], exact: 3, slack: 2, cap: 2,
              maxDepth: 4, seedP: [0.15, 0.35, 0.6, 0.8, 1], decoys: 4, maxTraces: 13, events: [18, 28], extraFled: 0.5 },
  };

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  RC.mulberry32 = mulberry32;

  const DAYS = 12;
  const GOAL_WORLD = ['tower_down', 'granary_empty', 'gate_open', 'vault_broken', 'bell_melted', 'sewer_open', 'armory_raided', 'tavern_burned'];

  RC.generate = function (seed, diffKey) {
    const D = RC.DIFF[diffKey] || RC.DIFF.normal;
    for (let attempt = 0; attempt < 600; attempt++) {
      const rng = mulberry32((seed * 7919 + attempt * 104729) >>> 0);
      const pz = tryGen(rng, D, seed, diffKey);
      if (pz) { pz.attempts = attempt + 1; return pz; }
    }
    throw new Error('生成失败：seed=' + seed);
  };

  function tryGen(rng, D, seed, diffKey) {
    const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
    const pick = (arr) => arr[Math.floor(rng() * arr.length)];
    const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

    // ---- 人物 ----
    const roles = shuffle(RC.ROLES).slice(0, D.nChars);
    const names = shuffle(RC.NAMES).slice(0, D.nChars);
    const chars = roles.map((r, i) => ({ id: 'c' + i, name: names[i], role: r.role, desc: r.desc }));
    const ids = chars.map((c) => c.id);

    const skel = { days: DAYS, dayCap: D.cap, chars, traces: [], rescue: null };
    const order = shuffle(ids);
    const must = order[0];
    const nDeaths = ri(D.deaths[0], D.deaths[1]);
    const victims = order.slice(1, 1 + nDeaths);
    const others = order.slice(1 + nDeaths);

    const ctx = RC.makeCtx(skel);
    ctx.mustSave = must;
    const deathFacts = victims.map((v) => {
      const f = RC.F.dead(v, pick(RC.LOCS));
      ctx.deathTrace[v] = f;
      return f;
    });

    // ---- 规划状态 ----
    let plan = { st: RC.emptyState(), events: [], init: {}, prod: {} };
    const clone = () => JSON.parse(JSON.stringify(plan));
    let steps = 0;

    function commit(tpl, b, d) {
      RC.applyEvent(plan.st, tpl, b, d, plan.events.length);
      plan.events.push({ tpl: tpl.id, b, day: d });
      for (const f of tpl.prod(b)) (plan.prod[f] = plan.prod[f] || []).push(d);
    }

    function candidateDays(before, tpl) {
      if (tpl.onlyLast) return before > DAYS ? [DAYS] : [];
      const ds = [];
      for (let d = 1; d < before; d++) ds.push(d);
      return shuffle(ds).slice(0, 4);
    }

    function achieve(f, before, exact, depth) {
      if (++steps > 6000) return false;
      if (plan.init[f]) return true;
      const ds = plan.prod[f];
      if (ds && ds.some((d) => (exact ? d === exact : d < before))) return true;
      if (RC.isSeedable(f)) {
        const kind = RC.parseFact(f)[0];
        const forced = kind === 'secret' || kind === 'trait' || kind === 'hate' || depth >= D.maxDepth || before <= 1;
        if (forced || rng() < D.seedP[Math.min(depth, D.seedP.length - 1)]) { plan.init[f] = 1; return true; }
      }
      if (before <= 1) return false;
      let opts = shuffle(RC.producersOf(skel, f));
      // 扒窃太便宜，降低出现频率，让物品流转更多样
      opts = opts.filter((o) => o.tpl !== 'steal').concat(opts.filter((o) => o.tpl === 'steal' && rng() < 0.3)).slice(0, 8);
      for (const o of opts) {
        const tpl = RC.TPL[o.tpl];
        const days = exact ? [exact] : candidateDays(before, tpl);
        for (const d of days) {
          if (RC.check(ctx, plan.st, tpl, o.b, d)) continue;
          const snap = clone();
          commit(tpl, o.b, d);
          let ok = true;
          for (const rq of tpl.req(o.b)) {
            if (!achieve(rq, d, null, depth + 1)) { ok = false; break; }
          }
          if (ok) return true;
          plan = snap;
        }
      }
      return false;
    }

    // 1. 死亡痕迹
    for (const f of deathFacts) if (!achieve(f, DAYS + 1, null, 0)) return null;
    // 2. 必救目标
    if (!achieve(RC.F.saved(must), DAYS + 1, null, 0)) return null;
    // 3. 城市里的破坏
    const nWorld = ri(D.world[0], D.world[1]);
    const worldGoals = shuffle(GOAL_WORLD).filter((k) => !plan.prod[RC.F.w(k)]).slice(0, nWorld);
    for (const k of worldGoals) {
      if (plan.prod[RC.F.w(k)]) continue;
      if (!achieve(RC.F.w(k), DAYS + 1, null, 0)) return null;
    }
    // 4. 可选目标：从剩下的人里挑能救的
    const optional = [];
    for (const c of shuffle(others)) {
      if (optional.length >= D.optional) break;
      const snap = clone();
      steps = Math.min(steps, 3000);
      if (achieve(RC.F.saved(c), DAYS + 1, null, 0)) optional.push(c);
      else plan = snap;
    }
    if (optional.length < D.optional) return null;
    // 5. 偶尔让一个旁人"不知所踪"
    let vanished = null;
    const rest = others.filter((c) => !optional.includes(c));
    if (rest.length && rng() < D.extraFled) {
      const c = pick(rest);
      const snap = clone();
      steps = Math.min(steps, 3000);
      if (achieve(RC.F.saved(c), DAYS + 1, null, 0)) vanished = c; else plan = snap;
    }

    const n = plan.events.length;
    if (n < D.events[0] || n > D.events[1]) return null;

    // ---- 从参考解里提取痕迹 ----
    const prodDay = (f) => plan.prod[f][0];
    const needs = [];
    for (const f of Object.keys(plan.prod)) {
      const p = RC.parseFact(f);
      if (p[0] === 'w') needs.push({ type: 'need', fact: f });
    }
    deathFacts.forEach((f) => needs.push({ type: 'need', fact: f }));
    if (vanished) needs.push({ type: 'need', fact: RC.F.saved(vanished) });

    // 精确日期
    const exactPool = shuffle(needs.filter((t) => RC.parseFact(t.fact)[0] !== 'saved'));
    exactPool.slice(0, D.exact).forEach((t) => { t.exact = prodDay(t.fact); });

    // 禁忌：没有发生的事
    const notHappened = Object.keys(RC.WORLD).filter((k) => !plan.prod[RC.F.w(k)]);
    const nForbid = ri(D.forbids[0], D.forbids[1]);
    const forbids = shuffle(notHappened).slice(0, nForbid).map((k) => ({ type: 'forbid', fact: RC.F.w(k) }));

    const traces = shuffle(needs).concat(forbids);
    if (traces.length > D.maxTraces) return null;

    // ---- 城中旧事：参考解需要的 + 干扰项 ----
    const init = new Set(Object.keys(plan.init));
    for (let i = 0; i < D.decoys; i++) {
      const c = pick(ids);
      const r = rng();
      if (r < 0.45) init.add(RC.F.has(c, pick(RC.ITEMS)));
      else if (r < 0.6) init.add(RC.F.secret(c));
      else if (r < 0.75) { const o = pick(ids.filter((x) => x !== c)); init.add(RC.F.hate(c, o)); }
      else if (r < 0.88) init.add(RC.F.trait(c, pick(Object.keys(RC.TRAITS))));
      else init.add(RC.F.drv(c));
    }

    const disaster = pick(RC.DISASTERS);
    const puzzle = {
      seed, difficulty: diffKey, city: pick(RC.CITIES), disaster,
      days: DAYS, dayCap: D.cap, sand: n + D.slack, par: n,
      chars, init: Array.from(init).sort(), traces,
      rescue: { must, optional },
      witness: plan.events,
    };
    puzzle.traces.forEach((t) => { t.text = RC.traceText(puzzle, t); });

    if (!RC.verifyWitness(puzzle)) return null;
    return puzzle;
  }

  RC.traceText = function (puzzle, t) {
    const nm = (id) => RC.charName(puzzle, id);
    const p = RC.parseFact(t.fact);
    const when = t.exact ? `第 ${t.exact} 天，` : '';
    if (t.type === 'forbid') return RC.WORLD[p[1]].forbid;
    if (p[0] === 'w') return when + RC.WORLD[p[1]].text;
    if (p[0] === 'dead') return `${when}${nm(p[1])}死在${p[2]}。`;
    if (p[0] === 'saved') return `城里找不到${nm(p[1])}，也找不到${nm(p[1])}的尸体。`;
    return t.fact;
  };

  // 把参考解从最后一天倒着放进真正的对局里，确认合法且能通关
  RC.verifyWitness = function (puzzle, verbose) {
    const g = new RC.Game(puzzle);
    const byDay = {};
    puzzle.witness.forEach((e) => { (byDay[e.day] = byDay[e.day] || []).push(e); });
    for (let d = puzzle.days; d >= 1; d--) {
      g.day = d;
      for (const e of byDay[d] || []) {
        const r = g.place(e.tpl, e.b);
        if (r) { if (verbose) console.log('witness fail day', d, e.tpl, r); return false; }
      }
    }
    const ev = g.evaluate();
    if (!ev.ok || ev.optSaved !== ev.optTotal) {
      if (verbose) console.log('witness eval fail', ev.open.map((x) => x.fact));
      return false;
    }
    return true;
  };
})(globalThis.RC = globalThis.RC || {});
