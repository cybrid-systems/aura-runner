// Dev feel panel. Mounted only for ?tune. A slider commits through the
// same propose door as an import, and the next physics step reads it.
// Picture rates and the takeoff, penalty, and box windows have not
// been playtested. 0.10–0.20 on coyote and the buffers is that same
// kind of derived window.

import { DT, makePlayer, pressJump, rulesOf, step } from "./sim.mjs";
import {
  apexTime, exportFeel, feelDefaults, feelNum, feelSpecs, feelValues,
  importFeel, installFeel, jumpHeight, proposeApex, proposeFeel, proposeHeight,
} from "./feel-table.mjs";

const LABEL = {
  takeoff: "起跳",
  coyote: "郊狼时间",
  forgive: "宽容",
  "jump-buffer": "跳跃缓冲",
  "slide-buffer": "滑铲缓冲",
  "pickup-pad": "拾取边",
  grace: "受击无敌",
  drag: "受击减速",
  "drag-scale": "减速比例",
  ph: "受击高度",
  pw: "受击宽度",
  sh: "滑铲高度",
  g: "重力",
  jump: "起跳速度",
  slide: "滑铲时长",
  speed: "跑速",
  "lean-k": "侧倾",
  "land-per-s": "落地",
  "pulse-per-s": "脉冲",
  "reject-per-s": "拒绝",
  "follow-l-k": "跟随低",
  "follow-s-k": "跟随滑",
  "follow-h-k": "跟随高",
  "cam-y-k": "镜头高度缓动",
  "cam-fov-k": "视野缓动",
  "shake-decay": "抖动衰减",
  "shake-max-deg": "抖动上限",
  "shake-near": "近失抖动",
  "shake-hit": "受击抖动",
  "shake-loud": "响声抖动",
  "hit-stop-steps": "顿帧",
  squash: "挤压",
  anticipate: "预备",
  "vy-ref": "落地参考",
  "pickup-stop": "拾取停顿",
  "flash-window": "闪光窗",
  "flash-max": "闪光次数",
  "cam-eye-y": "眼高",
  "cam-back": "镜头后",
  "cam-look-y": "看点高",
  "cam-ahead": "看点前",
  "cam-fov": "视野",
  "lane-omega-high": "换道快",
  "lane-omega-low": "换道慢",
  "lane-zeta": "换道阻尼",
  "grade-light-stop": "轻顿帧",
  "grade-medium-stop": "中顿帧",
  "grade-heavy-stop": "重顿帧",
  "grade-light-trauma": "轻抖动",
  "grade-medium-trauma": "中抖动",
  "grade-heavy-trauma": "重抖动",
  "grade-light-zoom": "轻推镜",
  "grade-medium-zoom": "中推镜",
  "grade-heavy-zoom": "重推镜",
  "grade-light-zoom-in": "轻推进",
  "grade-medium-zoom-in": "中推进",
  "grade-heavy-zoom-in": "重推进",
  "grade-light-zoom-out": "轻拉回",
  "grade-medium-zoom-out": "中拉回",
  "grade-heavy-zoom-out": "重拉回",
  "grade-light-flash": "轻闪",
  "grade-medium-flash": "中闪",
  "grade-heavy-flash": "重闪",
  "grade-light-layers": "轻音层",
  "grade-medium-layers": "中音层",
  "grade-heavy-layers": "重音层",
  "slow-steps": "慢动作",
  "zoom-cap": "推镜上限",
  "danger-lo": "暗角弱",
  "danger-hi": "暗角强",
};

const HEAD = { design: "动作", derived: "导出量", present: "画面" };

export function openFair(vals) {
  const rules = rulesOf(
    vals.g, vals.jump, vals.speed, vals.slide, vals.coyote, vals.forgive,
    vals["pickup-pad"], vals["jump-buffer"], vals["slide-buffer"],
  );
  const open = [[1, 0, 80, 0.45, 0]];
  const p = makePlayer(1);
  pressJump(p);
  for (let i = 0; i < 140; i++) {
    if (!(p[5] > 0)) return false;
    step(p, open, rules, DT);
  }
  return p[5] > 0 && p[1] <= 0.001;
}

function stepOf(spec) {
  const text = String(spec.default);
  const dot = text.indexOf(".");
  const places = dot < 0 ? 0 : text.length - dot - 1;
  if (places <= 0) return 1;
  if (places === 1) return 0.1;
  return 0.01;
}

function format(n) {
  if (!Number.isFinite(n)) return "";
  return String(Math.round(n * 1000) / 1000);
}

function heightAt(v) {
  const g = feelNum("g");
  const t = feelNum("takeoff");
  return 0.5 * v * t + (v * v) / (2 * g);
}

function accepted(msg) {
  return !!(msg && (msg.ok === true || msg.ok === 1));
}

