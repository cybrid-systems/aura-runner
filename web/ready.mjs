// The first run of a page load waits for the child's first move.
//
// Before this, the run started the moment the core answered. The first
// gate sits 10.4 m in (1.3 s at the opening pace), so a child who was
// still looking at the screen lost two hearts in the first six seconds.
// Chrome's offline dino waits for the first jump; touch runners wait for
// the first tap. Here the first jump, slide, lane, tap, or a press of the
// card's button starts the run. That first move only starts the run: it
// does not also jump, so the opening gate is met from a standing start.
//
// A restart, a resume, and a test that draws stills (shot, bench, pose)
// do not wait. `?go=1` turns the wait off.

const SKIP = ["shot", "bench", "pose"];

export function readyNeeded(params) {
  const get = (k) => (params && typeof params.get === "function" ? params.get(k) : null);
  if (get("go") === "1") return false;
  for (const k of SKIP) if (get(k)) return false;
  return true;
}

// inp is one frame of input.consume(). clicked is the card's button.
// Returns whether the run starts on this frame. The caller drops that
// frame's moves when it starts.
export function readyStep(waiting, inp, clicked) {
  if (!waiting) return { waiting: false, start: false };
  const i = inp || {};
  const moved = !!(i.jump || i.slide || (Array.isArray(i.lanes) && i.lanes.length) || clicked);
  return moved ? { waiting: false, start: true } : { waiting: true, start: false };
}

// zh for a Chinese browser or ?lang=zh, en otherwise.
export function pickLang(params, navLang) {
  const q = params && typeof params.get === "function" ? String(params.get("lang") || "").toLowerCase() : "";
  if (q.startsWith("zh")) return "zh";
  if (q.startsWith("en")) return "en";
  return String(navLang || "").toLowerCase().startsWith("zh") ? "zh" : "en";
}

const TEXT = {
  zh: {
    title: "准备好了吗？",
    key: [
      ["↑ 或 W", "跳"],
      ["↓ 或 S", "滑"],
      ["← → 或 A D", "换道"],
      ["按住空格", "说话许愿"],
    ],
    touch: [
      ["点一下", "跳"],
      ["往下滑", "滑"],
      ["左右滑", "换道"],
    ],
    go: "开跑！",
    hintKey: "按 ↑ 也能开跑",
    hintTouch: "点一下屏幕也能开跑",
  },
  en: {
    title: "Ready?",
    key: [
      ["↑ or W", "Jump"],
      ["↓ or S", "Slide"],
      ["← → or A D", "Lane"],
      ["Hold Space", "Make a wish"],
    ],
    touch: [
      ["Tap", "Jump"],
      ["Swipe down", "Slide"],
      ["Swipe sideways", "Lane"],
    ],
    go: "Run!",
    hintKey: "Or press ↑",
    hintTouch: "Or tap the screen",
  },
};

export function readyText(lang, touch) {
  const t = TEXT[lang === "zh" ? "zh" : "en"];
  return {
    title: t.title,
    rows: touch ? t.touch : t.key,
    go: t.go,
    hint: touch ? t.hintTouch : t.hintKey,
  };
}
