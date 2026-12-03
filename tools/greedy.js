// 难度探针：一个"贪心玩家"每天优先闭合最紧迫的需求，选新增前提最少的事件。
// 如果贪心几乎总能赢，说明谜题太浅。node tools/greedy.js [数量]
const path = require('path');
['data', 'engine', 'generator', 'tutorial'].forEach((f) => require(path.join(__dirname, '..', 'js', f + '.js')));
const RC = globalThis.RC;

function greedy(pz, rng) {
  const g = new RC.Game(pz);
  for (let d = pz.days; d >= 1; d--) {
    g.day = d;
    let progress = true;
    while (progress) {
      progress = false;
      const open = g.openNeeds(true).filter((n) => (n.exact ? n.exact === d : n.before > d));
      open.sort((a, b) => (a.optional - b.optional) || ((a.exact ? 0 : 1) - (b.exact ? 0 : 1)) || (a.before - b.before));
      for (const n of open) {
        const opts = RC.producersOf(pz, n.fact).filter((o) => !g.canPlace(o.tpl, o.b));
        if (!opts.length) continue;
        const cost = (o) => RC.TPL[o.tpl].req(o.b).filter((f) => !g.init.has(f)).length + rng() * 0.5;
        opts.sort((a, b) => cost(a) - cost(b));
        if (!g.place(opts[0].tpl, opts[0].b)) { progress = true; break; }
      }
    }
  }
  const ev = g.evaluate();
  if (process.env.DIAG && !ev.ok) {
    const sandOut = ev.sandUsed >= ev.sand ? '[沙尽]' : '';
    const why = ev.open.map((n) => RC.parseFact(n.fact)[0] + (n.src === 'trace' ? '(痕迹)' : n.src === 'rescue' ? '(救)' : '') + (g.doomReason(n) ? ':' + g.doomReason(n).slice(0, 12) : ''));
    console.log(pz.difficulty, pz.seed, sandOut, why.join(' | '));
  }
  return ev;
}

const N = +process.argv[2] || 40;
for (const diff of ['easy', 'normal', 'hard']) {
  let win = 0, winAllOpt = 0;
  for (let s = 1; s <= N; s++) {
    const pz = RC.generate(s, diff);
    let best = null;
    for (let t = 0; t < 5; t++) {
      const ev = greedy(pz, RC.mulberry32(s * 31 + t));
      if (ev.ok && (!best || ev.optSaved > best.optSaved)) best = ev;
    }
    if (best) { win++; if (best.optSaved === best.optTotal) winAllOpt++; }
  }
  console.log(`[${diff}] 贪心(5次取优)通关 ${win}/${N}，且救下全部可选目标 ${winAllOpt}/${N}`);
}
