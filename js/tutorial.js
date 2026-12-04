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
        return `盐灯镇已经毁了。左边列着废墟里留下的<b>线索</b>，每条都是真的发生过的事。<br>
          你要<b>倒着走</b>：现在是最后一天（第 5 天），然后是第 4 天、第 3 天……一路给每条线索找到原因。<br>
          👉 左边已经选中「钟楼塌成了一堆碎石」。在右边选一个办法——试试<b>老铁用撬棍掏空地基</b>。`;
      }
      if (tower && !boat) {
        return `做成一件事需要<b>条件</b>。老铁掏地基需要：✓ 有撬棍（本来就有），○ 愿意动手（还缺）。<br>
          还缺的条件只能在<b>更早</b>的日子补上，所以它出现在左边「往前几天再处理」里。<br>
          👉 现在点左边的「救出阿岚」。线索没提到她，所以你可以让她活下来。`;
      }
      if (boat) {
        return `阿岚坐船走了，还顺带解释了线索「港口少了一艘船」。<br>
          她离开城以后就不能再出场，但在第 1～4 天她还在城里。<br>
          👉 今天的事做完了，点右上角「今天安排好了 → 去第 4 天」。`;
      }
    }
    if (d === 4) {
      const bribe = g.st.needs.some((n) => n.fact === F.drv('c1') && n.closedBy !== null);
      const ticket = g.st.needs.some((n) => n.fact === F.has('c0', '船票') && n.closedBy !== null);
      if (!bribe || !ticket) {
        return `第 4 天。之前缺的两个条件现在能补了：<b>老铁愿意动手</b>、<b>阿岚有船票</b>。在左边点它们，右边会给出办法。<br>
          注意：一个人一天只能做一件事。`;
      }
      return `条件都补上了。还剩一条线索写了日期：「第 3 天，粮仓空了」，只能安排在第 3 天。<br>
        👉 点「今天安排好了 → 去第 3 天」。`;
    }
    if (d === 3 && !has(g, 'smuggle_grain') && !has(g, 'give_grain')) {
      return `莫先生有粮仓钥匙，又愿意动手……<br>
        也看一眼左下角的<b>不能发生的事</b>：城门是闩死的，所以任何打开城门的办法都不能用。`;
    }
    if (g.openNeeds(false).length === 0) {
      return `每条线索都有了原因，阿岚也活了下来。👉 点右上角「完成」。<br>
        之后的城有 12 天、更多人，能安排的事件数也有限（右上角「还能安排」），记得省着用。`;
    }
    return `左边「今天要处理」里还有事。走错了可以点「撤销」。`;
  };
})(globalThis.RC = globalThis.RC || {});
