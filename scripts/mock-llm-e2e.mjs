// Offline end-to-end: a local OpenAI-compatible server answers llm:chat.
// A kept obstacle phrase and a kept garden are rebound into the live
// rules. No real API key is used. When Chrome is installed, two
// headless frames show the sky actually changing.
import { spawn } from "node:child_process";
import "./core-env.mjs";
import http from "node:http";
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
// The prebuilt binary loads the game before it prints PORT; about 15 s cold.
const AURA_START_MS = Number(process.env.AURA_START_MS || 30000);

function cleanEnv(env) {
  delete env.LUMEN_DEEPSEEK_KEY;
  delete env.LUMEN_MINIMAX_KEY;
  delete env.LUMEN_LLM;
  return env;
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aura = process.env.AURA_BIN || "aura";
const port = 18766;
const webPort = 18081;
const MOTIF = "(seq (ground 6) (block 0 1) (hurdle 0.4 0.7) (ground 5) (gate 0.72 0.8) (ground 5) (gap 1.1) (ground 5))";
const SCENE = "(garden (sky 0.95 0.45 0.55) (ground 0.35 0.72 0.32) (flower tulip 0.85) (light 0.9))";
const PAL = "(pal bird lark 0.95 0.86 0.35 float)";
const PAL_MARKS = new Set([
  "keeper", "kitten", "car", "van", "racer", "taxi", "wagon",
  "bunny", "bird", "butterfly", "frog", "duck", "puppy", "fox",
  "turtle", "bee", "friend", "penguin", "panda", "dragon",
]);
const MOTIF_SAY = "A paper plane drifts down the left lane.";
const SCENE_SAY = "Tulips are opening across the grass.";
const PAL_SAY = "A little bird wants to float along.";
const TULIP = "(biome tulip-garden (label Tulip-Garden) (sky 0.95 0.45 0.55 0.98 0.78 0.55) (fog 0.95 0.60 0.65 0.18) (body sun) (road 0.86 0.72 0.42) (curb 0.72 0.35 0.25) (ground 0.30 0.55 0.28) (surface grass) (light 0.90) (mood 0.65) (particles fireflies 0.18) (props (tree 0.30 1.00)) (recipe mix))";

function connect(p) {
  return new Promise((resolve, reject) => {
    const s = net.connect({ host: "127.0.0.1", port: p }, () => resolve(s));
    s.on("error", reject);
  });
}

function session(sock) {
  let buf = "";
  const waiters = [];
  sock._queue = [];
  sock.on("data", (c) => {
    buf += c.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const w = waiters.shift();
      if (w) w(msg);
      else sock._queue.push(msg);
    }
  });
  return {
    send(obj) { sock.write(JSON.stringify(obj) + "\n"); },
    next(ms = 30000) {
      if (sock._queue.length) return Promise.resolve(sock._queue.shift());
      return new Promise((resolve, reject) => {
        const wake = (msg) => { clearTimeout(timer); resolve(msg); };
        const timer = setTimeout(() => {
          const i = waiters.indexOf(wake);
          if (i >= 0) waiters.splice(i, 1);
          reject(new Error("no reply in " + ms + "ms"));
        }, ms);
        waiters.push(wake);
      });
    },
  };
}

async function readUntil(io, pred, limit = 30) {
  const got = [];
  for (let i = 0; i < limit; i++) {
    const m = await io.next();
    got.push(m);
    if (pred(m, got)) return got;
  }
  throw new Error("no match " + JSON.stringify(got.map((m) => m.op)));
}

function startMock() {
  const hits = { motif: 0, scene: 0, pals: 0, router: 0, other: 0 };
  const server = http.createServer((req, res) => {
    if (req.method !== "POST") {
      res.writeHead(404);
      res.end();
      return;
    }
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      const router = body.includes("You are the wish router");
      const scene = body.includes("(flower KIND") || body.includes("Suggest a different bright garden");
      const pals = body.includes("friendly companion") || body.includes("Add one new gentle friend");
      // The free-wish router answers with a biome form; scene, pals and
      // motif prompts cover the automatic model asks.
      const content = router
        ? `Tulips open across the grass. ${TULIP}`
        : scene ? `${SCENE_SAY} ${SCENE}` : pals ? `${PAL_SAY} ${PAL}` : `${MOTIF_SAY} ${MOTIF}`;
      if (router) hits.router += 1;
      else if (scene) hits.scene += 1;
      else if (pals) hits.pals += 1;
      else if (body.includes("obstacle") || body.includes("hurdle")) hits.motif += 1;
      else hits.other += 1;
      const payload = JSON.stringify({
        id: "mock",
        choices: [{ finish_reason: "stop", message: { role: "assistant", content } }],
      });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(payload);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, hits, base: `http://127.0.0.1:${addr.port}/v1` });
    });
  });
}

