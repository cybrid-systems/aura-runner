// Pure portal state: sanitize an offer, map a lane or a 1/2/3 key to a
// card, and turn active laws into chips. No DOM.
import { LAW_ICONS, lawFace, lawSpec } from "./law.mjs";

const MAX_TEXT = 24;

function cleanText(v, n = MAX_TEXT) {
  if (typeof v !== "string") return "";
  const s = v.replace(/[\r\n\t]/g, " ").trim();
  return s.length > n ? s.slice(0, n) : s;
}

export function offerCards(msg) {
  if (!msg || !Array.isArray(msg.cards) || msg.cards.length !== 3) return [];
  const out = [];
  const lanes = new Set();
  for (const row of msg.cards) {
    if (!row || typeof row !== "object") return [];
    const spec = lawSpec(row.id);
    if (!spec.ok) return [];
    const lane = Number(row.lane);
    if (!Number.isInteger(lane) || lane < 0 || lane > 2 || lanes.has(lane)) return [];
    lanes.add(lane);
    const face = lawFace(row.id, "zh");
    const icon = LAW_ICONS.includes(row.icon) ? row.icon : face.icon;
    out.push({
      id: spec.id,
      lane,
      label: cleanText(row.label) || face.label,
      say: cleanText(row.say) || face.say,
      icon,
      tier: Number.isInteger(row.tier) ? row.tier : spec.tier,
    });
  }
  out.sort((a, b) => a.lane - b.lane);
  return out;
}

export function lanePick(cards, lane) {
  if (!Array.isArray(cards)) return "";
  const row = cards.find((c) => c && c.lane === Number(lane));
  return row ? row.id : "";
}

export function keyPick(cards, key) {
  if (!Array.isArray(cards)) return -1;
  const s = String(key || "");
  let lane = -1;
  if (s === "1" || s === "Digit1" || s === "Numpad1") lane = 0;
  else if (s === "2" || s === "Digit2" || s === "Numpad2") lane = 1;
  else if (s === "3" || s === "Digit3" || s === "Numpad3") lane = 2;
  if (lane < 0) return -1;
  const row = cards.find((c) => c && c.lane === lane);
  return row ? lane : -1;
}

export function trailRows(nodes, lang = "zh") {
  if (!Array.isArray(nodes)) return [];
  const out = [];
  for (const node of nodes) {
    if (!node || node.kind !== "KEEP" || node.arm !== "laws") continue;
    const snap = node.snap || {};
    const rows = Array.isArray(snap.laws) ? snap.laws : [];
    const last = rows.length ? rows[rows.length - 1] : null;
    const spec = last ? lawSpec(last.id) : null;
    const face = spec && spec.ok ? lawFace(spec.id, lang === "en" ? "en" : "zh") : null;
    out.push({
      level: Number.isInteger(snap.level) ? snap.level : 0,
      id: spec && spec.ok ? spec.id : "",
      label: face ? face.label : "",
      icon: face ? face.icon : "",
      tier: spec && spec.ok ? spec.tier : 0,
      cue: cleanText(node.cue, 40),
    });
  }
  return out;
}

export function activeChips(active, lang = "zh") {
  if (!Array.isArray(active)) return [];
  const out = [];
  for (const row of active) {
    if (!row || typeof row !== "object") continue;
    const spec = lawSpec(row.id);
    if (!spec.ok) continue;
    const face = lawFace(row.id, lang === "en" ? "en" : "zh");
    out.push({
      id: spec.id,
      label: face.label,
      say: face.say,
      icon: face.icon,
      tier: spec.tier,
      ttl: Number.isInteger(row.ttl) ? row.ttl : 0,
    });
  }
  return out;
}
