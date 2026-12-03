// 批量生成关卡并验证：node tools/check.js [每档数量]
// 检查参考解可在规则引擎中重放通关、统计局面差异。
const path = require('path');
['data', 'engine', 'generator', 'tutorial'].forEach((f) => require(path.join(__dirname, '..', 'js', f + '.js')));
const RC = globalThis.RC;

const N = +process.argv[2] || 40;
let fail = 0;
for (const diff of ['easy', 'normal', 'hard']) {
  const sigs = new Set();
  const stats = { events: [], traces: [], attempts: [], ms: [] };
  const tplUse = {};
  for (let s = 1; s <= N; s++) {
    const t0 = Date.now();
    let pz;
    try { pz = RC.generate(s, diff); } catch (e) { fail++; console.log('GEN FAIL', diff, s, e.message); continue; }
    stats.ms.push(Date.now() - t0);
    if (!RC.verifyWitness(pz, true)) { fail++; console.log('VERIFY FAIL', diff, s); }
    stats.events.push(pz.par);
    stats.traces.push(pz.traces.length);
    stats.attempts.push(pz.attempts);
    pz.witness.forEach((e) => { tplUse[e.tpl] = (tplUse[e.tpl] || 0) + 1; });
    sigs.add(pz.traces.map((t) => t.type + t.fact.replace(/c\d/g, 'X')).sort().join(','));
  }
  const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
  const rng = (a) => `${Math.min(...a)}-${Math.max(...a)}`;
  console.log(`[${diff}] 事件数 avg ${avg(stats.events)} (${rng(stats.events)})  痕迹 avg ${avg(stats.traces)} (${rng(stats.traces)})  ` +
    `尝试 avg ${avg(stats.attempts)}  耗时 avg ${avg(stats.ms)}ms max ${Math.max(...stats.ms)}ms  不同痕迹组合 ${sigs.size}/${N}`);
  console.log('   模板使用:', Object.entries(tplUse).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ':' + v).join(' '));
}
if (RC.TUTORIAL) {
  console.log('教学关参考解:', RC.verifyWitness(RC.TUTORIAL, true) ? 'OK' : 'FAIL');
}
console.log(fail ? `失败 ${fail}` : '全部通过');
process.exit(fail ? 1 : 0);
