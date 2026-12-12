// JS twin vs Aura for law compose, faces, and the canonical form. The
// fixture is written once and read by scripts/law_compare.aura.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lawBase, lawFace, lawIds, lawSpec, composeLaw, sameLawValues, lawForm } from "../web/law.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";
const ids = lawIds();
const sets = [
  [],
  ["light.1"],
  ["double.1"],
  ["magnet.1"],
  ["feather.2.1"],
  ["cushion.3"],
  ["pocket.3"],
  ["bounce.3"],
  ["light.1", "double.1", "magnet.1"],
  ["feather.1.1", "spring.1.1", "pocket.1.1"],
  ["pocket.1.1", "feather.1.1", "spring.1.1"],
  ["cushion.3", "slide.3", "bounce.3"],
  ["light.3", "boot.3", "feather.3"],
  ["feather.1.1", "feather.2.1"],
];
const fixture = { base: lawBase(), sets, ids };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lumen-law-"));
const file = path.join(dir, "fixture.json");
fs.writeFileSync(file, JSON.stringify(fixture));
try {
  const res = spawnSync(aura, ["--quiet", "--preset", "dev", "scripts/law_compare.aura"], {
    cwd: root,
    env: { ...process.env, AURA_SANDBOX: "off", LAW_FIXTURE: file },
    encoding: "utf8",
    timeout: 60000,
  });
  if (res.status !== 0) throw new Error("aura law compare exit " + res.status + "\n" + res.stderr + res.stdout);
  const line = res.stdout.trim().split("\n").filter(Boolean).pop();
  const out = JSON.parse(line);
  for (let i = 0; i < sets.length; i++) {
    const want = composeLaw(lawBase(), sets[i]);
    if (!sameLawValues(want, out.compose[i])) {
      throw new Error(`compose ${JSON.stringify(sets[i])}: ${JSON.stringify(want)} != ${JSON.stringify(out.compose[i])}`);
    }
  }
  for (const row of out.faces) {
    for (const lang of ["zh", "en"]) {
      const a = lawFace(row.id, lang);
      const b = row[lang];
      if (!b || a.label !== b.label || a.say !== b.say || a.icon !== b.icon || a.tier !== b.tier) {
        throw new Error(`face ${row.id} ${lang}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
      }
    }
  }
  for (let i = 0; i < ids.length; i++) {
    const a = lawForm(ids[i]);
    if (a !== out.forms[i]) throw new Error(`form ${ids[i]}:\n${a}\n${out.forms[i]}`);
    if (!lawSpec(ids[i]).ok) throw new Error("js spec " + ids[i]);
  }
  console.log(`law ok sets ${sets.length} ids ${ids.length}`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
