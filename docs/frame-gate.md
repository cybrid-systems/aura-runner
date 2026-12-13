# Frame-time gate (M4a)

`scripts/check-frame-gate.mjs` runs the reproducible profile
(`scripts/perf-baseline.mjs`), then decides:

- **invalid** when start or end load1 is above `--max-load` (default 2):
  the numbers are printed but do not fail the job.
- **pass/fail** on a quiet machine:
  frame work p95 <= 18 ms, p99 <= 25 ms, > 33 ms <= 1%;
  state gap p99 <= 75 ms and max <= 150 ms.
  The 120 Hz p95 <= 10 ms target is printed as a reference only, because
  headless Chrome reports per-frame work, not a display interval.

Every report carries the CPU model, cores, load1 start/end, Aura pin
from `baseline/aura-baseline.json`, and the git commit. The nightly job
`perf-gate` runs it as a report (`continue-on-error: true`), uploads
`out/frame-gate.json`, and leaves the decision to move it into the PR
gate until the numbers are stable.

## 2026-12-14 runs (arm64 shared host)

90 s, start load 1.51:

```
frame-gate: invalid  frame p95 1.4 p99 3.1 ms, >33 ms 0.0%,
state gap p99 72.7 max 79.1 ms, load 1.51->11.72
```

Every threshold check was **true** (p95 1.4 <= 18, p99 3.1 <= 25,
>33 ms 0%, gap p99 72.7 <= 75, gap max 79.1 <= 150, and even the 120 Hz
reference p95 1.4 <= 10), but the end load spiked to 11.72, so the gate
correctly reports **invalid** rather than pass. `out/frame-gate.json`
keeps the numbers and the machine record.

An earlier 30 s run was invalid at p95 48.0 ms (load 1.16->7.47); another
p95 8.8 ms (load 2.96->7.51) and 1.7 ms (load 3.62->6.81). The host is
the variable. A run with both start and end load under 2.0 is still
required before the thresholds decide a merge.
