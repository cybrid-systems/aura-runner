// One feel table. lib/feel.aura reads this same file.
// Defaults are the numbers the golden trace already uses.
// Buffers stay inside the 0.10–0.20 world snapshot. That band, the
// takeoff window, the hit penalty, the boxes, and the picture rates
// have not been playtested. source tuned means there is no earlier
// contract row. source cards and source world are the #49 bounds
// already enforced on a snapshot (gravity 18–40, jump 9–16, and the
// world-snap windows).

export const FEEL_TEXT = `(feel
(takeoff design 0.05 0.02 0.08 s tuned)
(coyote design 0.12 0.1 0.2 s world)
(forgive design 0.12 0 0.5 m world)
(jump-buffer design 0.14 0.1 0.2 s world)
(slide-buffer design 0.14 0.1 0.2 s world)
(pickup-pad design 0.1 0 0.5 m world)
(grace design 1.5 0.2 2.5 s tuned)
(drag design 1.15 0.2 2 s tuned)
(drag-scale design 0.45 0.2 1 ul tuned)
(ph design 1.05 0.6 1.6 m tuned)
(pw design 0.56 0.3 0.9 m tuned)
(sh design 0.46 0.2 0.8 m tuned)
(g derived 32 18 40 mps2 cards)
(jump derived 11.2 9 16 mps cards)
(slide derived 0.48 0.2 1 s world)
(speed derived 8 6 16 mps world)
(lean-k present 13.4 4 24 per-s tuned)
(land-per-s present 4.8 0.5 12 per-s tuned)
(pulse-per-s present 0.9 0.1 4 per-s tuned)
(reject-per-s present 0.6 0.1 4 per-s tuned)
(follow-l-k present 7.7 1 24 per-s tuned)
(follow-s-k present 11.9 1 24 per-s tuned)
(follow-h-k present 10.5 1 24 per-s tuned)
(cam-y-k present 5 1 20 per-s tuned)
(cam-fov-k present 5 1 20 per-s tuned)
(shake-decay present 1 0.2 4 per-s tuned)
(shake-max-deg present 2 0 6 deg tuned)
(shake-near present 0.2 0 1 ul tuned)
(shake-hit present 0.5 0 1 ul tuned)
(shake-loud present 0.05 0.01 0.2 ul tuned)
(hit-stop-steps present 4 0 8 step tuned)
(squash present 0.15 0 0.3 ul tuned)
(anticipate present 0.4 0 1 ul tuned)
(vy-ref present 13.4 8 20 mps tuned)
(pickup-stop present 0.03 0 0.08 s tuned)
(flash-window present 1 0.2 2 s tuned)
(flash-max present 3 1 6 ul tuned)
(cam-eye-y present 2.05 1 4 m tuned)
(cam-back present 4.5 2 8 m tuned)
(cam-look-y present 0.55 0.2 2 m tuned)
(cam-ahead present 6.4 2 12 m tuned)
(cam-fov present 0.7 0.4 1.2 rad tuned)
(lane-omega-high present 10 4 16 per-s tuned)
(lane-omega-low present 8 4 16 per-s tuned)
(lane-zeta present 0.9 0.4 1.4 ul tuned)
)`;
