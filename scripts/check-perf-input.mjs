// Unit tests for #191: formatPerf frames/frame compatibility & event-driven gamepad polling.
import { formatPerf, summarize } from "../web/perf.mjs";
import { createInput } from "../web/input.mjs";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// 1. formatPerf handles both snapshot.frames (perfSnapshot) and snapshot.frame (perf-baseline)
{
  const samples = new Float64Array(120).fill(8.333333);
  const summary = summarize(samples, samples.length);

  const textPlural = formatPerf({ spanMs: 1000, frames: summary, states: 18 });
  assert(textPlural.includes("120 fps"), `expected 120 fps for snapshot.frames, got: ${textPlural}`);
  assert(textPlural.includes("frames 120"), `expected frames 120 for snapshot.frames, got: ${textPlural}`);

  const textSingular = formatPerf({ spanMs: 1000, frame: summary, states: 18 });
  assert(textSingular.includes("120 fps"), `expected 120 fps for snapshot.frame, got: ${textSingular}`);
  assert(textSingular.includes("frames 120"), `expected frames 120 for snapshot.frame, got: ${textSingular}`);
}

// 2. createInput skips navigator.getGamepads() when no gamepad is connected,
//    resumes on gamepadconnected, and stops on gamepaddisconnected.
{
  const listeners = new Map();
  const prevWin = globalThis.window;
  const prevNav = globalThis.navigator;
  let getGamepadsCalls = 0;
  let activePads = [];

  globalThis.window = {
    ongamepadconnected: null,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type) {
      for (const fn of (listeners.get(type) || [])) fn({});
    },
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      getGamepads() {
        getGamepadsCalls++;
        return activePads;
      },
    },
  });

  const el = { tabIndex: 0, addEventListener() {}, focus() {} };
  const input = createInput(el);
  // 1 initial detection call
  assert(getGamepadsCalls === 1, `expected 1 initial getGamepads call, got ${getGamepadsCalls}`);

  // 120 frames with no gamepad -> 0 extra calls
  for (let i = 0; i < 120; i++) input.consume();
  assert(getGamepadsCalls === 1, `expected 0 polling calls when disconnected, got ${getGamepadsCalls - 1}`);

  // Connect gamepad
  activePads = [{ buttons: [{ pressed: true }], axes: [0, 0] }];
  globalThis.window.dispatch("gamepadconnected");
  const out = input.consume();
  assert(getGamepadsCalls === 2, `expected polling call after gamepadconnected, got ${getGamepadsCalls}`);
  assert(out.jump === 1, `expected jump=1 from connected gamepad, got ${out.jump}`);

  // Disconnect gamepad
  activePads = [];
  globalThis.window.dispatch("gamepaddisconnected");
  const callsAtDisconnect = getGamepadsCalls;
  for (let i = 0; i < 120; i++) input.consume();
  assert(getGamepadsCalls === callsAtDisconnect, "expected 0 polling calls after gamepaddisconnected");

  // Restore globals
  if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: prevNav });
}

console.log("perf-input ok  formatPerf(frames/frame)=120fps  gamepad-poll-idle=0");
