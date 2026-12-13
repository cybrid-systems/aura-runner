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

## 2026-12-14 run (30 s, arm64 shared host)

```
frame-gate: invalid  frame p95 48.0 p99 84.9 ms, >33 ms 14.8%,
state gap p99 261.2 max 2844.6 ms, load 1.16->7.47
```

The load crossed the 2.0 threshold, so the gate is invalid, not red:
`out/frame-gate.json` keeps the numbers and the machine record. The same
branch earlier measured p95 8.8 ms at load 2.96 (also invalid) and
p95 1.7 ms at load 3.62; those runs show the host is the variable. A
quiet-machine run is required before the thresholds decide a merge.
