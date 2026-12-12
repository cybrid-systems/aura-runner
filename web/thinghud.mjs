// One beat in the corner. Fiber counts, candidate numbers, and seconds
// stay off the page. "在想" stays up through the choice. The road shows
// what arrived. Text only; the core still sends the numbers.

const HOLD_MS = 4200;

export function hudText(msg) {
  switch (msg && msg.phase) {
    case "thinking":
      return { text: "在想", busy: true };
    case "chosen":
      return null;
    case "live":
      return { text: "换上了", busy: false };
    case "kept":
      return { text: "画好了", busy: false };
    case "none":
      return { text: "", hide: true };
    case "rollback":
      return { text: "回来了", busy: false };
    default:
      return null;
  }
}

export function installThingHud(doc = globalThis.document) {
  const el = doc ? doc.getElementById("thing-hud") : null;
  let timer = 0;
  const hook = { phase: "", shown: 0 };
  if (typeof window !== "undefined") window.__lumenThing = hook;
  function show(msg) {
    const row = hudText(msg);
    hook.phase = msg && msg.phase ? msg.phase : "";
    hook.last = msg;
    // null leaves the current line up ("在想" through the choice).
    if (!el || row === null) return;
    if (row.hide || !row.text) {
      if (timer) clearTimeout(timer);
      timer = 0;
      el.hidden = true;
      el.textContent = "";
      el.dataset.busy = "0";
      return;
    }
    hook.shown += 1;
    el.hidden = false;
    el.textContent = row.text;
    el.dataset.busy = row.busy ? "1" : "0";
    if (timer) clearTimeout(timer);
    timer = 0;
    if (!row.busy) {
      timer = setTimeout(() => {
        el.hidden = true;
      }, HOLD_MS);
    }
  }
  return { show };
}
