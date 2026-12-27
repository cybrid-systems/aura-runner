// Runtime experience + static abstraction ledger (#207) + v0.3.16
// std/evo-lifecycle ledger (tiers, decay score, world memory recall,
// surprise gate, cone-budget guard, and subtle gameplay cues).
// Pure DOM helper: no canvas pass, no per-frame allocation unless a
// learned chunk starts under the runner. A same motif does not repeat
// its cue inside the cooldown; the drawer lists the live S-expr ledger.

export const MOTIF_CUE_HOLD_MS = 2600;
export const MOTIF_CUE_COOLDOWN_MS = 6000;

export function motifCueEnabled(params) {
  return !(params && typeof params.get === "function" && params.get("motifhint") === "0");
}

export function motifCueText(name, reuse, lang, tier) {
  const n = Number.isFinite(Number(reuse)) ? Math.floor(Number(reuse)) : 0;
  const label = typeof name === "string" && name ? name : "m";
  if (tier === "stable") {
    return lang === "zh"
      ? `招牌句型 · ${label} · 复用 ${n}`
      : `Signature · ${label} · reused ${n}`;
  }
  return lang === "zh"
    ? `新句型 · ${label} · 复用 ${n}`
    : `New motif · ${label} · reused ${n}`;
}

export function motifStateLabel(state, lang) {
  const zh = {
    candidate: "候选", kept: "保留", pinned: "已钉住", banned: "已禁用", pruned: "已剪枝",
  };
  const en = {
    candidate: "candidate", kept: "kept", pinned: "pinned", banned: "banned", pruned: "pruned",
  };
  const table = lang === "zh" ? zh : en;
  return table[state] || state || "candidate";
}

export function motifTierLabel(tier, lang) {
  const zh = {
    fast: "临时", consolidating: "巩固中", stable: "稳定招牌",
  };
  const en = {
    fast: "fast", consolidating: "consolidating", stable: "stable",
  };
  const table = lang === "zh" ? zh : en;
  return table[tier] || tier || "fast";
}

export function lifecycleCueText(cue, lang) {
  if (!cue || typeof cue !== "object") return "";
  const kind = String(cue.kind || "");
  const name = typeof cue.name === "string" && cue.name ? cue.name : "motif";
  const world = typeof cue.world === "string" && cue.world ? cue.world : "world";
  const count = Number.isFinite(Number(cue.count)) ? Math.floor(Number(cue.count)) : 0;
  const coneSize = Number.isFinite(Number(cue["cone-size"] ?? cue.coneSize))
    ? Math.floor(Number(cue["cone-size"] ?? cue.coneSize))
    : 0;
  const budget = Number.isFinite(Number(cue.budget)) ? Math.floor(Number(cue.budget)) : 0;
  if (kind === "consolidate") {
    return lang === "zh"
      ? `招牌定型 · ${name} · 融入「${world}」`
      : `Signature rooted · ${name} · ${world}`;
  }
  if (kind === "sweep") {
    return lang === "zh"
      ? `句型淡出 · ${name} · 路面复原`
      : `Motif faded · ${name} · road cleared`;
  }
  if (kind === "recall") {
    return lang === "zh"
      ? `记忆回响 · 「${world}」老招牌归来 (${count})`
      : `World memory · ${world} signatures recalled (${count})`;
  }
  if (kind === "refuse-contract") {
    return lang === "zh"
      ? `核心规则受护 · ${name} 不可改写`
      : `Core rule protected · ${name} guarded`;
  }
  if (kind === "refuse-budget") {
    return lang === "zh"
      ? `改动过大已拦截 · 影响 ${coneSize}/${budget}，仅留路边变化`
      : `Mutation too wide · cone ${coneSize}/${budget}, roadside only`;
  }
  return "";
}

function eventBadgeLabel(kind, lang) {
  const zh = {
    consolidate: "定型", sweep: "淡出", recall: "回响",
    "refuse-contract": "护核", "refuse-budget": "预算拦",
    "low-surprise": "静默", track: "追踪",
  };
  const en = {
    consolidate: "stable", sweep: "faded", recall: "recall",
    "refuse-contract": "guarded", "refuse-budget": "budget",
    "low-surprise": "quiet", track: "track",
  };
  const table = lang === "zh" ? zh : en;
  return table[kind] || kind || "event";
}

function makeEl(doc, tag, className) {
  const el = doc.createElement(tag);
  if (className) el.className = className;
  return el;
}

