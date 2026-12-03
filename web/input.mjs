// Tap / swipe up / W: jump. Space is push-to-talk. Swipe down / Down: slide.
// Swipe sideways / arrows: change lane. Gamepad uses the same edges.
//
// A still finger jumps without waiting for touchend. A finger that is
// already moving waits, so a swipe can win the touch before a jump fires.
//
// `held` is the jump key still down. A tap stays an edge. Keyboard
// clears on keyup. A touch holds from the jump commit until the finger
// lifts. A swipe that becomes a slide or a lane change does not leave
// the jump key down.

export const GESTURE = {
  slidePx: 28,
  lanePx: 36,
  tapPx: 24,
  tapMs: 320,
  stillPx: 12,
  commitMs: 32,
};

export function gestureStart(x, y, t, stamp) {
  return {
    x0: x,
    y0: y,
    x,
    y,
    t0: t,
    stamp: Number.isFinite(stamp) ? stamp : t,
    done: false,
    jump: 0,
    slide: 0,
    lane: 0,
  };
}

// up ends the touch. cancel drops it without a tap.
export function gestureSample(g, x, y, t, up, cancel) {
  if (!g || g.done) return g;
  const dx = x - g.x0;
  const dy = y - g.y0;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const dt = t - g.t0;
  const next = {
    x0: g.x0,
    y0: g.y0,
    x,
    y,
    t0: g.t0,
    stamp: g.stamp,
    done: false,
    jump: 0,
    slide: 0,
    lane: 0,
  };
  if (cancel) {
    next.done = true;
    return next;
  }
  if (ady > GESTURE.slidePx && ady > adx) {
    next.slide = 1;
    next.done = true;
    return next;
  }
  if (adx > GESTURE.lanePx && adx > ady) {
    next.lane = dx > 0 ? 1 : -1;
    next.done = true;
    return next;
  }
  const dist = Math.hypot(dx, dy);
  const tap = dist < GESTURE.tapPx && dt < GESTURE.tapMs;
  const still = dist < GESTURE.stillPx;
  if (tap && (up || (still && dt >= GESTURE.commitMs))) {
    next.jump = 1;
    next.done = true;
    return next;
  }
  if (up) next.done = true;
  return next;
}

// One source of the jump-key level. A release clears it. A slide or a
// lane sample clears it. A jump sample that is still down holds it.
// Anything else keeps the previous level. 1 is down, 0 is up.
export function holdJump(held, sample, released) {
  if (released) return 0;
  if (sample && (sample.slide || sample.lane)) return 0;
  if (sample && sample.jump) return 1;
  return held ? 1 : 0;
}