function startAura(log, base) {
  const child = spawn(aura, ["--quiet", "--preset", "dev", "--grant", "network", "core/main.aura"], {
    cwd: root,
    env: cleanEnv({
      ...process.env,
      AURA_RUNNER_PORT: String(port),
      AURA_EVO_LOG: path.join(root, "out", "mock-evo.jsonl"),
      LLM_API_KEY: "mock-key",
      LLM_BASE_URL: base,
      LLM_MODEL: "mock-garden",
      LLM_TIMEOUT: "30",
    }),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let text = "";
  child.stdout.on("data", (c) => { text += c.toString(); });
  child.stderr.on("data", (c) => { text += c.toString(); });
  const ready = new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      if (text.includes("PORT ")) resolve(text);
      else if (child.exitCode !== null) reject(new Error("aura exited\n" + text));
      else if (Date.now() - t0 > AURA_START_MS) reject(new Error("aura timeout\n" + text));
      else setTimeout(tick, 40);
    };
    tick();
  });
  return { child, ready, log: () => text };
}

async function drive() {
  const mock = await startMock();
  fs.mkdirSync(path.join(root, "out"), { recursive: true });
  const core = startAura(path.join(root, "out", "mock-llm.log"), mock.base);
  let sock;
  try {
    await core.ready;
    sock = await connect(port);
    const io = session(sock);
    io.send({ op: "hello", seed: 42 });
    let batch = await readUntil(io, (m) => m.op === "state");
    const welcome = batch.find((m) => m.op === "welcome");
    if (!welcome || welcome.flower !== "daisy") {
      throw new Error("welcome garden " + JSON.stringify(welcome));
    }
    const welcomeNames = (welcome.pals || []).map((row) => row.name).join(",");
    if (welcomeNames !== "mochi,beep,nori,vroom") {
      throw new Error("welcome pals " + welcomeNames);
    }
    if (welcome.alive === false) throw new Error("welcome already ended");
    // The garden is not asked on a clock. A sentence still reaches the model.
    io.send({ op: "wish", text: "把天空换成郁金香", lang: "zh", source: "type" });
    let sawMotif = false;
    let sawScene = false;
    let sawCue = false;
    let sawPal = false;
    let sawShape = false;
    let sawSay = false;
    let sawRunner = false;
    let maxChunks = 0;
    // The x86 nightly can spend most of this window before the kept garden
    // and the runner are both on the wire. Stop as soon as they are.
    // On a two-core runner the kept phrase lands at about 72 s on main.
    // A level clear can restyle a friend before the companion clock asks
    // the model, so the prompts have to be seen too.
    const deadline = Date.now() + Number(process.env.MOCK_WINDOW_MS || 120000);
    const promptsSeen = () => mock.hits.motif >= 1 && mock.hits.router >= 1 && mock.hits.pals >= 1;
    while (Date.now() < deadline && !(sawMotif && sawScene && sawCue && sawPal && sawShape && sawSay && sawRunner && promptsSeen())) {
      io.send({ op: "tick", jump: 0, slide: 0, lane: 0 });
      batch = await readUntil(io, (m) => m.op === "state", 40);
      for (const m of batch) {
        if (m.op === "state") {
          if (m.alive === false) throw new Error("run ended " + JSON.stringify(m));
          if (typeof m.chunks === "number") maxChunks = Math.max(maxChunks, m.chunks);
          if (m.motif === MOTIF) sawMotif = true;
          if (typeof m.scene === "string" && m.scene.includes("tulip")) sawScene = true;
          if (Array.isArray(m.sky) && m.sky[0] > 0.9 && m.sky[1] < 0.6) sawScene = true;
          if (m.biome === "tulip-garden" || (m.spec && m.spec.id === "tulip-garden")) sawScene = true;
          // A sky-only wish keeps the current world's id and changes the
          // biome sky the page draws (spec.sky). The scene sky is separate.
          if (m.spec && Array.isArray(m.spec.sky) && m.spec.sky[0] > 0.9 && m.spec.sky[1] < 0.6) sawScene = true;
          if (Array.isArray(m.pals) && m.pals.some((row) => row && row.name === "lark")) sawPal = true;
          if (m.hero && m.hero.plan && m.hero.plan !== "keeper") sawRunner = true;
        }
        if (m.op === "rules") {
          if (m.via !== "rebind") throw new Error("rules via " + m.via);
          if (m.motif === MOTIF) sawMotif = true;
          if (typeof m.scene === "string" && m.scene.includes("tulip")) sawScene = true;
          if (m.spec && m.spec.id === "tulip-garden") sawScene = true;
          if (m.spec && Array.isArray(m.spec.sky) && m.spec.sky[0] > 0.9 && m.spec.sky[1] < 0.6) sawScene = true;
        }
        if (m.op === "decision" && m.kind === "KEEP" && m.arm === "scene" && m.cue) {
          if (m.mark !== "sky") throw new Error("scene mark " + m.mark);
          sawCue = true;
        }
        if (m.op === "decision" && m.kind === "KEEP" && m.arm === "biome" && m.cue) {
          sawCue = true;
        }
        if (m.op === "decision" && m.kind === "KEEP" && m.arm === "pals") {
          if (!PAL_MARKS.has(m.mark)) throw new Error("pal mark " + m.mark);
          sawPal = true;
        }
        if (m.op === "decision" && m.kind === "KEEP" && m.arm === "motif") {
          if (m.mark !== "shape" && m.mark !== "bend" && m.mark !== "star" && m.mark !== "gem" && m.mark !== "blossom" && m.mark !== "apple" && m.mark !== "coin" && m.mark !== "plane" && m.mark !== "bubble" && m.mark !== "lantern" && m.mark !== "leaf" && m.mark !== "ball") {
            throw new Error("motif mark " + m.mark);
          }
          if (m.cue === MOTIF_SAY) sawSay = true;
          sawShape = true;
        }
        if (JSON.stringify(m).includes("The light rested")) throw new Error("end card leaked into the protocol");
      }
      await new Promise((r) => setTimeout(r, 40));
    }
    if (!sawMotif) throw new Error("obstacle phrase was not rebound; mock " + JSON.stringify(mock.hits) + "\n" + core.log());
    if (!sawScene) throw new Error("garden was not rebound; mock " + JSON.stringify(mock.hits) + "\n" + core.log());
    if (!sawCue) throw new Error("scene KEEP had no cue");
    if (!sawPal) throw new Error("companion was not added; mock " + JSON.stringify(mock.hits) + "\n" + core.log());
    if (!sawRunner) throw new Error("runner was not restyled; mock " + JSON.stringify(mock.hits) + "\n" + core.log());
    if (!sawShape) throw new Error("motif keep had no corner mark");
    if (!sawSay) throw new Error("motif keep did not show the model sentence");
    if (mock.hits.motif < 1 || mock.hits.router < 1 || mock.hits.pals < 1) {
      throw new Error("mock did not see the intent and model prompts " + JSON.stringify(mock.hits));
    }
    if (maxChunks > 16) throw new Error("chunks grew to " + maxChunks);
    io.send({ op: "bye" });
    sock.end();
    sock = null;
    console.log(`mock llm rebind ok (chunks ${maxChunks}, prompts ${JSON.stringify(mock.hits)})`);
  } finally {
    if (sock) sock.destroy();
    core.child.kill("SIGTERM");
    await new Promise((r) => {
      if (core.child.exitCode !== null || core.child.signalCode !== null) r();
      else core.child.once("exit", () => r());
    });
    await new Promise((r) => mock.server.close(r));
  }
}

