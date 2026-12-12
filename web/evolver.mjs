// The ?evolver switch is introduced off. Only the exact string "1"
// turns it on; a missing, empty, "0", or malformed value stays off.
// ?daily=1 still turns the observer on but seals the neutral bucket.
export function evolverFlag(params) {
  if (!params || typeof params.get !== "function") return 0;
  return params.get("evolver") === "1" ? 1 : 0;
}

export function dailyFlag(params) {
  if (!params || typeof params.get !== "function") return 0;
  return params.get("daily") === "1" ? 1 : 0;
}
