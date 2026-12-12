// Three jobs for the UTC day: one short, one mid, one long. The draw is
// a pure function of the date. Counts come from the run, not a new event.

const JOBS = {
  short: [
    { id: "s-coins", kind: "coins", need: 6, en: "Pick up 6 coins", zh: "捡到 6 枚金币" },
    { id: "s-near", kind: "near", need: 1, en: "Skim a hazard", zh: "擦过 1 次" },
    { id: "s-over", kind: "overtakes", need: 1, en: "Overtake once", zh: "超过 1 次" },
    { id: "s-level", kind: "levels", need: 1, en: "Clear a level", zh: "通过 1 关" },
  ],
  mid: [
    { id: "m-coins", kind: "coins", need: 24, en: "Pick up 24 coins", zh: "捡到 24 枚金币" },
    { id: "m-near", kind: "near", need: 4, en: "Skim 4 hazards", zh: "擦过 4 次" },
    { id: "m-over", kind: "overtakes", need: 3, en: "Overtake 3 times", zh: "超过 3 次" },
    { id: "m-clean", kind: "clean", need: 2, en: "Clear 2 levels with every heart", zh: "不掉心通过 2 关" },
  ],
  long: [
    { id: "l-coins", kind: "coins", need: 60, en: "Pick up 60 coins", zh: "捡到 60 枚金币" },
    { id: "l-levels", kind: "levels", need: 5, en: "Clear 5 levels", zh: "通过 5 关" },
    { id: "l-over", kind: "overtakes", need: 6, en: "Overtake 6 times", zh: "超过 6 次" },
    { id: "l-clean", kind: "clean", need: 4, en: "Clear 4 levels with every heart", zh: "不掉心通过 4 关" },
  ],
};

function fnv(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function jobTables() {
  return JOBS;
}

export function missionsFor(dayKey) {
  const key = String(dayKey || "");
  return ["short", "mid", "long"].map((tier) => {
    const table = JOBS[tier];
    const row = table[fnv(key + ":" + tier) % table.length];
    return {
      tier,
      id: row.id,
      kind: row.kind,
      need: row.need,
      en: row.en,
      zh: row.zh,
    };
  });
}

export function jobLabel(job, lang) {
  if (!job) return "";
  return lang === "zh" ? job.zh : job.en;
}

export function tierWord(tier, lang) {
  const words = {
    short: ["Short", "短"],
    mid: ["Mid", "中"],
    long: ["Long", "长"],
  };
  const pair = words[tier] || words.long;
  return lang === "zh" ? pair[1] : pair[0];
}

// coins, near, overtakes, and levels are the run totals beside
// levelNear and levelOvertakes. clean is those levels while no heart
// has been spent. A later heart brings the count back to 0.
export function jobCount(job, stats) {
  const s = stats || {};
  const kind = job && job.kind;
  if (kind === "coins") return s.coins | 0;
  if (kind === "near") return s.near | 0;
  if (kind === "overtakes") return s.overtakes | 0;
  if (kind === "levels") return s.levels | 0;
  if (kind === "clean") {
    if ((s.heartsLost | 0) > 0) return 0;
    return s.levels | 0;
  }
  return 0;
}

export function jobDone(job, stats) {
  return !!job && jobCount(job, stats) >= (job.need | 0) && (job.need | 0) > 0;
}

export function jobProgress(jobs, stats) {
  const list = jobs || [];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const job = list[i];
    out.push({
      tier: job.tier,
      id: job.id,
      kind: job.kind,
      need: job.need | 0,
      en: job.en,
      zh: job.zh,
      have: jobCount(job, stats),
      done: jobDone(job, stats),
    });
  }
  return out;
}
