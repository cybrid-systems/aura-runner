// Runtime experience + static abstraction ledger (#207).
// Pure DOM helper: no canvas pass, no per-frame allocation unless a
// learned chunk starts under the runner. A same motif does not repeat
// its cue inside the cooldown; the drawer lists the live S-expr ledger.

export const MOTIF_CUE_HOLD_MS = 2600;
export const MOTIF_CUE_COOLDOWN_MS = 6000;

export function motifCueEnabled(params) {
  return !(params && typeof params.get === "function" && params.get("motifhint") === "0");
}

export function motifCueText(name, reuse, lang) {
  const n = Number.isFinite(Number(reuse)) ? Math.floor(Number(reuse)) : 0;
  const label = typeof name === "string" && name ? name : "m";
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

  let learned = new Map();
  let lastCue = new Map();
  let items = [];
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
      if (evoEl.classList) evoEl.classList.remove("show", "motif-cue");
    }
  }

  function showCue(text) {
    if (!evoEl) return;
    shownCue = text;
    evoEl.hidden = false;
    evoEl.textContent = text;
    if (evoEl.classList) {
      evoEl.classList.remove("show");
      evoEl.classList.add("show", "motif-cue");
    }
    void evoEl.offsetWidth;
    if (onShow) onShow(MOTIF_CUE_HOLD_MS, !!reduced());
    if (cueTimer) clearTimer(cueTimer);
    cueTimer = setTimer(() => { hideCue(); }, MOTIF_CUE_HOLD_MS);
  }

  function noteChunk(msg) {
    if (!msg || msg.origin !== "learned") return false;
    if (typeof msg.motif !== "string" || !msg.motif) return false;
    const id = msg.id;
    const reuse = Number(msg["motif-reuse"] ?? msg.motifReuse ?? 0) || 0;
    learned.set(id, {
      id,
      x0: Number(msg.x0) || 0,
      motif: msg.motif,
      reuse,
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
      const text = motifCueText(row.motif, row.reuse, lang);
      lastCue.set(row.motif, t);
      showCue(text);
      return text;
    }
    return null;
  }

  function sendOp(op, name) {
    if (typeof send === "function") send({ op, name });
  }

  function render() {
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
      const row = makeEl(doc, "div", "motif-row" + (name === activeMotif ? " active" : ""));
      row.dataset.name = name;
      row.dataset.state = state;
      row.dataset.active = name === activeMotif ? "1" : "0";
      const head = makeEl(doc, "div", "motif-row-head");
      const title = makeEl(doc, "span", "motif-name");
      title.textContent = name;
      const badge = makeEl(doc, "span", "motif-state");
      badge.textContent = motifStateLabel(state, lang);
      const meta = makeEl(doc, "span", "motif-meta");
      const gain = Number.isFinite(Number(item && item.gain)) ? Number(item.gain).toFixed(2) : "0.00";
      const reuse = Number.isFinite(Number(item && item.reuse)) ? Math.floor(Number(item.reuse)) : 0;
      meta.textContent = `gain ${gain} · reuse ${reuse}`;
      head.appendChild(title);
      head.appendChild(badge);
      head.appendChild(meta);
      row.appendChild(head);
      const src = makeEl(doc, "pre", "motif-src");
      src.textContent = String((item && item.source) || "");
      row.appendChild(src);
      const prov = makeEl(doc, "p", "motif-prov");
      const pains = Array.isArray(item && item.pains) ? item.pains.join(", ") : "";
      const sources = Array.isArray(item && item.sources) ? item.sources.join(", ") : "";
      prov.textContent = lang === "zh"
        ? `来源痛点: ${pains || "-"} · 来源: ${sources || "-"}`
        : `pains: ${pains || "-"} · sources: ${sources || "-"}`;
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
    activeMotif = "";
    hideCue();
    render();
  }

  return {
    noteChunk,
    maybeCue,
    setItems,
    setActive,
    render,
    reset,
    hideCue,
    get activeMotif() { return activeMotif; },
    get cue() { return shownCue; },
    get learnedCount() { return learned.size; },
  };
}