export function installMotifHud(opts) {
  const doc = opts.doc;
  const lang = opts.lang || "en";
  const params = opts.params || null;
  const now = opts.now || (() => performance.now());
  const setTimer = opts.setTimer || ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer || ((id) => clearTimeout(id));
  const send = opts.send || null;
  const reduced = opts.reduced || (() => false);
  const onShow = opts.onShow || null;
  const evoEl = doc.getElementById("evo");
  const ledgerEl = doc.getElementById("motif-ledger");
  const lifeEl = doc.getElementById("lifecycle-ledger");

  let learned = new Map();
  let lastCue = new Map();
  let items = [];
  let lifecycle = null;
  let comboOrch = null;
  let activeMotif = "";
  let cueTimer = 0;
  let shownCue = null;

  function hideCue() {
    if (cueTimer) clearTimer(cueTimer);
    cueTimer = 0;
    shownCue = null;
    if (evoEl) {
      evoEl.hidden = true;
      evoEl.textContent = "";
      if (evoEl.classList) evoEl.classList.remove("show", "motif-cue", "life-cue");
    }
  }

  function showCue(text, extraClass) {
    if (!evoEl || !text) return;
    shownCue = text;
    evoEl.hidden = false;
    evoEl.textContent = text;
    if (evoEl.classList) {
      evoEl.classList.remove("show", "life-cue");
      evoEl.classList.add("show", "motif-cue");
      if (extraClass) evoEl.classList.add(extraClass);
    }
    void evoEl.offsetWidth;
    if (onShow) onShow(MOTIF_CUE_HOLD_MS, !!reduced());
    if (cueTimer) clearTimer(cueTimer);
    cueTimer = setTimer(() => { hideCue(); }, MOTIF_CUE_HOLD_MS);
  }

  function showLifecycleCue(cue) {
    if (!motifCueEnabled(params)) return null;
    const text = lifecycleCueText(cue, lang);
    if (!text) return null;
    showCue(text, "life-cue");
    return text;
  }

  function noteChunk(msg) {
    if (!msg || msg.origin !== "learned") return false;
    if (typeof msg.motif !== "string" || !msg.motif) return false;
    const id = msg.id;
    const reuse = Number(msg["motif-reuse"] ?? msg.motifReuse ?? 0) || 0;
    const tier = typeof (msg["motif-tier"] ?? msg.motifTier) === "string"
      ? (msg["motif-tier"] ?? msg.motifTier)
      : "";
    learned.set(id, {
      id,
      x0: Number(msg.x0) || 0,
      motif: msg.motif,
      reuse,
      tier,
      shown: false,
    });
    if (learned.size > 24) learned.delete(learned.keys().next().value);
    return true;
  }

  function maybeCue(x) {
    if (!motifCueEnabled(params)) return null;
    const px = Number(x);
    if (!Number.isFinite(px)) return null;
    for (const row of learned.values()) {
      if (row.shown || px < row.x0) continue;
      row.shown = true;
      if (row.motif !== activeMotif) {
        activeMotif = row.motif;
        render();
      }
      const t = now();
      const last = lastCue.get(row.motif);
      if (last != null && t - last < MOTIF_CUE_COOLDOWN_MS) return null;
      const text = motifCueText(row.motif, row.reuse, lang, row.tier || undefined);
      lastCue.set(row.motif, t);
      showCue(text);
      return text;
    }
    return null;
  }

  function sendOp(op, name) {
    if (typeof send === "function") send({ op, name });
  }

  function renderLifecycle() {
    if (!lifeEl) return;
    if (typeof lifeEl.replaceChildren === "function") {
      lifeEl.replaceChildren();
    } else {
      lifeEl.innerHTML = "";
    }
    const appendComboOrch = () => {
      if (!comboOrch || typeof comboOrch !== "object") return;
      const co = makeEl(doc, "div", "life-meta");
      const gen = Number(comboOrch.gen) || 0;
      const fibers = Number(comboOrch.fibers) || 4;
      const explored = Number(comboOrch.explored) || 0;
      const passed = Number(comboOrch.passed) || 0;
      const winner = typeof comboOrch.winner === "string" && comboOrch.winner ? comboOrch.winner : "-";
      const lineage = typeof comboOrch.lineage === "string" && comboOrch.lineage ? comboOrch.lineage : "";
      const tags = Array.isArray(comboOrch.obstacles) ? comboOrch.obstacles.slice(0, 4).join(" / ") : "";
      co.textContent = lang === "zh"
        ? `Orch 导演 Gen#${gen} · ${fibers} Fiber 探索 ${explored}（公平通过 ${passed}）· 胜出：${winner}${lineage ? " [" + lineage + "]" : ""}${tags ? " · " + tags : ""}`
        : `Orch Director Gen#${gen} · ${fibers} Fibers explored ${explored} (${passed} fair) · Winner: ${winner}${lineage ? " [" + lineage + "]" : ""}${tags ? " · " + tags : ""}`;
      lifeEl.appendChild(co);
    };
    if (!lifecycle || typeof lifecycle !== "object") {
      const empty = makeEl(doc, "p", "motif-empty");
      empty.textContent = lang === "zh"
        ? "生命周期账本待命中（等待首段学习句型）"
        : "Lifecycle ledger idle (waiting for first learned motif)";
      lifeEl.appendChild(empty);
      appendComboOrch();
      return;
    }
    const counts = lifecycle.counts || {};
    const fast = Number(counts.fast) || 0;
    const consolidating = Number(counts.consolidating) || 0;
    const stable = Number(counts.stable) || 0;
    const world = typeof lifecycle.world === "string" && lifecycle.world ? lifecycle.world : "garden";
    const recalled = Array.isArray(lifecycle.recalled) ? lifecycle.recalled : [];
    const surprise = Number.isFinite(Number(lifecycle.surprise)) ? Number(lifecycle.surprise).toFixed(2) : "0.00";
    const threshold = Number.isFinite(Number(lifecycle.threshold)) ? Number(lifecycle.threshold).toFixed(2) : "0.45";
    const budget = Number.isFinite(Number(lifecycle.budget)) ? Math.floor(Number(lifecycle.budget)) : 4;

    const pills = makeEl(doc, "div", "life-pills");
    const mkPill = (tierKey, countVal) => {
      const p = makeEl(doc, "span", "life-pill");
      p.dataset.tier = tierKey;
      p.textContent = `${motifTierLabel(tierKey, lang)} ${countVal}`;
      return p;
    };
    pills.appendChild(mkPill("fast", fast));
    pills.appendChild(mkPill("consolidating", consolidating));
    pills.appendChild(mkPill("stable", stable));
    lifeEl.appendChild(pills);

    const meta = makeEl(doc, "p", "life-meta");
    meta.textContent = lang === "zh"
      ? `世界「${world}」· 记忆招牌 ${recalled.length} · 惊奇度 ${surprise}/${threshold} · 锥预算 ${budget}`
      : `world ${world} · recalled ${recalled.length} · surprise ${surprise}/${threshold} · cone ${budget}`;
    lifeEl.appendChild(meta);

    const events = Array.isArray(lifecycle.events) ? lifecycle.events.slice(0, 8) : [];
    if (events.length) {
      const ul = makeEl(doc, "ul", "life-events");
      for (const ev of events) {
        const li = makeEl(doc, "li", "life-ev");
        const kind = String((ev && ev.kind) || "");
        li.dataset.kind = kind;
        const badge = makeEl(doc, "span", "life-ev-badge");
        badge.textContent = eventBadgeLabel(kind, lang);
        const text = makeEl(doc, "span", "life-ev-text");
        const ename = (ev && ev.name) || "";
        const eworld = (ev && ev.world) || "";
        if (kind === "refuse-budget") {
          const cs = ev["cone-size"] ?? ev.coneSize ?? "?";
          const b = ev.budget ?? budget;
          text.textContent = `${ename} (${cs}/${b})`;
        } else if (kind === "recall") {
          text.textContent = lang === "zh"
            ? `「${eworld}」召回 ${ev.count ?? 1} 个招牌`
            : `${eworld} recalled ${ev.count ?? 1}`;
        } else if (kind === "low-surprise") {
          const sc = Number.isFinite(Number(ev.score)) ? Number(ev.score).toFixed(2) : "0.00";
          text.textContent = `${ename} (${sc})`;
        } else {
          text.textContent = eworld ? `${ename} · ${eworld}` : ename;
        }
        li.appendChild(badge);
        li.appendChild(text);
        ul.appendChild(li);
      }
      lifeEl.appendChild(ul);
    }
    appendComboOrch();
  }

  function render() {
    renderLifecycle();
    if (!ledgerEl) return;
    if (typeof ledgerEl.replaceChildren === "function") {
      ledgerEl.replaceChildren();
    } else {
      ledgerEl.innerHTML = "";
    }
    if (!items.length) {
      const empty = makeEl(doc, "p", "motif-empty");
      empty.textContent = lang === "zh" ? "暂无自发现抽象" : "No learned motifs yet";
      ledgerEl.appendChild(empty);
      return;
    }
    for (const item of items) {
      const name = item && typeof item.name === "string" ? item.name : "";
      const state = item && typeof item.state === "string" ? item.state : "candidate";
      const tier = item && typeof item.tier === "string" ? item.tier : "";
      const row = makeEl(doc, "div", "motif-row" + (name === activeMotif ? " active" : ""));
      row.dataset.name = name;
      row.dataset.state = state;
      if (tier) row.dataset.tier = tier;
      row.dataset.active = name === activeMotif ? "1" : "0";
      const head = makeEl(doc, "div", "motif-row-head");
      const title = makeEl(doc, "span", "motif-name");
      title.textContent = name;
      const badge = makeEl(doc, "span", "motif-state");
      badge.textContent = motifStateLabel(state, lang);
      head.appendChild(title);
      head.appendChild(badge);
      if (tier) {
        const tierEl = makeEl(doc, "span", "motif-tier");
        tierEl.dataset.tier = tier;
        tierEl.textContent = motifTierLabel(tier, lang);
        head.appendChild(tierEl);
      }
      const meta = makeEl(doc, "span", "motif-meta");
      const gain = Number.isFinite(Number(item && item.gain)) ? Number(item.gain).toFixed(2) : "0.00";
      const reuse = Number.isFinite(Number(item && item.reuse)) ? Math.floor(Number(item.reuse)) : 0;
      const hasScore = item && item.score !== undefined && Number.isFinite(Number(item.score));
      meta.textContent = hasScore
        ? `gain ${gain} · reuse ${reuse} · score ${Number(item.score).toFixed(2)}`
        : `gain ${gain} · reuse ${reuse}`;
      head.appendChild(meta);
      row.appendChild(head);
      const src = makeEl(doc, "pre", "motif-src");
      src.textContent = String((item && item.source) || "");
      row.appendChild(src);
      const prov = makeEl(doc, "p", "motif-prov");
      const pains = Array.isArray(item && item.pains) ? item.pains.join(", ") : "";
      const sources = Array.isArray(item && item.sources) ? item.sources.join(", ") : "";
      const worldTag = item && typeof item.world === "string" && item.world ? ` · ${item.world}` : "";
      prov.textContent = lang === "zh"
        ? `来源痛点: ${pains || "-"} · 来源: ${sources || "-"}${worldTag}`
        : `pains: ${pains || "-"} · sources: ${sources || "-"}${worldTag}`;
      row.appendChild(prov);
      const actions = makeEl(doc, "div", "motif-actions");
      const pin = makeEl(doc, "button", "motif-pin");
      pin.type = "button";
      pin.textContent = lang === "zh" ? "保留" : "Keep";
      pin.dataset.op = "motif-pin";
      pin.dataset.name = name;
      pin.addEventListener("click", () => sendOp("motif-pin", name));
      const ban = makeEl(doc, "button", "motif-ban");
      ban.type = "button";
      ban.textContent = lang === "zh" ? "淘汰" : "Drop";
      ban.dataset.op = "motif-ban";
      ban.dataset.name = name;
      ban.addEventListener("click", () => sendOp("motif-ban", name));
      actions.appendChild(pin);
      actions.appendChild(ban);
      row.appendChild(actions);
      ledgerEl.appendChild(row);
    }
  }

  function setItems(next) {
    items = Array.isArray(next) ? next : [];
    render();
  }

  function setLifecycle(next) {
    lifecycle = next && typeof next === "object" ? next : null;
    renderLifecycle();
  }

  function setComboOrch(next) {
    comboOrch = next && typeof next === "object" ? next : null;
    renderLifecycle();
  }

  function setActive(name) {
    const n = typeof name === "string" ? name : "";
    if (n !== activeMotif) {
      activeMotif = n;
      render();
    }
  }

  function reset() {
    learned = new Map();
    lastCue = new Map();
    items = [];
    lifecycle = null;
    comboOrch = null;
    activeMotif = "";
    hideCue();
    render();
  }

  return {
    noteChunk,
    maybeCue,
    showLifecycleCue,
    setItems,
    setLifecycle,
    setComboOrch,
    setActive,
    render,
    reset,
    hideCue,
    get activeMotif() { return activeMotif; },
    get cue() { return shownCue; },
    get learnedCount() { return learned.size; },
    get lifecycle() { return lifecycle; },
  };
}