export function mountTune(root, port) {
  const send = port && port.send ? port.send : () => false;
  const apply = port && port.apply ? port.apply : () => {};
  const snapshot = port && port.snapshot ? port.snapshot : () => null;
  const restore = port && port.restore ? port.restore : () => {};
  const echo = port && port.echo ? port.echo : () => {};
  root.replaceChildren();
  const title = document.createElement("h2");
  title.textContent = "手感";
  const hint = document.createElement("p");
  hint.className = "tune-hint";
  hint.setAttribute("role", "status");
  root.append(title, hint);

  const rows = [];
  let layer = "";
  for (const spec of feelSpecs()) {
    if (spec.layer !== layer) {
      layer = spec.layer;
      const h = document.createElement("p");
      h.className = "tune-layer";
      h.textContent = HEAD[layer] || layer;
      root.append(h);
    }
    const label = document.createElement("label");
    const name = document.createElement("span");
    name.textContent = LABEL[spec.name] || spec.name;
    const out = document.createElement("span");
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(spec.min);
    input.max = String(spec.max);
    input.step = String(stepOf(spec));
    input.value = String(feelNum(spec.name));
    input.setAttribute("aria-label", name.textContent);
    label.append(name, out, input);
    root.append(label);
    rows.push({ spec, input, out });
    input.addEventListener("input", () => {
      out.textContent = format(Number(input.value));
    });
    input.addEventListener("change", () => {
      commit(spec.name, Number(input.value), "row");
    });
  }

  const derived = document.createElement("p");
  derived.className = "tune-layer";
  derived.textContent = "设计视图";
  root.append(derived);
  const height = slider("跳跃高度", "height");
  const apex = slider("到顶时间", "apex");
  root.append(height.label, apex.label);

  const box = document.createElement("textarea");
  box.rows = 6;
  box.spellcheck = false;
  box.setAttribute("aria-label", "手感配置");
  const bar = document.createElement("p");
  bar.className = "tune-bar";
  const exp = button("导出", () => {
    box.value = exportFeel();
    note("");
  });
  const imp = button("导入", () => doImport(box.value));
  const reset = button("回到出厂", () => doImport(exportFeel(feelDefaults())));
  bar.append(exp, imp, reset);
  root.append(box, bar);

  let pending = null;

  function note(text) {
    hint.textContent = text || "";
  }

  function button(text, on) {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = text;
    el.addEventListener("click", on);
    return el;
  }

  function slider(text, kind) {
    const label = document.createElement("label");
    const name = document.createElement("span");
    name.textContent = text;
    const out = document.createElement("span");
    const input = document.createElement("input");
    input.type = "range";
    input.step = "0.01";
    input.setAttribute("aria-label", text);
    label.append(name, out, input);
    input.addEventListener("input", () => {
      out.textContent = format(Number(input.value));
    });
    input.addEventListener("change", () => {
      commit(kind, Number(input.value), kind);
    });
    return { label, input, out, kind };
  }

  function paint() {
    for (const row of rows) {
      const n = feelNum(row.spec.name);
      row.input.value = String(n);
      row.out.textContent = format(n);
    }
    const hb = { min: heightAt(9), max: heightAt(16) };
    height.input.min = String(Math.min(hb.min, hb.max));
    height.input.max = String(Math.max(hb.min, hb.max));
    const h = jumpHeight();
    height.input.value = String(h);
    height.out.textContent = format(h);
    const j = feelNum("jump");
    const t = feelNum("takeoff");
    const lo = t + j / 40;
    const hi = t + j / 18;
    apex.input.min = String(Math.min(lo, hi));
    apex.input.max = String(Math.max(lo, hi));
    const a = apexTime();
    apex.input.value = String(a);
    apex.out.textContent = format(a);
  }

  function commit(name, value, kind) {
    const tableBefore = feelValues();
    const rulesBefore = snapshot();
    const result = kind === "height" ? proposeHeight(value, openFair)
      : kind === "apex" ? proposeApex(value, openFair)
      : proposeFeel(name, value, openFair);
    if (!result.ok) {
      note(result.hint);
      paint();
      return;
    }
    const touched = kind === "height" ? "jump" : kind === "apex" ? "g" : name;
    apply(touched, false);
    pending = { tableBefore, rulesBefore };
    if (!send({ op: "feel", name: touched, value: feelNum(touched) })) {
      pending = null;
      note("服务器没开，这一步只改了本地");
    } else note("");
    paint();
  }

  function doImport(text) {
    const tableBefore = feelValues();
    const rulesBefore = snapshot();
    const result = importFeel(text, openFair);
    if (!result.ok) {
      note(result.hint);
      paint();
      return;
    }
    apply("", true);
    pending = { tableBefore, rulesBefore };
    if (!send({ op: "feel", text: exportFeel() })) {
      pending = null;
      note("服务器没开，这一步只改了本地");
    } else note("");
    paint();
  }

  function hear(msg) {
    if (!pending) {
      if (msg && !accepted(msg) && msg.hint) note(msg.hint);
      return;
    }
    if (!accepted(msg)) {
      installFeel(pending.tableBefore);
      restore(pending.rulesBefore);
      note((msg && msg.hint) || "这次不公平，已回到上一份");
    } else {
      echo(msg);
      note("");
    }
    pending = null;
    paint();
  }

  paint();
  box.value = exportFeel();
  return { hear };
}
