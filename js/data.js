// 逆流之城 · 内容数据：地点、物品、世界事实、事件模板、人物池
(function (RC) {
  'use strict';

  RC.LOCS = ['钟楼', '港口', '粮仓', '城门', '金库', '神庙', '军械库', '下水道', '酒馆', '暗巷'];
  RC.ITEMS = ['金币', '火药', '毒药', '撬棍', '船票', '粮仓钥匙', '城门钥匙', '神庙钥匙', '军械库钥匙'];

  // 世界事实：废墟里能看到的东西。text 用于"必须为真"的痕迹，forbid 用于"必须不发生"的痕迹。
  RC.WORLD = {
    tower_down:    { short: '钟楼倒塌',   text: '钟楼塌成了一堆碎石。',            forbid: '钟楼依然矗立，一砖未少。' },
    granary_empty: { short: '粮仓被搬空', text: '粮仓里一粒米都不剩。',            forbid: '粮仓的米堆得满满当当。' },
    gate_open:     { short: '城门被打开', text: '城门的门闩是从里面拔掉的。',      forbid: '城门从里面闩得死死的。' },
    vault_broken:  { short: '金库被撬',   text: '金库的铁门被撬开了。',            forbid: '金库的铁门完好，封条未动。' },
    bell_melted:   { short: '铜钟被熔',   text: '神庙的铜钟不见了，炉膛里有铜渣。', forbid: '神庙的铜钟还挂在原处。' },
    sewer_open:    { short: '下水道挖通', text: '下水道的铁栅栏被挖开了。',        forbid: '下水道的铁栅栏完好无损。' },
    armory_raided: { short: '军械库被搬空', text: '军械库的火药桶全空了。',        forbid: '军械库的火药一桶不少。' },
    tavern_burned: { short: '酒馆被烧',   text: '酒馆只剩焦黑的梁柱。',            forbid: '酒馆完好，连窗纸都没破。' },
    boat_gone:     { short: '少了一艘船', text: '港口少了一艘船。',                forbid: '港口的船一艘不少。' },
    crypt_used:    { short: '地窖有人藏过', text: '神庙地窖里有人藏身过的痕迹。',  forbid: '神庙地窖里空无一人，积灰未动。' },
  };

  // ---------- 事实字符串 ----------
  const F = RC.F = {
    has: (a, x) => `has|${a}|${x}`,
    drv: (a) => `driven|${a}`,
    knows: (a, b) => `knows|${a}|${b}`,
    secret: (a) => `secret|${a}`,
    hate: (a, b) => `hate|${a}|${b}`,
    trait: (a, t) => `trait|${a}|${t}`,
    w: (k) => `w|${k}`,
    dead: (x, y) => `dead|${x}|${y}`,
    saved: (x) => `saved|${x}`,
  };
  RC.parseFact = (f) => f.split('|');
  // 只能发生一次的事实
  RC.isUnique = (f) => f !== 'w|crypt_used' && /^(w|dead|saved)\|/.test(f);
  // 生成器可以直接写进"城中旧事"的事实
  RC.isSeedable = (f) => /^(has|driven|knows|secret|hate|trait)\|/.test(f);

  RC.TRAITS = {
    '仁慈': '心怀仁慈',
    '巧手': '手很巧，偷东西不会被发觉',
  };

  // 把事实翻译成中文
  RC.factText = function (f, nm) {
    const p = RC.parseFact(f);
    switch (p[0]) {
      case 'has': return `${nm(p[1])}持有【${p[2]}】`;
      case 'driven': return `${nm(p[1])}有了动手的理由`;
      case 'knows': return `${nm(p[1])}知道${nm(p[2])}的秘密`;
      case 'secret': return `${nm(p[1])}藏着一个秘密`;
      case 'hate': return `${nm(p[1])}憎恨${nm(p[2])}`;
      case 'trait': return `${nm(p[1])}${RC.TRAITS[p[2]] || p[2]}`;
      case 'w': return RC.WORLD[p[1]].short;
      case 'dead': return `${nm(p[1])}死在${p[2]}`;
      case 'saved': return `${nm(p[1])}活了下来（离城或藏身）`;
    }
    return f;
  };

  // ---------- 事件模板 ----------
  // roles: 参与者槽位；item/loc: 是否需要枚举物品 X / 地点 Y
  // fate: 这件事决定了谁的结局（之后不能再出场）
  // onlyLast: 只能发生在最后一天（灾夜）
  const T = [];
  const def = (o) => { T.push(o); };

  def({ id: 'blow_tower', name: '炸塌钟楼', loc: '钟楼', roles: ['A'],
    req: (b) => [F.has(b.A, '火药'), F.drv(b.A)], prod: () => [F.w('tower_down')],
    text: (b, n) => `${n(b.A)}在钟楼地基里埋下火药，点燃了引信。` });
  def({ id: 'dig_tower', name: '掏空钟楼地基', loc: '钟楼', roles: ['A'],
    req: (b) => [F.has(b.A, '撬棍'), F.drv(b.A)], prod: () => [F.w('tower_down')],
    text: (b, n) => `${n(b.A)}用撬棍一块块掏空了钟楼的地基。` });
  def({ id: 'smuggle_grain', name: '偷运粮食出城', loc: '粮仓', roles: ['A'],
    req: (b) => [F.has(b.A, '粮仓钥匙'), F.drv(b.A)], prod: () => [F.w('granary_empty')],
    text: (b, n) => `${n(b.A)}趁夜打开粮仓，把粮食一车车偷运出去。` });
  def({ id: 'give_grain', name: '开仓放粮', loc: '粮仓', roles: ['A'],
    req: (b) => [F.has(b.A, '粮仓钥匙'), F.trait(b.A, '仁慈')], prod: () => [F.w('granary_empty')],
    text: (b, n) => `${n(b.A)}不忍饥民挨饿，打开粮仓把米全分了出去。` });
  def({ id: 'open_gate', name: '拔下城门门闩', loc: '城门', roles: ['A'],
    req: (b) => [F.has(b.A, '城门钥匙'), F.drv(b.A)], prod: () => [F.w('gate_open')],
    text: (b, n) => `${n(b.A)}用钥匙打开门锁，从里面拔下了城门的门闩。` });
  def({ id: 'break_vault', name: '撬开金库', loc: '金库', roles: ['A'],
    req: (b) => [F.has(b.A, '撬棍'), F.drv(b.A)], prod: (b) => [F.w('vault_broken'), F.has(b.A, '金币')],
    text: (b, n) => `${n(b.A)}撬开了金库的铁门，揣走一袋金币。` });
  def({ id: 'melt_bell', name: '熔掉神庙铜钟', loc: '神庙', roles: ['A'],
    req: (b) => [F.has(b.A, '神庙钥匙'), F.drv(b.A)], prod: () => [F.w('bell_melted')],
    text: (b, n) => `${n(b.A)}溜进神庙，把铜钟卸下来扔进了熔炉。` });
  def({ id: 'dig_sewer', name: '挖开下水道栅栏', loc: '下水道', roles: ['A'],
    req: (b) => [F.has(b.A, '撬棍')], prod: () => [F.w('sewer_open')],
    text: (b, n) => `${n(b.A)}在下水道里撬了一整夜，铁栅栏终于松动。` });
  def({ id: 'raid_armory', name: '搬空军械库', loc: '军械库', roles: ['A'],
    req: (b) => [F.has(b.A, '军械库钥匙')], prod: (b) => [F.w('armory_raided'), F.has(b.A, '火药')],
    text: (b, n) => `${n(b.A)}打开军械库，把火药桶全搬走了。` });
  def({ id: 'burn_tavern', name: '火烧酒馆', loc: '酒馆', roles: ['A'],
    req: (b) => [F.has(b.A, '火药'), F.drv(b.A)], prod: () => [F.w('tavern_burned')],
    text: (b, n) => `${n(b.A)}在酒馆的酒窖里点了火药，火光照亮半座城。` });

  // 死亡
  def({ id: 'murder_hate', name: '仇杀', loc: '@Y', roles: ['A', 'B'], usesLoc: true,
    req: (b) => [F.has(b.A, '毒药'), F.hate(b.A, b.B)], prod: (b) => [F.dead(b.B, b.Y)],
    fate: { who: 'B', type: 'dead' },
    text: (b, n) => `${n(b.A)}在${b.Y}把毒药倒进了${n(b.B)}的杯子——为了旧恨。` });
  def({ id: 'murder_hire', name: '下毒行凶', loc: '@Y', roles: ['A', 'B'], usesLoc: true,
    req: (b) => [F.has(b.A, '毒药'), F.drv(b.A)], prod: (b) => [F.dead(b.B, b.Y)],
    fate: { who: 'B', type: 'dead' },
    text: (b, n) => `${n(b.A)}在${b.Y}毒死了${n(b.B)}。` });
  def({ id: 'trapped', name: '灾夜困在此处', loc: '@Y', roles: ['A'], usesLoc: true, onlyLast: true,
    req: () => [], prod: (b) => [F.dead(b.A, b.Y)],
    fate: { who: 'A', type: 'dead' },
    text: (b, n) => `灾夜降临时，${n(b.A)}正在${b.Y}，没能逃出来。` });

  // 逃生 / 藏身
  def({ id: 'flee_boat', name: '驾船出逃', loc: '港口', roles: ['A'],
    req: (b) => [F.has(b.A, '船票')], prod: (b) => [F.saved(b.A), F.w('boat_gone')],
    fate: { who: 'A', type: 'fled' },
    text: (b, n) => `${n(b.A)}拿着船票登上一艘小船，离开了这座城。` });
  def({ id: 'flee_sewer', name: '钻下水道出城', loc: '下水道', roles: ['A'],
    req: () => [F.w('sewer_open')], prod: (b) => [F.saved(b.A)],
    fate: { who: 'A', type: 'fled' },
    text: (b, n) => `${n(b.A)}钻过挖开的栅栏，顺着下水道爬出了城。` });
  def({ id: 'flee_gate', name: '趁城门大开出城', loc: '城门', roles: ['A'],
    req: () => [F.w('gate_open')], prod: (b) => [F.saved(b.A)],
    fate: { who: 'A', type: 'fled' },
    text: (b, n) => `${n(b.A)}趁城门大开，混在人群里出了城。` });
  def({ id: 'hide_crypt', name: '躲进神庙地窖', loc: '神庙', roles: ['A'], onlyLast: true,
    req: (b) => [F.has(b.A, '神庙钥匙')], prod: (b) => [F.saved(b.A), F.w('crypt_used')],
    fate: { who: 'A', type: 'hidden' },
    text: (b, n) => `灾夜降临前，${n(b.A)}用钥匙打开神庙地窖，躲了进去。` });

  // 动机与情报
  def({ id: 'bribe', name: '收买', loc: '酒馆', roles: ['A', 'B'],
    req: (b) => [F.has(b.A, '金币')], prod: (b) => [F.drv(b.B)],
    text: (b, n) => `${n(b.A)}在酒馆角落里塞给${n(b.B)}一袋金币。` });
  def({ id: 'threaten', name: '胁迫', loc: '暗巷', roles: ['A', 'B'],
    req: (b) => [F.knows(b.A, b.B)], prod: (b) => [F.drv(b.B)],
    text: (b, n) => `${n(b.A)}在暗巷里拦住${n(b.B)}，低声说出了那个秘密。` });
  def({ id: 'eavesdrop', name: '偷听告解', loc: '神庙', roles: ['A', 'B'],
    req: (b) => [F.secret(b.B)], prod: (b) => [F.knows(b.A, b.B)],
    text: (b, n) => `${n(b.B)}在神庙告解时，${n(b.A)}躲在帘子后面听见了一切。` });

  // 物品流转
  def({ id: 'hand_over', name: '转交物品', loc: '酒馆', roles: ['A', 'B'], usesItem: true,
    req: (b) => [F.has(b.A, b.X)], prod: (b) => [F.has(b.B, b.X)],
    text: (b, n) => `${n(b.A)}在酒馆把【${b.X}】交给了${n(b.B)}。` });
  def({ id: 'steal', name: '扒窃', loc: '暗巷', roles: ['A', 'B'], usesItem: true,
    req: (b) => [F.trait(b.A, '巧手'), F.has(b.B, b.X)], prod: (b) => [F.has(b.A, b.X)],
    text: (b, n) => `${n(b.A)}在暗巷和${n(b.B)}擦肩而过，顺走了【${b.X}】。` });
  def({ id: 'buy_ticket', name: '买船票', loc: '港口', roles: ['A'],
    req: (b) => [F.has(b.A, '金币')], prod: (b) => [F.has(b.A, '船票')],
    text: (b, n) => `${n(b.A)}在港口用金币买了一张船票。` });

  RC.TEMPLATES = T;
  RC.TPL = {};
  T.forEach((t) => { RC.TPL[t.id] = t; });
  RC.locOf = (tpl, b) => (tpl.loc === '@Y' ? b.Y : tpl.loc);

  // ---------- 人物池 ----------
  RC.ROLES = [
    { role: '钟楼看守', desc: '守了三十年钟，闭着眼都能数清台阶。' },
    { role: '铁匠', desc: '手臂粗得像缆绳，欠了一屁股债。' },
    { role: '船夫', desc: '知道每一条水道，也知道每一个走私的人。' },
    { role: '商人', desc: '钱袋永远是鼓的，账本永远是乱的。' },
    { role: '药剂师', desc: '柜台后面的瓶子，不是每一瓶都能治病。' },
    { role: '修女', desc: '听过全城人的告解，从不说出口。' },
    { role: '卫兵', desc: '佩着城门的钥匙，领着微薄的薪水。' },
    { role: '小偷', desc: '城里没有他进不去的门。' },
    { role: '抄写员', desc: '替人写信，也偷偷读信。' },
    { role: '渔妇', desc: '每天天不亮就在港口卖鱼。' },
    { role: '学徒', desc: '年轻，莽撞，想离开这座城。' },
    { role: '酒馆老板', desc: '城里所有的流言都从他的柜台经过。' },
    { role: '乞丐', desc: '没人注意他，所以他什么都看见了。' },
    { role: '议员', desc: '体面的外衣下，藏着不体面的交易。' },
  ];
  RC.NAMES = ['阿岚', '老铁', '白鸦', '莫先生', '苏眠', '柯七', '霜叶', '温娘', '罗盘', '小满',
    '铃', '灰鹞', '许老', '青禾', '赫伯', '露西', '迟雨', '石头', '夜莺', '蔺先生', '阿笙', '六指'];
  RC.CITIES = ['雾钟城', '灰潮港', '盐灯镇', '鸣沙城', '沉锚城', '月蚀港', '白灰镇', '旧钟湾'];
  RC.DISASTERS = [
    { name: '黑潮', text: '黑潮越过海堤，一夜之间吞没了整座城。' },
    { name: '大火', text: '一场大火从城东烧到城西，烧了整整一夜。' },
    { name: '地陷', text: '大地在午夜裂开，半座城沉进了地下。' },
  ];
})(globalThis.RC = globalThis.RC || {});
