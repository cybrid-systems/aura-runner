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

## Pickup box

Hurt and pickup are different boxes. Hurt stays the visual box inset by `rule-forgive` (0.12). A coin uses the visual box expanded by `rule-pickup-pad` on every side. A spring stays on the hurt box. Overlap is strict, so a face that only touches the edge misses. `0.10` is a starting value. It has not been playtested.

`tests/phys_test.aura` stands the runner at x = 1 and calls `collide` with no step. The rules omit the pad, so the stored default has to be 0.10. The printed lines were `pad-rule 1`, `slide-top 340.0`, `slide-hurt 220.0`, `slide-gate 1`, `pad-hit coin`, `pad-miss ok`, `pad-up coin`, `pad-above ok`, `hurt-in bump`, `hurt-out ok`, `spring-in spring`, `spring-out ok`. The collected coin overlaps the pad by 1 mm. The missed coin starts 0.01 m outside it. The same lines are what `node scripts/check-sim.mjs` checks.

Slide hurt top is 0.340 m above the feet. The prompt's lowest gate bottom is 0.58 m, so that top clears it by 0.240 m and forgive stayed 0.12. The slide hurt height is 0.220 m. The phrase parser still accepts a gate bottom of 0.3 m. That range is older than this box and was left as it is.

## Jump buffer and coyote

`rule-jump-buffer-s` and `rule-slide-buffer-s` start at 0.14 s. `rule-coyote-s` stays 0.12 s. The snapshot accepts coyote and both buffers from 0.10 s through 0.20 s. 0.09, 0.21, and 0 are refused. A snap that omits a buffer key keeps 0.14 s. That band is a derived children's window. It has not been playtested.

The tick carries one `held` field, shared with a later variable jump that this change does not implement. `held` is true while the jump key is down. A tap is still an edge. Holding the key on the ground does not hop every frame. The step after a landing jumps when `held` is still true. A release does not. Keyboard clears it on keyup. A touch holds from the jump commit until the finger lifts. A swipe that becomes a slide or a lane change does not leave the jump key down.

`tests/phys_test.aura` is a fixed pose. It is not a recorded replay. `N` is `round(seconds · 60)`. The printed lines were `buf-n 8`, `buf-hit 1`, `buf-late 1`, `slide-hit 1`, `slide-late 1`, `coy-n 7`, `coy-delay 6`, `coy-ok 1`, `hold-land 6`, `hold-jump 7`, `hold-next 1`, `hold-rel 1`, `hold-chain 1`, `hold-stand 1`. A press 8 frames before the landing step jumps. The 9th frame does not. The slide buffer uses that same 8-frame window. The first step that already starts over the gap is frame 0 of the coyote count. A press on frame 6 of that count still jumps. Frame 7 does not. `round(0.12 · 60)` is 7, so the measured delay is one frame inside that count. The held key lands on frame 6 and jumps on frame 7. Releasing before that frame does not jump. Eight held steps on the ground do not hop. A second hop comes only after another landing.

`node scripts/check-sim.mjs` matches those lines. The open-ground lines above them are unchanged. No browser recording of this window has been made.

## Death to restart

`?stats` prints `restart→playable`. The clock starts at `event.timeStamp` of the restart (R, Space, Enter, or the play-again button). The local reset runs in that same animation frame and does not wait for the core's reply. `paint` is the next animation frame, which is the first frame that can take input after that picture. The total is that shown bound.

`node scripts/check-latency.mjs` builds the same 60 Hz schedule as the keyboard jump. On that schedule the restart software segment (event to the local reset) had p95 15.556 ms, and the shown bound (event to the next frame) had p95 32.222 ms. Both are under 0.5 s. The script does not launch a browser. These are not glass-to-photon numbers.

Space and Enter are ignored for 400 ms after the over screen appears. The jump key is swallowed for that same window, so those presses are not jumps of the next run. The play-again button says "Not yet" and stays clickable. R and either restart button are immediate. 400 ms is the value chosen inside 0.3–0.5 s. It has not been playtested. The script's ten Spaces inside the window leave the over screen up, and the first Space after it restarts once.