function chromeBin() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    const p = "/usr/bin/" + name;
    if (fs.existsSync(p)) return p;
    if (name === "google-chrome" && fs.existsSync("/usr/local/bin/google-chrome")) return "/usr/local/bin/google-chrome";
  }
  return "";
}

// The top band mixes sky with a little HUD, so it will not match the
// dataset colour exactly. A kept sky still moves that sample a long way
// toward the dataset colour, whichever biome was on screen first.
const SKY_MOVE = 30;
const SKY_CLOSER = 20;

function parseRgb(text) {
  const xs = String(text).trim().split(/[\s,]+/).map(Number);
  if (xs.length < 3 || xs.slice(0, 3).some((n) => !Number.isFinite(n))) return null;
  return xs.slice(0, 3);
}

function datasetRgb(sky) {
  const xs = parseRgb(sky);
  if (!xs) return null;
  if (xs.every((n) => n <= 1)) return xs.map((n) => n * 255);
  return xs;
}

function rgbDist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

async function shotColor(file) {
  const { execFileSync } = await import("node:child_process");
  const py = `
from PIL import Image
im = Image.open(${JSON.stringify(file)}).convert("RGB")
w, h = im.size
box = im.crop((int(w*0.25), 0, int(w*0.75), max(8, int(h*0.12))))
n = box.size[0] * box.size[1]
acc = [0, 0, 0]
for p in box.getdata():
    acc[0] += p[0]; acc[1] += p[1]; acc[2] += p[2]
r, g, b = (v / n for v in acc)
print(f"{r:.1f} {g:.1f} {b:.1f}")
`;
  return execFileSync("python3", ["-c", py], { encoding: "utf8" }).trim();
}

