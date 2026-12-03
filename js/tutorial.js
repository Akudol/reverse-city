// 逆流之城 · 教学关（固定关卡 + 分步提示）
(function (RC) {
  'use strict';
  const F = RC.F;

  const P = {
    seed: 0, difficulty: 'tutorial', tutorial: true,
    city: '盐灯镇',
    disaster: { name: '黑潮', text: '黑潮越过海堤，一夜之间吞没了整座小镇。' },
    days: 5, dayCap: 3, sand: 7, par: 5,
    chars: [
      { id: 'c0', name: '阿岚', role: '钟楼看守的女儿', desc: '十四岁，总在钟楼顶上看海。' },
      { id: 'c1', name: '老铁', role: '铁匠', desc: '手臂粗得像缆绳，从不惹事。' },
      { id: 'c2', name: '白鸦', role: '船夫', desc: '知道每一条水道。' },
      { id: 'c3', name: '莫先生', role: '商人', desc: '欠了外地人一大笔钱，最近夜里睡不着。' },
    ],
    init: [F.has('c1', '撬棍'), F.has('c3', '金币'), F.has('c2', '船票'), F.has('c3', '粮仓钥匙'), F.drv('c3')],
    traces: [
      { type: 'need', fact: F.w('tower_down') },
      { type: 'need', fact: F.w('boat_gone') },
      { type: 'need', fact: F.w('granary_empty'), exact: 3 },
      { type: 'forbid', fact: F.w('gate_open') },
    ],
    rescue: { must: 'c0', optional: [] },
    witness: [
      { tpl: 'dig_tower', b: { A: 'c1' }, day: 5 },
      { tpl: 'flee_boat', b: { A: 'c0' }, day: 5 },
      { tpl: 'bribe', b: { A: 'c3', B: 'c1' }, day: 4 },
      { tpl: 'hand_over', b: { A: 'c2', B: 'c0', X: '船票' }, day: 4 },
      { tpl: 'smuggle_grain', b: { A: 'c3' }, day: 3 },
    ],
  };
  P.traces.forEach((t) => { t.text = RC.traceText(P, t); });
  RC.TUTORIAL = P;

  const has = (g, tpl, pred) => g.placements.some((p) => p.tpl === tpl && (!pred || pred(p)));

  // 根据局面给出当前这一步的提示
  RC.tutorialCoach = function (g) {
    const d = g.day;
    const tower = has(g, 'dig_tower') || has(g, 'blow_tower');
    const boat = has(g, 'flee_boat');
    if (d === 5) {
      if (!tower && !boat) {
        return `<b>欢迎，逆时者。</b>盐灯镇已经毁了。左边是你在废墟里看到的<b>痕迹</b>，它们都是铁定的事实。<br>
          时间在这里<b>倒着走</b>：你现在站在最后一天（第 5 天），要一天天往回安排"发生过的事"，让每条痕迹都有原因。<br>
          👉 先点左边的痕迹 <b>「钟楼塌成了一堆碎石」</b>，看看有哪些事件能解释它。`;
      }
      if (tower && !boat) {
        return `很好。注意右边多出了两条<b>前提</b>：老铁要有撬棍（这是城中旧事，已经成立 ✓），还要"有动手的理由"——这条还开着。<br>
          前提必须在<b>更早的日子</b>成立，所以今天没法解决它，留到之后。<br>
          👉 现在点左下的 <b>「救出阿岚」</b>。结局没写阿岚的下落，这就是你能改变的空白。`;
      }
      if (boat) {
        return `阿岚驾船离开，同时也解释了痕迹「港口少了一艘船」——一件事可以闭合好几条线。<br>
          离城是阿岚的<b>结局</b>：从此她不能再出现。但第 1～4 天她还在城里，还能去做别的事——比如先拿到船票。<br>
          👉 今天能做的都做了，点顶部的 <b>「← 回到第 4 天」</b>。`;
      }
    }
    if (d === 4) {
      const bribe = g.st.needs.some((n) => n.fact === F.drv('c1') && n.closedBy !== null);
      const ticket = g.st.needs.some((n) => n.fact === F.has('c0', '船票') && n.closedBy !== null);
      if (!bribe || !ticket) {
        return `第 4 天。右边还开着两条前提：<b>老铁的动机</b>、<b>阿岚的船票</b>。点一条前提，就能看到能满足它的事件。<br>
          提示：莫先生手里有金币，白鸦手里有船票（看下面的人物档案）。每个人每天只能出现在一个地方。`;
      }
      return `两条前提都闭合了。还剩一条痕迹：<b>「第 3 天，粮仓里一粒米都不剩」</b>——它写明了日期，只能在第 3 天解释。<br>
        👉 点 <b>「← 回到第 3 天」</b>。`;
    }
    if (d === 3 && !has(g, 'smuggle_grain') && !has(g, 'give_grain')) {
      return `点痕迹「粮仓」，看看谁能做这件事。莫先生走投无路，又有粮仓钥匙……<br>
        另外留意那条<b>禁忌</b>：「城门从里面闩得死死的」——任何会打开城门的事都不能发生。`;
    }
    if (g.openNeeds(false).length === 0) {
      return `所有痕迹都有了原因，所有前提都闭合了，阿岚也活了下来。<br>
        👉 点顶部的 <b>「封存时间线」</b> 完成教学。正式的城有 12 天、更多人物，还有可选的拯救目标和有限的<b>时之沙</b>（可安排的事件数）。`;
    }
    return `继续：每条红色的前提都要在第 1 天结束前闭合。卡住了可以点 <b>撤销</b>。`;
  };
})(globalThis.RC = globalThis.RC || {});
