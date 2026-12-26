// Words the page shows, in the child's language.
//
// pickLang (ready.mjs) picks zh for ?lang=zh or a Chinese browser, en
// otherwise. English stays the text the page always had, so every
// English check reads the same words. Chinese covers what a child reads
// while running: the level, the current speed, the challenge, the toasts,
// and the end-of-run card. The run does not say "evo trial" or how many
// fibers are thinking. The model button and the quality menu stay as
// they are.

const ZH = {
  pace: (n) => `第 ${n} 关`,
  speed: (n) => `${n} 米/秒`,
  challengeDone: "做到了",
  challengeMiss: "没做到",
  challengeTry: "",
  shield: "盾",
  overKicker: "这一局",
  points: "分数",
  world: "世界",
  heroPick: "造型",
  heroApply: "应用造型",
  restart: "重来",
  overTitle: "跑完啦",
  overSoft: "跑得真好！路会一直在这里。",
  overScore: (n) => `得分 ${n}`,
  overLevel: (n) => `第 ${n} 关`,
  overMult: (n) => `最高连击 ×${n}`,
  overRace: (a, b) => `你 ${a} · 对手 ${b}`,
  overStreak: (n) => ` · 连胜 ${n}`,
  overBest: "新纪录！",
  lawsTrail: "本局法则",
  lawsFound: (n, t) => `已发现 ${n}/${t}`,
  dailyBest: (n) => `今日最佳 ${n}`,
  dailyDays: (n) => `连续 ${n} 天`,
  jobHead: "今日任务",
  dustLine: (n) => `星尘 ${n}`,
  mileLumen: "第一次流光",
  mileLevels: (n) => `累计 ${n} 关`,
  mileDust: "星尘 50",
  trailPick: "拖尾",
  again: "再跑一次",
  notYet: "稍等一下",
  fromLevel: "从这一关开始",
  fromStart: "从头开始",
  shortPoints: (n) => `还差 ${n} 分`,
  shortMeters: (n) => `还差 ${n} 米`,
  bestLevel: (n) => `最好到第 ${n} 关`,
  bestPoints: (n) => `最好 ${n} 分`,
  bestMeters: (n) => `最好 ${n} 米`,
  // The corner during a run. One number. The big score is already the points.
  bestNow: (n) => `最好 ${n}`,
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
  clean: "别碰到",
  combo: "连到 ×3",
  overtake: "超过前面",
};

// The core and the page say these. Anything else shows as it came.
// One beat. The picture already shows the bar, the friend, the colour.
const CUES_ZH = {
  "Run over": "跑完啦",
  "Level clear": "过关啦",
  "Slide under the bar": "滑过去",
  "That shape drifted away": "路上形状没换",
  "A rival is on the path": "对手来了",
  "A new friend came along": "新朋友",
  "A new shape bloomed": "新样子",
  "The friends stayed": "还在",
  "The garden changed color": "换颜色了",
  "The garden stayed": "没变",
  "The shield held": "挡住了",
  "Shield held": "挡住了",
  "Oops! Keep going": "哎呀！继续跑",
  "Back on the path": "回来了",
  "A clasp on the cape": "披风",
  "A circlet": "头冠",
  "The runner is the light-keeper again": "守灯人",
  "Faster!": "更快",
  "Fever!": "爆发！",
  "Fever over": "结束啦",
  "Daring!": "大胆！",
  "A bee buzzed along": "蜜蜂来了",
  "A bird flew along": "小鸟来了",
  "A bunny hopped in": "小兔来了",
  "A butterfly drifted by": "蝴蝶来了",
  "A duck waddled in": "鸭子来了",
  "A fox trotted in": "狐狸来了",
  "A frog joined the path": "青蛙来了",
  "A kitten came to play": "小猫来了",
  "A little car rolled in": "小车来了",
  "A little dragon glided in": "小龙来了",
  "A panda rolled in": "熊猫来了",
  "A penguin waddled in": "企鹅来了",
  "A puppy bounded in": "小狗来了",
  "A racer rolled in": "赛车来了",
  "A taxi rolled in": "出租车来了",
  "A turtle joined the path": "乌龟来了",
  "A van rolled in": "面包车来了",
  "A wagon rolled in": "小推车来了",
};

