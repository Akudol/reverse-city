// 逆流之城 · 规则引擎
// 时间倒流：玩家从最后一天往第 1 天推进，每天安排事件。
// 事件的前提必须在"更早的日子"成立；第 1 天结束时所有必要前提都要闭合。
(function (RC) {
  'use strict';

  const FATE_WORD = { dead: '死', fled: '离开城', hidden: '躲进地窖' };

  // 根据谜题生成约束上下文（引擎与生成器共用 check）
  RC.makeCtx = function (puzzle) {
    const ctx = {
      days: puzzle.days,
      dayCap: puzzle.dayCap,
      forbids: new Set(),
      exactOf: {},
      deathTrace: {},
      savedTrace: new Set(),
      mustSave: puzzle.rescue ? puzzle.rescue.must : null,
      protect: new Set(),
      nm: (id) => RC.charName(puzzle, id),
    };
    (puzzle.traces || []).forEach((t) => {
      if (t.type === 'forbid') ctx.forbids.add(t.fact);
      else {
        if (t.exact) ctx.exactOf[t.fact] = t.exact;
        const p = RC.parseFact(t.fact);
        if (p[0] === 'dead') ctx.deathTrace[p[1]] = t.fact;
        if (p[0] === 'saved') ctx.savedTrace.add(p[1]);
      }
    });
    return ctx;
  };

  RC.charName = function (puzzle, id) {
    const c = puzzle.chars.find((x) => x.id === id);
    return c ? c.name : id;
  };

  function participants(tpl, b) { return tpl.roles.map((r) => b[r]); }

  // 检查能否在 day 安排该事件。返回 null 表示可以，否则返回中文原因。
  // st 需要: slots{day:{cid:pid}}, dayCount{day}, fates{cid:{type,day}}, uniqueProd{fact:{day}}
  RC.check = function (ctx, st, tpl, b, day) {
    const nm = ctx.nm;
    if (tpl.onlyLast && day !== ctx.days) return `只能安排在最后一天（第 ${ctx.days} 天）`;
    if ((st.dayCount[day] || 0) >= ctx.dayCap) return `第 ${day} 天已经排满了（一天最多 ${ctx.dayCap} 件事）`;
    const ps = participants(tpl, b);
    if (new Set(ps).size !== ps.length) return '同一个人不能既做这件事又被做这件事';
    const fateWho = tpl.fate ? b[tpl.fate.who] : null;
    for (const p of ps) {
      const slot = st.slots[day] && st.slots[day][p];
      if (slot !== undefined) return `${nm(p)}这天已经在${st.slotLoc[day][p]}了，一个人一天只能做一件事`;
      const f = st.fates[p];
      if (f && day >= f.day) return `${nm(p)}第 ${f.day} 天就已经${FATE_WORD[f.type]}了`;
    }
    if (fateWho) {
      if (st.fates[fateWho]) return `${nm(fateWho)}的下场已经定了`;
      for (const d in st.slots) {
        if (+d > day && st.slots[d][fateWho] !== undefined) {
          return `${nm(fateWho)}第 ${d} 天还要在${st.slotLoc[d][fateWho]}做事，不能更早${FATE_WORD[tpl.fate.type]}`;
        }
      }
    }
    for (const f of tpl.prod(b)) {
      const p = RC.parseFact(f);
      if (ctx.forbids.has(f)) return `不能发生：线索说「${RC.WORLD[p[1]].forbid.replace(/。$/, '')}」`;
      if (RC.isUnique(f) && st.uniqueProd[f]) return `这件事第 ${st.uniqueProd[f].day} 天已经发生过了，只会发生一次`;
      if (ctx.exactOf[f] && ctx.exactOf[f] !== day) return `线索写明这件事在第 ${ctx.exactOf[f]} 天`;
      if (p[0] === 'dead') {
        const x = p[1];
        if (x === ctx.mustSave) return `${nm(x)}是你一定要救的人`;
        if (ctx.protect.has(x)) return `${nm(x)}不能死`;
        if (ctx.savedTrace.has(x)) return `线索说${nm(x)}失踪了，没有死`;
        if (ctx.deathTrace[x] && ctx.deathTrace[x] !== f) {
          return `线索说${nm(x)}死在${RC.parseFact(ctx.deathTrace[x])[2]}`;
        }
      }
      if (p[0] === 'saved' && ctx.deathTrace[p[1]]) {
        return `线索说${nm(p[1])}死在${RC.parseFact(ctx.deathTrace[p[1]])[2]}`;
      }
    }
    return null;
  };

  // 往状态里写入一个事件（不做检查）
  RC.applyEvent = function (st, tpl, b, day, pid) {
    const loc = RC.locOf(tpl, b);
    st.slots[day] = st.slots[day] || {};
    st.slotLoc[day] = st.slotLoc[day] || {};
    for (const p of participants(tpl, b)) { st.slots[day][p] = pid; st.slotLoc[day][p] = loc; }
    st.dayCount[day] = (st.dayCount[day] || 0) + 1;
    if (tpl.fate) st.fates[b[tpl.fate.who]] = { type: tpl.fate.type, day, pid, loc };
    for (const f of tpl.prod(b)) if (RC.isUnique(f)) st.uniqueProd[f] = { day, pid };
  };

  RC.emptyState = () => ({ slots: {}, slotLoc: {}, dayCount: {}, fates: {}, uniqueProd: {} });

  // ================= 对局 =================
  class Game {
    constructor(puzzle, saved) {
      this.puzzle = puzzle;
      this.ctx = RC.makeCtx(puzzle);
      this.init = new Set(puzzle.init);
      this.placements = saved ? saved.placements.slice() : [];
      this.day = saved ? saved.day : puzzle.days;
      this.history = [];
      this.hintsUsed = saved ? saved.hintsUsed || 0 : 0;
      this.rebuild();
    }

    snapshot() { return { placements: this.placements.slice(), day: this.day }; }
    pushHistory() { this.history.push(this.snapshot()); if (this.history.length > 300) this.history.shift(); }
    undo() {
      const h = this.history.pop();
      if (!h) return false;
      this.placements = h.placements; this.day = h.day; this.rebuild();
      return true;
    }

    rebuild() {
      const st = RC.emptyState();
      st.events = [];
      st.needs = [];
      this.st = st;
      const P = this.puzzle;
      P.traces.forEach((t, i) => {
        if (t.type !== 'need') return;
        this.addNeed({ fact: t.fact, before: P.days + 1, exact: t.exact || null, src: 'trace', traceIdx: i, optional: false });
      });
      if (P.rescue) {
        this.addNeed({ fact: RC.F.saved(P.rescue.must), before: P.days + 1, src: 'rescue', optional: false, rescue: 'must' });
        P.rescue.optional.forEach((c) => this.addNeed({ fact: RC.F.saved(c), before: P.days + 1, src: 'rescue', optional: true, rescue: 'optional' }));
      }
      const pls = this.placements;
      this.placements = [];
      for (const pl of pls) this._apply(pl);
    }

    addNeed(n) {
      n.id = this.st.needs.length;
      n.closedBy = this.init.has(n.fact) ? 'init' : null;
      this.st.needs.push(n);
      return n;
    }

    _apply(pl) {
      const tpl = RC.TPL[pl.tpl];
      const pid = this.placements.length;
      this.placements.push(pl);
      const st = this.st;
      RC.applyEvent(st, tpl, pl.b, pl.day, pid);
      const prods = tpl.prod(pl.b);
      const ev = { pid, tpl: pl.tpl, b: pl.b, day: pl.day, loc: RC.locOf(tpl, pl.b), prods, needIds: [], closes: [] };
      st.events.push(ev);
      for (const f of prods) {
        for (const n of st.needs) {
          if (n.closedBy !== null || n.fact !== f) continue;
          if (n.exact ? n.exact === pl.day : n.before > pl.day) { n.closedBy = pid; ev.closes.push(n.id); }
        }
      }
      for (const f of tpl.req(pl.b)) {
        const n = this.addNeed({ fact: f, before: pl.day, src: pid, optional: false });
        ev.needIds.push(n.id);
      }
    }

    sandLeft() { return this.puzzle.sand - this.placements.length; }

    canPlace(tplId, b) {
      if (this.sandLeft() <= 0) return '能安排的事件已经用完了';
      return RC.check(this.ctx, this.st, RC.TPL[tplId], b, this.day);
    }

    place(tplId, b) {
      const r = this.canPlace(tplId, b);
      if (r) return r;
      this.pushHistory();
      this._apply({ tpl: tplId, b, day: this.day });
      return null;
    }

    // 只能移除当天的事件
    remove(pid) {
      const pl = this.placements[pid];
      if (!pl || pl.day !== this.day) return '只能撤掉今天安排的事';
      this.pushHistory();
      this.placements = this.placements.filter((_, i) => i !== pid);
      this.rebuild();
      return null;
    }

    advance() {
      if (this.day <= 1) return '已经是第 1 天了';
      this.pushHistory();
      this.day -= 1;
      return null;
    }

    openNeeds(includeOptional) {
      return this.st.needs.filter((n) => n.closedBy === null && (includeOptional || !n.optional));
    }

    // 某个未闭合前提是否已经不可能闭合
    doomReason(n) {
      if (n.closedBy !== null) return null;
      const st = this.st, nm = this.ctx.nm;
      if (n.exact) { if (n.exact > this.day) return `第 ${n.exact} 天已经过去了`; }
      else if (n.before <= 1) return '已经没有更早的日子了';
      else if (n.before - 1 < 1) return '已经没有更早的日子了';
      if (RC.isUnique(n.fact) && st.uniqueProd[n.fact]) return `这件事只会发生一次，已经安排在第 ${st.uniqueProd[n.fact].day} 天了，太晚`;
      const p = RC.parseFact(n.fact);
      if (p[0] === 'dead' || p[0] === 'saved') {
        const f = st.fates[p[1]];
        if (f) return `${nm(p[1])}第 ${f.day} 天已经${FATE_WORD[f.type]}了`;
      }
      // 前提要求在 before 之前成立，但当前日已经 >= before 之后无法再回到更早… 当前日总 <= before，故这里不判
      return null;
    }

    // 枚举所有能产生事实 f 的事件绑定
    producersOf(f) { return RC.producersOf(this.puzzle, f); }

    evaluate() {
      const open = this.openNeeds(false);
      const opt = this.st.needs.filter((n) => n.optional);
      const optSaved = opt.filter((n) => n.closedBy !== null).length;
      return {
        ok: open.length === 0,
        open,
        optSaved,
        optTotal: opt.length,
        sandUsed: this.placements.length,
        sand: this.puzzle.sand,
        par: this.puzzle.par,
      };
    }

    toSave() { return { placements: this.placements, day: this.day, hintsUsed: this.hintsUsed }; }
  }
  RC.Game = Game;

  // 枚举所有能产生事实 f 的绑定（与当前局面无关，只看谜题的人物/物品/地点）
  RC.producersOf = function (puzzle, f) {
    const out = [];
    const ids = puzzle.chars.map((c) => c.id);
    const p = RC.parseFact(f);
    for (const tpl of RC.TEMPLATES) {
      // 快速剪枝：根据事实类型预判
      const binds = enumerateBindings(tpl, ids, p);
      for (const b of binds) {
        if (tpl.prod(b).includes(f)) out.push({ tpl: tpl.id, b });
      }
    }
    return out;
  };

  function enumerateBindings(tpl, ids, p) {
    // 为了效率，用事实里出现的人物/物品/地点约束枚举范围
    const items = tpl.usesItem ? (p[0] === 'has' ? [p[2]] : []) : [null];
    const locs = tpl.usesLoc ? (p[0] === 'dead' ? [p[2]] : []) : [null];
    const res = [];
    const roles = tpl.roles;
    const rec = (i, b) => {
      if (i === roles.length) {
        for (const x of items) for (const y of locs) {
          const bb = Object.assign({}, b);
          if (x) bb.X = x;
          if (y) bb.Y = y;
          res.push(bb);
        }
        return;
      }
      for (const id of ids) {
        if (Object.values(b).includes(id)) continue;
        b[roles[i]] = id;
        rec(i + 1, b);
        delete b[roles[i]];
      }
    };
    rec(0, {});
    return res;
  }
  RC.enumerateBindings = enumerateBindings;

  // 事件的一句话描述
  RC.eventLabel = function (puzzle, tplId, b) {
    const tpl = RC.TPL[tplId];
    const nm = (id) => RC.charName(puzzle, id);
    const who = tpl.roles.map((r) => nm(b[r]));
    let s = tpl.name;
    if (tplId === 'hand_over') s = `${who[0]} → ${who[1]}：转交【${b.X}】`;
    else if (tplId === 'steal') s = `${who[0]} 扒窃 ${who[1]} 的【${b.X}】`;
    else if (tplId === 'bribe') s = `${who[0]} 收买 ${who[1]}`;
    else if (tplId === 'threaten') s = `${who[0]} 胁迫 ${who[1]}`;
    else if (tplId === 'eavesdrop') s = `${who[0]} 偷听 ${who[1]} 的告解`;
    else if (tplId === 'murder_hate' || tplId === 'murder_hire') s = `${who[0]} 毒杀 ${who[1]}（${tpl.name}）`;
    else s = `${who.join('、')}：${tpl.name}`;
    return s;
  };
})(globalThis.RC = globalThis.RC || {});
