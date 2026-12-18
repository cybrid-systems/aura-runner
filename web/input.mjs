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

// Kid cuts from #83. The cited papers do not give these pixel values.
// They have not been playtested. The default above stays the live path.
export const KID_GESTURE = {
  slidePx: 28,
  lanePx: 28,
  tapPx: 32,
};

// Reference panel for the CSS-pixel thresholds. The diagonal is a chosen
// size for the millimetre conversion, not a measured phone.
export const REF_DEVICE = { physW: 1170, physH: 2532, dpr: 3, diagMm: 160 };

export function cssPxPerMm(device) {
  const dpr = device.dpr > 0 ? device.dpr : 1;
  const cssW = device.physW / dpr;
  const cssH = device.physH / dpr;
  return Math.hypot(cssW, cssH) / device.diagMm;
}

// Same physical millimetres, same gesture. Scale is 1 on the reference
// panel, so the default numbers stay 28 / 36 / 24 CSS pixels.
export function gestureLimits(device, profile) {
  const dev = device || REF_DEVICE;
  const scale = cssPxPerMm(dev) / cssPxPerMm(REF_DEVICE);
  const kid = profile === "kid";
  return {
    slidePx: GESTURE.slidePx * scale,
    lanePx: (kid ? KID_GESTURE.lanePx : GESTURE.lanePx) * scale,
    tapPx: (kid ? KID_GESTURE.tapPx : GESTURE.tapPx) * scale,
    tapMs: GESTURE.tapMs,
    stillPx: GESTURE.stillPx * scale,
    commitMs: GESTURE.commitMs,
  };
}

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
export function gestureSample(g, x, y, t, up, cancel, limits) {
  if (!g || g.done) return g;
  const lim = limits || GESTURE;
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
  if (ady > lim.slidePx && ady > adx) {
    next.slide = 1;
    next.done = true;
    return next;
  }
  if (adx > lim.lanePx && adx > ady) {
    next.lane = dx > 0 ? 1 : -1;
    next.done = true;
    return next;
  }
  const dist = Math.hypot(dx, dy);
  const tap = dist < lim.tapPx && dt < lim.tapMs;
  const still = dist < lim.stillPx;
  if (tap && (up || (still && dt >= lim.commitMs))) {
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

// One Gamepad poll. `prev` remembers which controls were already down
// so a held button does not repeat. Lanes are a list: two edges in one
// poll stay in order.
export function samplePad(prev, pad) {
  const was = prev || { a: false, b: false, down: false, left: false, right: false, stickL: false, stickR: false };
  const buttons = pad && pad.buttons ? pad.buttons : [];
  const down = (i) => !!(buttons[i] && buttons[i].pressed);
  const a = down(0);
  const b = down(1);
  const dDown = down(13);
  const dLeft = down(14);
  const dRight = down(15);
  const ax = pad && pad.axes && pad.axes.length ? Number(pad.axes[0]) || 0 : 0;
  const lanes = [];
  if (dLeft && !was.left) lanes.push(-1);
  if (dRight && !was.right) lanes.push(1);
  let stickL = was.stickL;
  let stickR = was.stickR;
  if (ax < -0.6 && !stickL) {
    lanes.push(-1);
    stickL = true;
  } else if (ax > 0.6 && !stickR) {
    lanes.push(1);
    stickR = true;
  } else if (Math.abs(ax) < 0.3) {
    stickL = false;
    stickR = false;
  }
  return {
    jump: a && !was.a ? 1 : 0,
    slide: (b || dDown) && !(was.b || was.down) ? 1 : 0,
    lanes,
    held: a ? 1 : 0,
    prev: { a, b, down: dDown, left: dLeft, right: dRight, stickL, stickR },
  };
}

export function createInput(el, opts) {
  const profile = opts && opts.profile === "kid" ? "kid" : "";
  const device = opts && opts.device;
  const limits = profile || device ? gestureLimits(device || REF_DEVICE, profile) : null;
  const edges = { jump: 0, slide: 0, lanes: [], jumpAt: 0, slideAt: 0, restartAt: 0 };
  let touchId = null;
  let gesture = null;
  let keyJump = 0;
  let touchJump = 0;
  let padJump = 0;
  let padPrev = null;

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
    edges.lanes.push({ dir: dir < 0 ? -1 : 1, at: stampOf(stamp) });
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
    gesture = gestureSample(gesture, t.clientX, t.clientY, e.timeStamp, false, false, limits);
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
    gesture = gestureSample(gesture, t.clientX, t.clientY, e.timeStamp, true, cancel, limits);
    applyGesture(gesture, true);
    gesture = null;
    touchId = null;
  }

  el.addEventListener("touchend", (e) => endTouch(e, false), { passive: true });
  el.addEventListener("touchcancel", (e) => endTouch(e, true), { passive: true });

  function firstPad(pads) {
    if (!pads) return null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i]) return pads[i];
    }
    return null;
  }

  const hasPadEvents = typeof window !== "undefined" && "ongamepadconnected" in window;
  let padConnected = !hasPadEvents || !!(
    typeof navigator !== "undefined" &&
    navigator.getGamepads &&
    firstPad(navigator.getGamepads())
  );

  if (hasPadEvents && window.addEventListener) {
    window.addEventListener("gamepadconnected", () => {
      padConnected = true;
    });
    window.addEventListener("gamepaddisconnected", () => {
      const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : null;
      padConnected = !!firstPad(pads);
      if (!padConnected) {
        padPrev = null;
        padJump = 0;
      }
    });
  }

  function pollPad() {
    if (hasPadEvents && !padConnected) return;
    const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : null;
    const p = firstPad(pads);
    if (!p) {
      if (hasPadEvents) padConnected = false;
      padPrev = null;
      padJump = 0;
      return;
    }
    const read = samplePad(padPrev, p);
    padPrev = read.prev;
    const now = performance.now();
    if (read.jump) jump(now);
    if (read.slide) slide(now);
    for (let i = 0; i < read.lanes.length; i++) lane(read.lanes[i], now);
    padJump = read.held ? 1 : 0;
  }

  function consume() {
    pollPad();
    if (gesture && !gesture.done) {
      const now = performance.now();
      gesture = gestureSample(gesture, gesture.x, gesture.y, now, false, false, limits);
      applyGesture(gesture, false);
      if (gesture.done) gesture = null;
    }
    const lanes = edges.lanes.slice();
    const out = {
      jump: edges.jump,
      slide: edges.slide,
      lane: lanes.length ? lanes[lanes.length - 1].dir : 0,
      lanes,
      held: (keyJump || touchJump || padJump) ? 1 : 0,
      restart: edges.restart || 0,
      jumpAt: edges.jumpAt || 0,
      slideAt: edges.slideAt || 0,
      laneAt: lanes.length ? lanes[0].at : 0,
      restartAt: edges.restartAt || 0,
    };
    edges.jump = 0;
    edges.slide = 0;
    edges.lanes = [];
    edges.restart = 0;
    edges.jumpAt = 0;
    edges.slideAt = 0;
    edges.restartAt = 0;
    return out;
  }

  // A restart drops the mash that killed the run. A key that is still
  // physically down does not become a jump of the next run.
  function quiet() {
    edges.jump = 0;
    edges.slide = 0;
    edges.lanes = [];
    edges.restart = 0;
    edges.jumpAt = 0;
    edges.slideAt = 0;
    edges.restartAt = 0;
    keyJump = 0;
    touchJump = 0;
    gesture = null;
    touchId = null;
    padJump = 0;
  }

  return { consume, jump, slide, lane, quiet };
}