export function createInput(el) {
  const edges = { jump: 0, slide: 0, lane: 0, jumpAt: 0, slideAt: 0, laneAt: 0, restartAt: 0 };
  let touchId = null;
  let gesture = null;
  let keyJump = 0;
  let touchJump = 0;
  let padJump = 0;
  const padPrev = [false, false, false, false, false];

  function stampOf(stamp) {
    return Number.isFinite(stamp) ? stamp : performance.now();
  }
  function jump(stamp) {
    edges.jump = 1;
    if (!edges.jumpAt) edges.jumpAt = stampOf(stamp);
  }
  function slide(stamp) {
    edges.slide = 1;
    if (!edges.slideAt) edges.slideAt = stampOf(stamp);
  }
  function lane(dir, stamp) {
    edges.lane = dir;
    if (!edges.laneAt) edges.laneAt = stampOf(stamp);
  }
  function applyGesture(step, released) {
    if (!step) return;
    if (step.jump) jump(step.stamp);
    if (step.slide) slide(step.stamp);
    if (step.lane) lane(step.lane, step.stamp);
    if (step.jump || step.slide || step.lane || released) {
      touchJump = holdJump(touchJump, step, !!released);
    }
  }

  function onKey(e) {
    if (e.repeat) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    const code = e.code || "";
    if (code === "ArrowUp" || code === "KeyW") {
      jump(e.timeStamp);
      keyJump = holdJump(keyJump, { jump: 1, slide: 0, lane: 0 }, false);
      e.preventDefault();
    }
    else if (code === "ArrowDown" || code === "KeyS") { slide(e.timeStamp); e.preventDefault(); }
    else if (code === "ArrowLeft" || code === "KeyA") { lane(-1, e.timeStamp); e.preventDefault(); }
    else if (code === "ArrowRight" || code === "KeyD") { lane(1, e.timeStamp); e.preventDefault(); }
    else if (code === "KeyR") {
      edges.restart = 1;
      if (!edges.restartAt) edges.restartAt = stampOf(e.timeStamp);
    }
  }

  function onKeyUp(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const code = e.code || "";
    if (code === "ArrowUp" || code === "KeyW") {
      keyJump = holdJump(keyJump, { jump: 0, slide: 0, lane: 0 }, true);
      e.preventDefault();
    }
  }

  window.addEventListener("keydown", onKey, { passive: false });
  window.addEventListener("keyup", onKeyUp, { passive: false });
  el.tabIndex = 0;
  el.addEventListener("pointerdown", () => el.focus());
  queueMicrotask(() => el.focus());

  function touchOf(e) {
    return [...e.changedTouches].find((c) => c.identifier === touchId);
  }

  el.addEventListener("touchstart", (e) => {
    const t = e.changedTouches[0];
    touchId = t.identifier;
    gesture = gestureStart(t.clientX, t.clientY, e.timeStamp, e.timeStamp);
  }, { passive: true });

  el.addEventListener("touchmove", (e) => {
    const t = touchOf(e);
    if (!t || !gesture) return;
    gesture = gestureSample(gesture, t.clientX, t.clientY, e.timeStamp, false, false);
    applyGesture(gesture, false);
    if (gesture.done) gesture = null;
  }, { passive: true });

  function endTouch(e, cancel) {
    const t = touchOf(e);
    if (!t || !gesture) {
      touchId = null;
      touchJump = holdJump(touchJump, { jump: 0, slide: 0, lane: 0 }, true);
      return;
    }
    gesture = gestureSample(gesture, t.clientX, t.clientY, e.timeStamp, true, cancel);
    applyGesture(gesture, true);
    gesture = null;
    touchId = null;
  }

  el.addEventListener("touchend", (e) => endTouch(e, false), { passive: true });
  el.addEventListener("touchcancel", (e) => endTouch(e, true), { passive: true });

  function pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = pads && pads[0];
    if (!p) return;
    const buttons = [
      p.buttons[0] && p.buttons[0].pressed,
      p.buttons[1] && p.buttons[1].pressed,
      p.buttons[12] && p.buttons[12].pressed,
      p.buttons[13] && p.buttons[13].pressed,
      p.buttons[14] && p.buttons[14].pressed,
      p.buttons[15] && p.buttons[15].pressed,
    ];
    const jumpDown = !!buttons[0];
    padJump = holdJump(padJump, { jump: jumpDown ? 1 : 0, slide: 0, lane: 0 }, !jumpDown);
    if (jumpDown && !padPrev[0]) jump();
    if ((buttons[1] || buttons[3]) && !(padPrev[1] || padPrev[3])) slide();
    if (buttons[4] && !padPrev[4]) lane(-1);
    if (buttons[5] && !padPrev[5]) lane(1);
    const ax = p.axes[0] || 0;
    if (ax < -0.6 && !(padPrev[6])) { lane(-1); padPrev[6] = true; }
    else if (ax > 0.6 && !padPrev[7]) { lane(1); padPrev[7] = true; }
    else if (Math.abs(ax) < 0.3) { padPrev[6] = false; padPrev[7] = false; }
    padPrev[0] = buttons[0];
    padPrev[1] = buttons[1];
    padPrev[3] = buttons[3];
    padPrev[4] = buttons[4];
    padPrev[5] = buttons[5];
  }

  function consume() {
    pollPad();
    if (gesture && !gesture.done) {
      const now = performance.now();
      gesture = gestureSample(gesture, gesture.x, gesture.y, now, false, false);
      applyGesture(gesture, false);
      if (gesture.done) gesture = null;
    }
    const out = {
      jump: edges.jump,
      slide: edges.slide,
      lane: edges.lane,
      held: (keyJump || touchJump || padJump) ? 1 : 0,
      restart: edges.restart || 0,
      jumpAt: edges.jumpAt || 0,
      slideAt: edges.slideAt || 0,
      laneAt: edges.laneAt || 0,
      restartAt: edges.restartAt || 0,
    };
    edges.jump = 0;
    edges.slide = 0;
    edges.lane = 0;
    edges.restart = 0;
    edges.jumpAt = 0;
    edges.slideAt = 0;
    edges.laneAt = 0;
    edges.restartAt = 0;
    return out;
  }

  // A restart drops the mash that killed the run. A key that is still
  // physically down does not become a jump of the next run.
  function quiet() {
    edges.jump = 0;
    edges.slide = 0;
    edges.lane = 0;
    edges.restart = 0;
    edges.jumpAt = 0;
    edges.slideAt = 0;
    edges.laneAt = 0;
    edges.restartAt = 0;
    keyJump = 0;
    touchJump = 0;
    gesture = null;
    touchId = null;
    padJump = 0;
  }

  return { consume, jump, slide, lane, quiet };
}