When a stored best is ahead, the card says how far short the run was, in points, meters, or level. Meters are the best distance saved at the end of an earlier run. A record from before this change has no distance until a run ends. A run with no stored best leaves the line hidden.

"From this level" is a setting, stored as `lumen-restart-here`. It is off unless that value is `1`. Off, a restart is still level 1, score 0, the cue "From the start", and the message has no resume row. On, a death past level 1 starts that level over at score 0, on a new road, and the core receives a resume row. Level 1 with the switch on matches the default. This has not been playtested. The default was left on level 1.

## Cues

The pickup pitch has one counter, on the cue. The core does not keep a second one. The first pickup of a chain is the base pitch. Each later pickup inside 0.7 s climbs one semitone, `2^(n/12)`, and n stops at 12. The 13th pickup is still 12 semitones. A gap of 0.7 s returns to the base. 0.7 s is the middle of 0.6–0.8 s. It has not been playtested.

Jump, land, pickup, and hit start at `AudioContext.currentTime`. They are not moved onto a beat. `node scripts/check-cue.mjs` measured that schedule offset at 0.000 ms. The block on that line is 10 ms. `?stats` prints `sfx` p50/p95 of the same offset, and the block.

A combo chord or a level stinger waits for the next eighth only when that eighth is within 45 ms. Otherwise it starts immediately. 45 ms is the value chosen inside 40–50 ms. It has not been playtested. The script rendered the scheduled sine and read the first sample whose absolute value passed 0.05. The snapped onset was 0.021 ms from the beat. The immediate onset was 0.021 ms from its start. This Node has no `OfflineAudioContext`, so that buffer is the measurement. The script uses `OfflineAudioContext` when the runtime has one.

Action cues duck the music to 0.85. That used to be 0.72. 0.85 has not been playtested. The soft voice still ducks to 0.84.

The hear control cycles all, music only, and mute. It is stored as `lumen-hear` and defaults to all. Mute sets both buses to 0. Music only sets the cue bus to 0 and leaves the music bus up. No speaker was measured.

The context is constructed with `latencyHint: "interactive"`. `?stats` still prints `audio out` from `outputLatency`.

## Feel table

One table lives in `web/feel.sexpr.mjs`. Aura reads that same template string. `?tune` shows the panel. Without that query the panel stays hidden. A kept number is what the next physics step reads. Out of range answers 超出范围 and leaves the previous numbers. An unfair open-ground walk, and a genome that defines `step`, roll back to the previous table. The Aura path records the keep with `evo:trial` on target `feel-table`. That handler writes the live cells. It does not call `publish-named!`. A motion change that leaves the shipped numbers pins pace, so a later pace step does not publish over a POST.

The open-ground check is 140 steps. The golden stays 70. `node scripts/check-sim.mjs` still prints `sim matches aura golden (69 lines)`.

These windows contain the current default and have not been playtested: takeoff 0.02–0.08 s, grace 0.2–2.5 s, drag 0.2–2 s, drag scale 0.2–1, the hit-box mins and maxes, and the picture-rate mins and maxes. Coyote and both buffers stay inside 0.10–0.20 s. That band was already unplaytested. The 0.7 s pickup pitch and the 45 ms cue snap belong to the cue change, not this table.

The same 400×70 open jump, as one tight loop, measured 19213 ms before this table, 48.0325 ms per 70 steps. After it, the same loop measured 15990 ms, 39.975 ms per 70 steps. That is 16.8% under the earlier batch, not a slowdown. A second pass put a 1 ms clock around each of the 400 runs: median 40 ms, mean 40.505 ms, min 39, max 45. No browser. The server was not booted, so this times `step`, not a socket tick and not a POST.

Jump height and apex time are views. Stored gravity stays 32 and stored jump stays 11.2. Editing a view proposes a new jump or a new gravity through the same door. If the requested height or time is the default view, the stored 11.2 or 32 is what gets kept.
