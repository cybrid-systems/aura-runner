# Input latency

`?stats` splits a press into three browser segments. The clock starts at `event.timeStamp`, not the animation frame that happens to consume it.

| Segment | From | To |
| --- | --- | --- |
| raf | the event | the frame that reads it |
| sim | that frame | the sim step that takes the edge (a jump counts when vertical speed becomes positive) |
| paint | that step | the next animation frame |

`paint` is an upper bound on the submit, not the photon. A display can add vsync, a compositor, and the panel. Each of the three segments, and the total, shows p50 and p95. The total is red when its p95 is over 100 ms. `audio out` is `AudioContext.outputLatency` after the context exists (`latencyHint: "interactive"`).

The software segment (event to sim) for a keyboard jump is the wait until the consuming frame, when that frame's first physics step takes the jump. `node scripts/check-latency.mjs` builds a 60 Hz schedule, calls `pressJump` and `step` on the JS twin, and records a sample only when vertical speed crosses above zero in that same frame. CI fails when that p95 is over one frame (1000/60 ms). The script does not launch a browser. The frontend CI job has no Chrome, so this number is the twin on that schedule, not a compositor measurement.

## Not measured yet

No high-speed camera pass has been recorded on a 60 Hz laptop or a touch device. Until that exists, the browser numbers are not a glass-to-photon baseline, and they have not been checked against a camera within one display frame.

To record it: film the key or the finger and the screen at 240 fps or faster, twenty jumps per input, and write the p50 and p95 next to the `?stats` totals from the same session.

## Touch

A finger that stays inside 12 px jumps at 32 ms without waiting for release. A short tap still jumps on release. A swipe that crosses 28 px down or 36 px sideways before that window is a slide or a lane change, and it does not also jump.

## Render interpolation

The picture blends the previous physics step toward the current one with `alpha = accumulator / (1/60)`, clamped to `[0, 1]`. Sim, collision, audio, and the pose sent upstream stay on the current step. Only the drawn hero, the camera, and the moving pieces (pickups, flyers, poppers, rivals) use the blend. Vertical speed is the sim value.

At 60 Hz the accumulator is empty after the step, so alpha is 0 and the picture is the previous step's exact sample. `node scripts/check-interp.mjs` measured that lag at 0.1333 m on an 8 m/s stretch, which is 16.67 ms, one step. The same-frame sim position is one step ahead. Frame-to-frame travel still matches the old loop within 1e-6 m. That one step is the whole interpolation budget. It is not an extra fraction on top of it.

On the same script, the coefficient of variation of frame-to-frame displacement at 75, 90, 120, 144, and 165 Hz was 1.04e-14 at its widest. CI fails above 0.05. A 0.25 s frame does not rewind the shown position, and the shown value stays inside the previous and current samples.

A restart, a level change, a gap rescue, a hit, a takeoff, and a landing copy the current pose over the previous one, so that frame is not a smear. The script checks the snap on the present object, and it checks that `web/main.mjs` calls it. It does not open a browser. `__lumenPump` only pumps the socket. A headless recording would read `window.__lumenShown` after `window.__lumenFrames`. No browser recording and no device recording of this lag has been made.

## Hit stop

A bump freezes the browser's prediction for four physics steps, 66.7 ms. A second bump in that window does not add time. Input pressed during the freeze is queued with a timestamp and replayed on the catch-up steps. The socket tick still goes out, so the Aura core keeps stepping. Music is not paused.

`node scripts/check-juice.mjs` runs a client twin and a server twin into the same hurdle. During the freeze the client's position does not change. On the frame the freeze ends, both x and y match the server twin that kept stepping. The printed error was 0.00e+0 m. A jump pressed halfway through the freeze is still taken on the catch-up, and the horizontal error stays within 0.05 m. The script does not open a browser and does not call `__lumenPump`. The pose is published on `window.__lumenFreeze`. No live socket was measured.

A jump still leaves the ground on the same physics step as before. The takeoff puff and the one-frame squash are drawn on that step. They do not insert a windup.

Squash follows vertical speed, and the width is the inverse square root so the volume stays put. The twin's spring landing is 13.40 m/s, and that is the reference. A flat jump lands at 11.20 m/s. The scale stays inside ±15%. At the top of a jump it is within 0.02 of 1. Low tier and reduced motion keep a colour flash and the pickup mark, and they do not shake or punch the field of view. A colour flash fires at most three times in any one second. The 15% cap has not been playtested. The optional 0.03 s pause on a gem or a star stays off.