// Replies to a wish. Empty means the corner stays quiet: "still
// thinking" is already the thing line, and the picture is the rest.
const SAID_ZH = {
  "马上就换一幅画面": "",
  "还在想…": "",
  "这一句有点不合适，换个明媚的说法": "换一句",
  "没听清，再按一次": "没听清",
  "这一句先留着": "先这样",
  "想了较久，先跑着，过一会儿再试": "再跑跑",
  "这次没变成路，再试一句": "路上形状没换",
};
const SAID_EN = {
  "The picture is about to change.": "",
  "Still thinking…": "",
  "That one is a bit gloomy. Try a brighter way to say it.": "Brighter",
  "I didn't catch that. Press once more.": "Again",
  "I'll keep that sentence. The garden stays familiar.": "Kept",
  "That took a while. Keep running, and try again in a bit.": "Keep going",
  "That shape drifted away": "Road shape unchanged",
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

// The flow bar reuses #meter. English stays the short word.
export function feverLabel(lang, on) {
  if (on) return isZh(lang) ? "爆发" : "Fever";
  return isZh(lang) ? "心流" : "Flow";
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

// A wish reply in the corner. Empty means stay quiet: thinking is the
// thing line, and the picture is the rest. A sentence we do not know,
// including a model's own line, stays word for word.
export function saidLine(lang, text) {
  if (typeof text !== "string") return "";
  const table = isZh(lang) ? SAID_ZH : SAID_EN;
  if (Object.prototype.hasOwnProperty.call(table, text)) return table[text];
  return isZh(lang) ? cueText(lang, text) : text;
}

const BANNER_SHORT = {
  "路更难一点": "更难一点",
  "路轻松一点": "轻松一点",
  "英雄发光": "英雄",
  "新对手": "对手",
  "Trickier path": "Trickier",
  "Gentler path": "Gentler",
  "Hero shines": "Hero",
  "New rival": "Rival",
};
const BANNER_DROP = new Set(["You led", "Rival led", "Rival trains harder", "Rival eases off"]);

// The level banner, short enough to read while running. Level, combo,
// and the race aside already live in the picture and the score.
export function bannerLine(text) {
  if (typeof text !== "string") return "";
  let raw = text.trim();
  if (!raw) return "";
  const world = "A new world: ";
  if (raw.startsWith(world)) raw = raw.slice(world.length).trim();
  const kept = [];
  for (const part of raw.split(" · ")) {
    const p = part.trim();
    if (!p) continue;
    if (/^第\s*\d+\s*关$/.test(p)) continue;
    if (/^Level \d+$/.test(p)) continue;
    if (/^×\d+(?: \+\d+)?$/.test(p)) continue;
    if (BANNER_DROP.has(p)) continue;
    kept.push(Object.prototype.hasOwnProperty.call(BANNER_SHORT, p) ? BANNER_SHORT[p] : p);
    if (kept.length >= 2) break;
  }
  return kept.join(" · ");
}

// One page string. en is the English text the caller already had.
export function zh(lang, key, en, ...args) {
  if (!isZh(lang)) return en;
  const v = ZH[key];
  if (v === undefined) return en;
  return typeof v === "function" ? v(...args) : v;
}

const WORLD_ZH = {
  garden: "花园",
  city: "城市",
  space: "太空",
  coast: "海边",
  beijing: "北京",
  shanghai: "上海",
  hangzhou: "杭州",
  chengdu: "成都",
  xian: "西安",
  chongqing: "重庆",
  hongkong: "香港",
  newyork: "纽约",
  sanfrancisco: "旧金山",
  losangeles: "洛杉矶",
  paris: "巴黎",
  london: "伦敦",
  rome: "罗马",
  venice: "威尼斯",
  tokyo: "东京",
  "candy-clouds": "糖果云",
  "candy-land": "糖果世界",
  "lava-canyon": "火山峡谷",
  volcano: "火山世界",
  "aurora-ice": "极光冰原",
  "coral-reef": "珊瑚礁",
  "cyber-rain": "赛博雨夜",
  "sand-dunes": "金色沙漠",
  christmas: "圣诞雪夜",
  halloween: "万圣之夜",
  "crystal-abyss": "水晶地心",
  "ember-hollow": "余烬溶洞",
  "mirror-sea": "镜面之海",
  "star-sanctum": "星辰圣殿",
  grown: "演化新世界",
};

export function worldDisplayName(lang, id, rawLabel) {
  const key = String(id || "").toLowerCase();
  if (isZh(lang)) {
    if (WORLD_ZH[key]) return WORLD_ZH[key];
    if (key.includes("candy")) return "糖果世界";
    if (key.includes("volcano") || key.includes("lava")) return "火山世界";
    if (key.includes("star") || key.includes("galaxy")) return "星空世界";
    if (key.includes("ice") || key.includes("snow")) return "冰雪世界";
  } else if (key === "grown") {
    return "Evolved World";
  }
  const clean = String(rawLabel || id || "garden").replace(/-/g, " ").trim();
  return clean ? clean.replace(/\b[a-z]/g, (c) => c.toUpperCase()) : (isZh(lang) ? "花园" : "Garden");
}
