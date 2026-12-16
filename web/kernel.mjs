// Browser loader for the shared deterministic kernel. The same C source
// builds out/kernel/lumen_kernel.wasm and the server .so; the bridge
// serves it ahead of the checked-in web/lumen_kernel.wasm fallback. The
// page only sends numbers; no theme or gameplay lives here.
//
// A missing file, a wrong ABI, or a failed instantiation returns null and
// web/sim.mjs keeps its JavaScript twin. The loader never throws into the
// render loop.

import { feelNum } from "./feel-table.mjs";

const STRIDE = 12;
const SLOTS = 16;
const RULES = 30;
const EVENTS = ["ok", "coin", "spring", "bump", "oops", "dead"];

export async function loadKernel(url = new URL("./lumen_kernel.wasm", import.meta.url)) {
  if (typeof WebAssembly === "undefined") return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return createKernel(await response.arrayBuffer());
  } catch {
    return null;
  }
}

export function createKernel(bytes) {
  try {
    const module = new WebAssembly.Module(bytes);
    const instance = new WebAssembly.Instance(module, {});
    return createKernelFromInstance(instance);
  } catch {
    return null;
  }
}

export function createKernelFromInstance(instance) {
  const e = instance.exports;
  if (!e || e.lumen_abi_version() !== 1) return null;
  const memory = e.memory;
  const data = () => new DataView(memory.buffer);
  const playerPtr = e.lumen_wasm_player();
  const piecesPtr = e.lumen_wasm_pieces();
  const lensPtr = e.lumen_wasm_lens();
  const rulesPtr = e.lumen_wasm_rules();
  const capacity = e.lumen_wasm_capacity();
  const inst = e.lumen_create(4096);
  let scratch = new Array(16).fill(0);

  function rulesWord(rules, key, fallback) {
    const v = rules && rules[key];
    return Number.isFinite(v) ? v : fallback;
  }
  function bit(v) {
    return v === true || (Number.isFinite(v) && v >= 1) ? 1 : 0;
  }

  function writeRules(rules) {
    const d = data();
    const r = [
      rulesWord(rules, "g", 32), rulesWord(rules, "jump", 11.2),
      rulesWord(rules, "speed", 5), rulesWord(rules, "slide", 0.48),
      rulesWord(rules, "coyote", 0.12), rulesWord(rules, "forgive", 0.12),
      rulesWord(rules, "ph", feelNum("ph")), rulesWord(rules, "pw", feelNum("pw")),
      rulesWord(rules, "sh", feelNum("sh")), rulesWord(rules, "worth", 25),
      bit(rules && rules.air), rulesWord(rules, "magnet", 0),
      rulesWord(rules, "pickup-pad", feelNum("pickup-pad")),
      rulesWord(rules, "jump-buffer", feelNum("jump-buffer")),
      rulesWord(rules, "slide-buffer", feelNum("slide-buffer")),
      bit(rules && rules.strict), bit(rules && rules.varJump),
      rulesWord(rules, "varMin", 0.06), rulesWord(rules, "varFall", 1.45),
      rulesWord(rules, "varCut", 3), rulesWord(rules, "varHalf", 1),
      rulesWord(rules, "varSnap", 0), feelNum("grace"), feelNum("drag"),
      feelNum("drag-scale"), feelNum("takeoff"), 1.8, 160, 16, 15,
    ];
    for (let i = 0; i < RULES; i++) d.setFloat64(rulesPtr + i * 8, r[i], true);
  }

  // Copy in, call, copy out. Only rows the kernel may change are copied
  // back; a list that came back identical keeps its JS identity.
  function pack(p, pieces) {
    const d = data();
    for (let i = 0; i < SLOTS; i++) {
      const v = p[i];
      scratch[i] = Number.isFinite(v) ? v : 0;
      d.setFloat64(playerPtr + i * 8, scratch[i], true);
    }
    const n = Math.min(pieces.length, capacity);
    for (let i = 0; i < n; i++) {
      const q = pieces[i];
      const len = Math.min(q.length, STRIDE);
      for (let j = 0; j < STRIDE; j++) {
        d.setFloat64(piecesPtr + (i * STRIDE + j) * 8, j < len && Number.isFinite(q[j]) ? q[j] : 0, true);
      }
      d.setUint32(lensPtr + i * 4, len, true);
    }
    return n;
  }

  function unpack(p, pieces, n) {
    const d = data();
    for (let i = 0; i < SLOTS; i++) p[i] = d.getFloat64(playerPtr + i * 8, true);
    for (let i = 0; i < n; i++) {
      const q = pieces[i];
      const wasCoin = q[0] === 5;
      const len = d.getUint32(lensPtr + i * 4, true);
      if (Array.isArray(q) && q.length < len) q.length = len;
      const stop = Math.min(len, Array.isArray(q) ? q.length : len);
      for (let j = 0; j < stop; j++) q[j] = d.getFloat64(piecesPtr + (i * STRIDE + j) * 8, true);
      if (wasCoin && q[0] === 0) {
        const own = q[6];
        q.paid = Number.isFinite(own) && own > 0 ? own : 25;
      }
    }
  }

  return {
    abi: 1,
    step(p, pieces, rules, dt, maxX, held, roadScale) {
      const n = pack(p, pieces);
      writeRules(rules || {});
      let ev;
      try {
        ev = e.lumen_step(inst, playerPtr, piecesPtr, n, lensPtr, rulesPtr,
          RULES, dt, held ? 1 : 0,
          Number.isFinite(maxX) ? maxX : 1e300,
          Number.isFinite(roadScale) ? roadScale : 1);
      } catch {
        return null;
      }
      if (!(ev >= 0 && ev <= 5)) return null;
      unpack(p, pieces, n);
      return EVENTS[ev];
    },
    stateHash(p, pieces) {
      const n = pack(p, pieces);
      const lo = Number(e.lumen_state_hash_lo(playerPtr, piecesPtr, n, lensPtr) & 0xffffffffn);
      const hi = Number(e.lumen_state_hash_hi(playerPtr, piecesPtr, n, lensPtr) & 0xffffffffn);
      return `${hi.toString(16).padStart(8, "0")}${lo.toString(16).padStart(8, "0")}`;
    },
  };
}
