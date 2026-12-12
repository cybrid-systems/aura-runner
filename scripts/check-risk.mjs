// Side-line skill mark. The Aura gate lives in tests/coins_test.aura
// and scripts/play-review.aura. This file checks the page numbers.

import { daring, DARING_POINTS, flowBlank, flowFill, FLOW_DARING } from "../web/score.mjs";
import fs from "node:fs";

const got = daring(1, 0, 1);
if (got.points !== DARING_POINTS || got.text !== "Daring! +24") {
  throw new Error("daring mark " + got.points + " " + got.text);
}
const filled = flowFill(flowBlank(), "daring", true);
if (Math.abs(filled.bar - FLOW_DARING) > 1e-9 || filled.on) {
  throw new Error("daring flow " + filled.bar);
}
const held = flowFill(flowBlank(), "daring", false);
if (held.bar !== 0) throw new Error("daring flow while off");

const page = fs.readFileSync("web/main.mjs", "utf8");
const render = fs.readFileSync("web/render.mjs", "utf8");
const core = fs.readFileSync("core/main.aura", "utf8");
if (!page.includes('params.get("risk") === "0"')) throw new Error("risk switch");
if (!page.includes('params.get("kids") === "1"')) throw new Error("kids clock");
if (!page.includes('noteFlow("daring")')) throw new Error("flow feed");
if (!core.includes("(coin-risk-attach coins b next-id risk-on kids-on")) {
  throw new Error("core attach");
}
const halo = render.slice(render.indexOf("const risk = q.length > 7"));
if (!halo.includes("drawLoot(here, y, s * 1.22, riskKind)")) throw new Error("risk halo");
if (halo.slice(0, 500).includes("createFramebuffer")) throw new Error("new pass");

console.log("risk ok daring " + got.points + " flow " + FLOW_DARING);
