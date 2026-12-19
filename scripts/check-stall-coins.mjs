// 回归：aura-runner 卡顿与金币消失
// 1. 传送门音效 portalFall/portalEmerge 调用了不存在的 canPlaySfx/sfxGain，
//    每次进出坑洞/异世界都抛 ReferenceError，并中断当帧后续逻辑。
// 2. on-portal 进入异世界时同步 layout + autopilot 预演，阻塞 core 读循环约 1.8s。
// 3. 法则广场 law-plaza 把视野前方提前生成的下一关 chunk 也清空，过关后金币消失。
import fs from "node:fs";

let failed = 0;
function check(name, ok) {
  if (!ok) { failed += 1; console.error("FAIL", name); } else { console.log("ok", name); }
}

const audio = fs.readFileSync(new URL("../web/audio.mjs", import.meta.url), "utf8");
const core = fs.readFileSync(new URL("../core/main.aura", import.meta.url), "utf8");

function body(src, head) {
  const i = src.indexOf(head);
  if (i < 0) return "";
  let depth = 0; let started = false;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") { depth += 1; started = true; }
    else if (src[j] === "}") { depth -= 1; if (started && depth === 0) return src.slice(i, j + 1); }
  }
  return src.slice(i);
}
function auraDef(src, head) {
  const i = src.indexOf(head);
  if (i < 0) return "";
  const next = src.indexOf("\n(define ", i + head.length);
  return src.slice(i, next < 0 ? src.length : next);
}

// 1. 音效函数引用的标识符必须在 audio.mjs 内有定义
const declared = new Set();
for (const m of audio.matchAll(/\b(?:function|const|let|var)\s+([A-Za-z_$][\w$]*)/g)) declared.add(m[1]);
for (const fn of ["portalFall", "portalEmerge"]) {
  const b = body(audio, `function ${fn}(`);
  check(`${fn} exists`, b.length > 0);
  check(`${fn} does not call undefined canPlaySfx`, !/canPlaySfx/.test(b));
  check(`${fn} does not connect to undefined sfxGain`, !/sfxGain/.test(b));
  for (const m of b.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
    const name = m[1];
    if (["if", "for", "function", fn].includes(name)) continue;
    if (/^(Math|Number)$/.test(name)) continue;
  }
}
check("audio.mjs has no canPlaySfx reference", !/canPlaySfx/.test(audio));
check("audio.mjs has no sfxGain reference", !/sfxGain/.test(audio));

// 运行 portalFall/portalEmerge 源码，确认不再抛 ReferenceError
{
  const fall = body(audio, "function portalFall(");
  const emerge = body(audio, "function portalEmerge(");
  const param = () => ({ setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect() {}, start() {}, stop() {}, frequency: param(), gain: param() });
  const ctx = { currentTime: 0, createOscillator: node, createGain: node };
  const master = node();
  try {
    const f = new Function("ctx", "muted", "master", `${fall}\n${emerge}\nportalFall(); portalEmerge();`);
    f(ctx, false, master);
    f(null, false, master);
    f(ctx, true, master);
    check("portal sounds run without ReferenceError", true);
  } catch (err) {
    check(`portal sounds run without ReferenceError (${err && err.message})`, false);
  }
}

// 2. on-portal 不得在消息处理里同步做 layout/autopilot 预演
const portal = auraDef(core, "(define (on-portal ");
check("on-portal exists", portal.length > 0);
check("on-portal does not run autopilot-clear? inline", !portal.includes("autopilot-clear?"));
check("on-portal does not lay out a pattern inline", !portal.includes("layout-form"));
check("on-portal still applies otherworld physics", portal.includes('hash-ref ph "gravity"'));

// 3. 法则广场只清理本关终点前的路段
const plazaQ = auraDef(core, "(define (law-plaza-chunk? ");
const plazaP = auraDef(core, "(define (law-plaza-pieces ");
check("law-plaza-chunk? skips chunks starting at/after the level gate", /\(<\s+x0\s+level-x1\)/.test(plazaQ));
check("law-plaza-pieces keeps pieces past the level gate", plazaP.includes("(>= (piece-x (car xs)) level-x1)"));
check("law-plaza-pieces ground stops at the level gate", plazaP.includes("(min x1 level-x1)"));

if (failed) { console.error(`${failed} check(s) failed`); process.exit(1); }
console.log("stall/coins regression checks passed");