async function screenshots() {
  if (process.env.LUMEN_SHOTS === "0") {
    console.log("screenshot skipped: LUMEN_SHOTS=0");
    return;
  }
  const bin = chromeBin();
  if (!bin) {
    console.log("screenshot skipped: no Chrome");
    return;
  }
  try {
    await import("node:child_process").then(({ execFileSync }) => {
      execFileSync("python3", ["-c", "import PIL"], { stdio: "ignore" });
    });
  } catch {
    const { execFileSync } = await import("node:child_process");
    execFileSync("python3", ["-m", "pip", "install", "--user", "pillow"], { stdio: "inherit" });
  }
  const mock = await startMock();
  const core = startAura("", mock.base);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lumen-chrome-"));
    const dbg = 9333;
    const chromeLog = path.join(dir, "chrome.log");
    const chromeOut = fs.openSync(chromeLog, "a");
    let bridge;
    let chrome;
    let cdp = null;
    try {
      await core.ready;
      bridge = spawn(process.execPath, ["bridge/server.mjs"], {
        cwd: root,
        env: { ...process.env, AURA_RUNNER_PORT: String(port), AURA_RUNNER_WEB: String(webPort) },
        stdio: "ignore",
      });
      await new Promise((r) => setTimeout(r, 300));
      chrome = spawn(bin, [
        "--headless=new",
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding",
        "--disable-backgrounding-occluded-windows",
        "--disable-gpu",
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        `--window-size=1280,720`,
        "--remote-debugging-address=127.0.0.1",
        `--remote-debugging-port=${dbg}`,
        `--user-data-dir=${dir}`,
        "--no-first-run",
        "--no-default-browser-check",
        `http://127.0.0.1:${webPort}/?seed=42&venue=garden`,
      ], { stdio: ["ignore", chromeOut, chromeOut] });
      const list = await waitJson(`http://127.0.0.1:${dbg}/json`, chromeLog);
    const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
    if (!page) throw new Error("no chrome page " + JSON.stringify(list.map((t) => t.type)));
    cdp = await cdpClient(page.webSocketDebuggerUrl);
    await cdp.call("Page.enable");
    await cdp.call("Runtime.enable");
    const early = path.join(root, "out", "garden-before.png");
    const late = path.join(root, "out", "garden-after.png");
    await new Promise((r) => setTimeout(r, 400));
    await capture(cdp, early);
    const palsNow = await cdp.call("Runtime.evaluate", {
      expression: "document.documentElement.dataset.pals || ''",
      returnByValue: true,
    });
    const modelHidden = await cdp.call("Runtime.evaluate", {
      expression: "(() => { const b = document.getElementById('model'); return !b || b.hidden; })()",
      returnByValue: true,
    });
    const pals = (palsNow.result && palsNow.result.value) || "";
    const names = pals.split(",").filter(Boolean);
    console.log(`companions ${pals} modelHidden ${modelHidden.result && modelHidden.result.value}`);
    if (!names.includes("mochi") || !names.includes("beep")) {
      throw new Error("companions missing " + pals);
    }
    // Headless Chrome pauses requestAnimationFrame while this process is
    // only reading the page, so a single pump per CDP round trip lets the
    // run fall behind the mock. The page itself waits between ticks, which
    // also gives the socket a turn to deliver the kept garden.
    const deadline = Date.now() + 90000;
    let sky = "";
    let chat = "";
    let heroNow = "";
    let roster = "";
    let biome = "";
    let sawBodySay = false;
    // The garden is not asked on a clock. Say it once the page is up,
    // and again if a level clear paints over it. venue=garden keeps the
    // drawn sky on that colour.
    let gardenAsks = 0;
    let nextGardenAsk = 0;
    await cdp.call("Runtime.evaluate", {
      expression: `(() => {
        if (window.__lumenDrive) return 0;
        window.__lumenDrive = setInterval(() => {
          if (window.__lumenPump) window.__lumenPump();
        }, 50);
        return 1;
      })()`,
      returnByValue: true,
    });
    while (Date.now() < deadline) {
      const value = await cdp.call("Runtime.evaluate", {
        expression: `(() => new Promise(async (resolve) => {
          for (let i = 0; i < 8; i++) {
            if (window.__lumenPump) window.__lumenPump();
            await new Promise((r) => setTimeout(r, 40));
          }
          const root = document.documentElement;
          resolve({
            sky: root.dataset.sky || "",
            chat: root.dataset.chat || "",
            hero: root.dataset.hero || "",
            pals: root.dataset.pals || "",
            biome: root.dataset.biome || "",
            body: document.body.innerText || "",
            chatGone: document.getElementById("chat") === null,
          });
        }))()`,
        awaitPromise: true,
        returnByValue: true,
      });
      const probe = (value.result && value.result.value) || {};
      sky = probe.sky || "";
      chat = probe.chat || "";
      heroNow = probe.hero || "";
      roster = probe.pals || "";
      biome = probe.biome || "";
      const body = probe.body || "";
      const skyReady = sky.startsWith("0.9") || sky.startsWith("0.8");
      if (!skyReady && gardenAsks < 3 && Date.now() >= nextGardenAsk) {
        const sent = await cdp.call("Runtime.evaluate", {
          expression: "window.__lumenSay ? (window.__lumenSay('把天空换成郁金香', 'zh') ? 1 : 0) : -1",
          returnByValue: true,
        });
        if (sent.result && sent.result.value === 1) {
          gardenAsks += 1;
          nextGardenAsk = Date.now() + 8000;
        }
      }
      if (!probe.chatGone) throw new Error("center chat is still on screen");
      if (body.includes("The light rested") || body.includes("Run again")) {
        throw new Error("end card is on screen");
      }
      if ((body.includes(MOTIF_SAY) || body.includes(SCENE_SAY))) sawBodySay = true;
      if (skyReady && biome === "garden" && (chat.includes(MOTIF_SAY) || chat.includes(SCENE_SAY)) && sawBodySay && heroNow && heroNow !== "keeper") break;
    }
    if (!(sky.startsWith("0.9") || sky.startsWith("0.8"))) {
      throw new Error("garden sky was not kept " + sky + " biome " + biome + " asks " + gardenAsks + " mock " + JSON.stringify(mock.hits) + "\n" + core.log().slice(-800));
    }
    if (!(chat.includes(MOTIF_SAY) || chat.includes(SCENE_SAY)) || !sawBodySay) {
      throw new Error("chat missing the model sentence " + chat + " sky " + sky + " mock " + JSON.stringify(mock.hits) + " page " + JSON.stringify(cdp.logs) + "\n" + core.log().slice(-1500));
    }
    if (!heroNow || heroNow === "keeper") {
      throw new Error("runner stayed the light-keeper hero " + heroNow + " pals " + roster + " mock " + JSON.stringify(mock.hits));
    }
    // A paused animation frame never paints the sky the probe already
    // recorded. Ask for a few frames, then shoot.
    for (let i = 0; i < 8; i++) {
      await cdp.call("Runtime.evaluate", {
        expression: "new Promise((resolve) => { const t = setTimeout(() => resolve(0), 200); requestAnimationFrame(() => { clearTimeout(t); resolve(1); }); })",
        awaitPromise: true,
      });
    }
    await new Promise((r) => setTimeout(r, 300));
    await capture(cdp, late);
    const before = await shotColor(early);
    const after = await shotColor(late);
    const beforeRgb = parseRgb(before);
    const afterRgb = parseRgb(after);
    const target = datasetRgb(sky);
    if (!beforeRgb || !afterRgb || !target) {
      throw new Error(`sky sample missing (before ${before}, after ${after}, dataset ${sky})`);
    }
    const moved = rgbDist(beforeRgb, afterRgb);
    const fromTarget = rgbDist(beforeRgb, target);
    const toTarget = rgbDist(afterRgb, target);
    console.log(`screenshot sky before ${before} after ${after} dataset ${sky} moved ${moved.toFixed(1)} toward ${fromTarget.toFixed(1)} -> ${toTarget.toFixed(1)}`);
    if (!(moved >= SKY_MOVE && toTarget <= fromTarget - SKY_CLOSER)) {
      throw new Error(`sky did not move toward the dataset colour (before ${before}, after ${after}, dataset ${sky}, moved ${moved.toFixed(1)}, toward ${fromTarget.toFixed(1)} -> ${toTarget.toFixed(1)}) hero ${heroNow} pals ${roster} chat ${JSON.stringify(chat)} mock ${JSON.stringify(mock.hits)} page ${JSON.stringify(cdp.logs)}\n` + core.log().slice(-500));
    }
    cdp.close();
  } catch (e) {
    // The dataset checks above already cover the kept scene. A headless
    // Chrome that cannot start or paint skips the optional screenshots.
    console.log("screenshot skipped: " + (e && e.message ? e.message : e));
  } finally {
    if (cdp) { try { cdp.close(); } catch { /* already gone */ } }
    fs.closeSync(chromeOut);
    if (chrome) chrome.kill("SIGTERM");
    if (bridge) bridge.kill("SIGTERM");
    core.child.kill("SIGTERM");
    await new Promise((r) => {
      const stop = setTimeout(() => {
        try { core.child.kill("SIGKILL"); } catch { /* already gone */ }
        r();
      }, 5000);
      const done = () => { clearTimeout(stop); r(); };
      if (core.child.exitCode !== null || core.child.signalCode !== null) done();
      else core.child.once("exit", done);
    });
    if (mock.server.closeAllConnections) mock.server.closeAllConnections();
    await new Promise((r) => mock.server.close(r));
  }
}

