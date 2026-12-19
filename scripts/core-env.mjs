// Aura's long-lived project-server face (`aura run`) opts out of Moving
// compaction (Aura #5907): one fiber's rebind can leave the densify window
// red and make every later closure apply or rebind fail-closed. This core
// is launched directly as core/main.aura, so apply the same opt-out unless
// the caller explicitly chose a mode.
if (process.env.AURA_ARENA_MOVING_COMPACT === undefined) {
  process.env.AURA_ARENA_MOVING_COMPACT = "0";
}
