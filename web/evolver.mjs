// The evolver is on by default. ?evolver=0 (or LUMEN_SKIP_EVOLVER on the
// core) turns it off for a golden run. ?daily=1 keeps it on but seals
// the neutral bucket.
export function evolverFlag(params) {
  if (!params || typeof params.get !== "function") return 1;
  return params.get("evolver") === "0" ? 0 : 1;
}

export function dailyFlag(params) {
  if (!params || typeof params.get !== "function") return 0;
  return params.get("daily") === "1" ? 1 : 0;
}