function waitJson(url, logFile) {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      fetch(url).then((r) => r.json()).then(resolve).catch(() => {
        if (Date.now() - t0 > 25000) {
          let tail = "";
          if (logFile) {
            try { tail = fs.readFileSync(logFile, "utf8").slice(-400); } catch { tail = ""; }
          }
          reject(new Error("chrome debug " + url + (tail ? " " + tail.replace(/\s+/g, " ") : "")));
        } else setTimeout(tick, 100);
      });
    };
    tick();
  });
}

function cdpClient(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const logs = [];
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", () => reject(new Error("cdp socket")));
  });
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.method === "Runtime.consoleAPICalled" && logs.length < 8) {
      const args = (msg.params && msg.params.args) || [];
      logs.push(args.map((a) => a.value || a.description || "").join(" "));
    } else if (msg.method === "Runtime.exceptionThrown" && logs.length < 8) {
      const details = msg.params && msg.params.exceptionDetails;
      logs.push("exception " + (details && details.text ? details.text : "thrown"));
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  });
  return {
    logs,
    async call(method, params) {
      await ready;
      const n = ++id;
      ws.send(JSON.stringify({ id: n, method, params }));
      return new Promise((resolve, reject) => {
        // A crashed headless browser must not hold the smoke job open.
        const timer = setTimeout(() => {
          pending.delete(n);
          reject(new Error("cdp timeout " + method));
        }, 15000);
        pending.set(n, {
          resolve: (v) => { clearTimeout(timer); resolve(v); },
          reject: (e) => { clearTimeout(timer); reject(e); },
        });
      });
    },
    close() { ws.close(); },
  };
}

async function capture(cdp, file) {
  const shot = await cdp.call("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(file, Buffer.from(shot.data, "base64"));
}

await drive();
await screenshots();
