// Words the page shows, in the child's language.
//
// pickLang (ready.mjs) picks zh for ?lang=zh or a Chinese browser, en
// otherwise. English stays the text the page always had, so every
// English check reads the same words. Chinese covers what a child reads
// while running: the level and speed line, the challenge, the grade, the
// toasts, and the end-of-run card. Developer words (the evo trial mark,
// the model button, the quality menu) stay as they are.

const ZH = {
  pace: (n, s) => `第 ${n} 关 · 速度 ${s}`,
  challengeDone: "完成 · ",
  challengeMiss: "没做到 · ",
  challengeTry: "挑战 · ",
  shield: "护盾",
  overKicker: "这一局",
  points: "分数",
  world: "世界",
  restart: "重来",
  overTitle: "跑完啦",
  overSoft: "跑得真好！路会一直在这里。",
  overScore: (n) => `得分 ${n}`,
  overLevel: (n) => `第 ${n} 关`,
  overMult: (n) => `最高连击 ×${n}`,
  overRace: (a, b) => `你 ${a} · 对手 ${b}`,
  overStreak: (n) => ` · 连胜 ${n}`,
  overBest: "新纪录！",
  again: "再跑一次",
  notYet: "稍等一下",
  fromLevel: "从这一关开始",
  fromStart: "从头开始",
  shortPoints: (n) => `还差 ${n} 分`,
  shortMeters: (n) => `还差 ${n} 米`,
  bestLevel: (n) => `最好到第 ${n} 关`,
  bestPoints: (n) => `最好 ${n} 分`,
  bestMeters: (n) => `最好 ${n} 米`,
  record: (r) => {
    let t = `最好 第 ${r.bestLevel} 关 · ${r.bestPoints} 分`;
    if (r.bestCombo > 1) t += ` · ×${r.bestCombo}`;
    if (r.cleanRuns > 0) t += ` · ${r.cleanRuns} 次没碰到`;
    if (r.crests > 0) t += ` · 徽章 ${r.crests}`;
    if ((r.playerWins | 0) + (r.rivalWins | 0) > 0) t += ` · 你 ${r.playerWins | 0}–${r.rivalWins | 0}`;
    return t;
  },
};

const GRADES_ZH = ["", "嫩芽", "小跑者", "开花", "闪亮", "流光"];

const CHALLENGE_ZH = {
  clean: "一次都不碰",
  combo: "连击到 ×3",
  overtake: "超过对手",
};

// The core and the page say these. Anything else shows as it came.
const CUES_ZH = {
  "Run over": "这一局结束了",
  "Slide under the bar": "从横杆下面滑过去",
  "That shape drifted away": "这个形状飘走了",
  "A rival is on the path": "有对手来啦",
  "A new friend came along": "来了一个新朋友",
  "A new shape bloomed": "长出了新形状",
  "The friends stayed": "朋友们留下了",
  "The garden changed color": "花园换颜色了",
  "The garden stayed": "花园没变",
  "The shield held": "护盾挡住了",
  "Shield held": "护盾挡住了",
  "Oops! Keep going": "哎呀！继续跑",
  "Back on the path": "回到路上了",
  "A clasp on the cape": "披风上多了一个扣子",
  "A circlet": "戴上了小头冠",
  "The runner is the light-keeper again": "又变回守灯人了",
  "A bee buzzed along": "一只蜜蜂嗡嗡飞来",
  "A bird flew along": "一只小鸟飞来了",
  "A bunny hopped in": "一只小兔跳进来",
  "A butterfly drifted by": "一只蝴蝶飘过",
  "A duck waddled in": "一只鸭子摇摇摆摆来了",
  "A fox trotted in": "一只狐狸跑来了",
  "A frog joined the path": "一只青蛙跳上路",
  "A kitten came to play": "一只小猫来玩了",
  "A little car rolled in": "一辆小车开来了",
  "A little dragon glided in": "一条小龙飞来了",
  "A panda rolled in": "一只熊猫滚来了",
  "A penguin waddled in": "一只企鹅摇摇摆摆来了",
  "A puppy bounded in": "一只小狗蹦过来",
  "A racer rolled in": "一辆赛车开来了",
  "A taxi rolled in": "一辆出租车开来了",
  "A turtle joined the path": "一只乌龟爬上路",
  "A van rolled in": "一辆面包车开来了",
  "A wagon rolled in": "一辆小推车来了",
};

const BECAME_ZH = {
  bee: "蜜蜂", bird: "小鸟", bunny: "小兔", butterfly: "蝴蝶", dragon: "小龙",
  duck: "鸭子", fox: "狐狸", frog: "青蛙", kitten: "小猫", "little car": "小车",
  panda: "熊猫", penguin: "企鹅", puppy: "小狗", racer: "赛车", taxi: "出租车",
  turtle: "乌龟", van: "面包车", wagon: "小推车",
};

export function isZh(lang) {
  return lang === "zh";
}

export function cueText(lang, text) {
  if (!isZh(lang) || typeof text !== "string") return text;
  if (Object.prototype.hasOwnProperty.call(CUES_ZH, text)) return CUES_ZH[text];
  const m = /^The runner became an? (.+)$/.exec(text);
  if (m && BECAME_ZH[m[1]]) return "变成" + BECAME_ZH[m[1]] + "了";
  return text;
}

export function gradeName(lang, name, grade) {
  if (!isZh(lang)) return name;
  return GRADES_ZH[Math.max(1, Math.min(5, grade | 0))] || name;
}

export function challengeText(lang, ch) {
  if (!isZh(lang) || !ch) return ch ? ch.text : "";
  return CHALLENGE_ZH[ch.id] || ch.text;
}

// One page string. en is the English text the caller already had.
export function zh(lang, key, en, ...args) {
  if (!isZh(lang)) return en;
  const v = ZH[key];
  if (v === undefined) return en;
  return typeof v === "function" ? v(...args) : v;
}
