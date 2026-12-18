/* Lumen Run deterministic kernel.
 *
 * This file has no gameplay. It reads a compact table produced by Aura
 * and executes generic mechanics: road slabs, lanes, gravity/jump,
 * collision boxes, flyers, poppers, rivals, pickups, trajectories,
 * fields, follow springs and slots. Every theme, name, coin layout and
 * law lives in the Aura S-expr and reaches this file only as numbers.
 *
 * Freestanding: no libc, no allocation on the step path, no clock.
 * That is what lets the same source build as a .so for std/ffi and as
 * a wasm32 module for the browser.
 */
#include "lumen_kernel.h"

#if defined(__wasm__) || defined(LUMEN_FREESTANDING)
#define LM_MALLOC(n) ((void *)0)
#define LM_FREE(p) ((void)0)
static LumenKernel *lm_static_kernel(void);
#else
#include <stdlib.h>
#define LM_MALLOC(n) malloc(n)
#define LM_FREE(p) free(p)
#endif

#define LM_PI 3.14159265358979323846
#define LM_EPS 1e-7
#define LM_INF 1e300

struct LumenKernel {
  uint32_t table_cap;
  double *table[2];
  uint32_t table_words[2];
  uint64_t seq;
  uint32_t front;
  /* Variable-jump latch. One player per instance; batch uses one
   * instance per candidate. Reset by lumen_create and by a new table. */
  double var_t;
  double var_released;
  double var_snapped;
  /* Rows the last step wrote, so a host can read back only those. A
   * row is generic piece storage; the kernel names no gameplay here. */
  uint32_t changed_n;
  uint16_t changed_rows[64];
  int changed;
};

#if defined(__wasm__) || defined(LUMEN_FREESTANDING)
static LumenKernel g_kernel;
static double g_table_a[4096];
static double g_table_b[4096];
static LumenKernel *lm_static_kernel(void) { return &g_kernel; }
#endif
#if defined(__wasm__)
/* One fixed I/O arena for the browser loader. The JS side writes the
 * player, the piece rows, the lengths and the rules here, calls
 * lumen_step, and reads the player and rows back. No allocator. */
static double g_wasm_player[LUMEN_PLAYER_SLOTS];
static double g_wasm_pieces[4096 * LUMEN_PIECE_STRIDE];
static uint32_t g_wasm_lens[4096];
static double g_wasm_rules[LUMEN_R_COUNT];
#define LM_WASM_PTR(p) ((uint32_t)(unsigned long)(p))
uint32_t lumen_wasm_player(void) { return LM_WASM_PTR(g_wasm_player); }
uint32_t lumen_wasm_pieces(void) { return LM_WASM_PTR(g_wasm_pieces); }
uint32_t lumen_wasm_lens(void) { return LM_WASM_PTR(g_wasm_lens); }
uint32_t lumen_wasm_rules(void) { return LM_WASM_PTR(g_wasm_rules); }
uint32_t lumen_wasm_capacity(void) { return 4096; }
#endif

static double lm_min(double a, double b) { return a < b ? a : b; }
static double lm_max(double a, double b) { return a > b ? a : b; }
static double lm_sqrt(double x) { return __builtin_sqrt(x); }
/* Freestanding libm replacements. The range reduction is exact enough
 * for the bounded parameters the table carries; they are part of the
 * kernel ABI, not a host libm, so .so and wasm agree bit for bit. */
static double lm_sin(double x) {
  double x2;
  int neg = 0;
  while (x > LM_PI) x -= 2.0 * LM_PI;
  while (x < -LM_PI) x += 2.0 * LM_PI;
  if (x > LM_PI * 0.5) x = LM_PI - x;
  else if (x < -LM_PI * 0.5) { x = -LM_PI - x; neg = 1; }
  x2 = x * x;
  x = x * (1.0 + x2 * (-1.0 / 6.0 + x2 * (1.0 / 120.0 + x2 * (-1.0 / 5040.0 + x2 * (1.0 / 362880.0)))));
  return neg ? -x : x;
}
static double lm_cos(double x) { return lm_sin(x + LM_PI * 0.5); }
static double lm_exp(double x) {
  double term = 1.0, sum = 1.0;
  int i;
  if (x > 40.0) x = 40.0;
  if (x < -40.0) x = -40.0;
  for (i = 1; i < 20; i++) {
    term *= x / (double)i;
    sum += term;
  }
  return sum;
}

static void lm_copy(double *d, const double *s, uint32_t n) {
  uint32_t i;
  for (i = 0; i < n; i++) d[i] = s[i];
}

uint32_t lumen_abi_version(void) { return LUMEN_ABI_VERSION; }

const char *lumen_abi_build(void) {
#if defined(__wasm__)
  return "wasm32";
#elif defined(__aarch64__)
  return "linux-arm64";
#elif defined(__x86_64__)
  return "linux-x86_64";
#else
  return "native";
#endif
}

LumenKernel *lumen_create(uint32_t table_capacity) {
#if defined(__wasm__) || defined(LUMEN_FREESTANDING)
  LumenKernel *k = lm_static_kernel();
  uint32_t cap = table_capacity;
  if (cap < 256) cap = 256;
  if (cap > 4096) cap = 4096;
  k->table_cap = cap;
  k->table[0] = g_table_a;
  k->table[1] = g_table_b;
  k->table_words[0] = 0;
  k->table_words[1] = 0;
  k->seq = 0;
  k->front = 0;
  k->var_t = 0.0;
  k->var_released = 0.0;
  k->var_snapped = 0.0;
  return k;
#else
  LumenKernel *k;
  uint32_t cap = table_capacity;
  if (cap < 256) cap = 256;
  k = (LumenKernel *)LM_MALLOC(sizeof(LumenKernel));
  if (!k) return 0;
  k->table_cap = cap;
  k->table[0] = (double *)LM_MALLOC(sizeof(double) * cap);
  k->table[1] = (double *)LM_MALLOC(sizeof(double) * cap);
  if (!k->table[0] || !k->table[1]) {
    LM_FREE(k->table[0]);
    LM_FREE(k->table[1]);
    LM_FREE(k);
    return 0;
  }
  k->table_words[0] = 0;
  k->table_words[1] = 0;
  k->seq = 0;
  k->front = 0;
  k->var_t = 0.0;
  k->var_released = 0.0;
  k->var_snapped = 0.0;
  return k;
#endif
}

void lumen_destroy(LumenKernel *k) {
#if defined(__wasm__) || defined(LUMEN_FREESTANDING)
  (void)k;
#else
  if (!k) return;
  LM_FREE(k->table[0]);
  LM_FREE(k->table[1]);
  LM_FREE(k);
#endif
}

int lumen_table_check(const double *table, uint32_t words) {
  uint32_t version, len;
  if (!table || words < LUMEN_TABLE_HDR) return -1;
  if (table[0] != (double)LUMEN_TABLE_MAGIC) return -2;
  version = (uint32_t)table[1];
  if (version != LUMEN_TABLE_VERSION) return -3;
  len = (uint32_t)table[2];
  if (len != words || len < LUMEN_TABLE_HDR) return -4;
  /* Reserved header word must stay zero so a future field cannot be
   * mistaken for data by this build. */
  if (table[6] != 0.0) return -5;
  return 0;
}

uint64_t lumen_table_publish(LumenKernel *k, const double *table, uint32_t words,
                             double effective_frame) {
  uint32_t back;
  uint64_t next;
  if (!k || !table || words > k->table_cap) return 0;
  if (lumen_table_check(table, words) != 0) return 0;
  back = k->front ^ 1u;
  lm_copy(k->table[back], table, words);
  /* The effective frame is carried in the published header. Callers
   * that write it themselves keep it; this only records the seq. */
  (void)effective_frame;
  next = k->seq + 2u;
#if defined(__wasm__) || defined(LUMEN_FREESTANDING)
  k->seq = next;
  k->table_words[back] = words;
  k->front = back;
#else
  __atomic_store_n(&k->seq, next - 1u, __ATOMIC_RELEASE);
  k->table_words[back] = words;
  __atomic_store_n(&k->front, back, __ATOMIC_RELEASE);
  __atomic_store_n(&k->seq, next, __ATOMIC_RELEASE);
#endif
  return next;
}

uint32_t lumen_table_read(LumenKernel *k, double *out, uint32_t capacity,
                          uint64_t *seq) {
  uint32_t f, n;
  if (!k) return 0;
#if defined(__wasm__) || defined(LUMEN_FREESTANDING)
  f = k->front;
#else
  f = __atomic_load_n(&k->front, __ATOMIC_ACQUIRE);
#endif
  n = k->table_words[f];
  if (n > capacity) n = capacity;
  if (out && n) lm_copy(out, k->table[f], n);
  if (seq) {
#if defined(__wasm__) || defined(LUMEN_FREESTANDING)
    *seq = k->seq;
#else
    *seq = __atomic_load_n(&k->seq, __ATOMIC_ACQUIRE);
#endif
  }
  return n;
}

uint64_t lumen_table_seq(LumenKernel *k) {
  return k ? k->seq : 0;
}

/* --- piece helpers -------------------------------------------------- */
static double pg(const double *q, uint32_t len, uint32_t i, double fallback) {
  return i < len ? q[i] : fallback;
}

static void pset(double *q, uint32_t *len, uint32_t i, double v) {
  if (i >= LUMEN_PIECE_STRIDE) return;
  q[i] = v;
  if (*len <= i) *len = (uint32_t)(i + 1);
}

static double piece_lane(const double *q, uint32_t len) {
  return len > 5 ? q[5] : -1.0;
}

static double body_lane(const double *p) {
  double lx = p[10];
  if (lx < -0.9) return 0.0;
  if (lx > 0.9) return 2.0;
  return 1.0;
}

static int hits_lane(const double *q, uint32_t len, double lane) {
  double pl = piece_lane(q, len);
  return pl < -0.5 || pl == lane;
}

static double rget(const double *r, uint32_t n, uint32_t i, double fallback) {
  return i < n ? r[i] : fallback;
}

static double rule_g(const double *r, uint32_t n) { return rget(r, n, LUMEN_R_G, 32.0); }
static double rule_jump(const double *r, uint32_t n) { return rget(r, n, LUMEN_R_JUMP, 11.2); }
static double rule_speed(const double *r, uint32_t n) { return rget(r, n, LUMEN_R_SPEED, 5.0); }
static double rule_slide(const double *r, uint32_t n) { return rget(r, n, LUMEN_R_SLIDE, 0.48); }
static double rule_coyote(const double *r, uint32_t n) { return rget(r, n, LUMEN_R_COYOTE, 0.12); }
static double rule_forgive(const double *r, uint32_t n) { return rget(r, n, LUMEN_R_FORGIVE, 0.12); }
static double rule_air(const double *r, uint32_t n) {
  return rget(r, n, LUMEN_R_AIR, 0.0) >= 1.0 ? 1.0 : 0.0;
}
static double rule_magnet(const double *r, uint32_t n) {
  double v = rget(r, n, LUMEN_R_MAGNET, 0.0);
  return v > 0.0 ? v : 0.0;
}
static double rule_pad(const double *r, uint32_t n) { return rget(r, n, LUMEN_R_PAD, 0.10); }
static double rule_worth(const double *r, uint32_t n) {
  double v = rget(r, n, LUMEN_R_WORTH, 25.0);
  return v > 0.0 ? v : 25.0;
}
static double rule_grace(const double *r, uint32_t n) { return rget(r, n, LUMEN_R_GRACE, 1.5); }
static double rule_drag(const double *r, uint32_t n) { return rget(r, n, LUMEN_R_DRAG, 1.15); }
static double rule_drag_scale(const double *r, uint32_t n) { return rget(r, n, LUMEN_R_DRAG_SCALE, 0.45); }
static double rule_takeoff(const double *r, uint32_t n) {
  double v = rget(r, n, LUMEN_R_TAKEOFF, 0.05);
  return v > 0.0 ? v : 0.05;
}
static double rule_lane_w(const double *r, uint32_t n) { return rget(r, n, LUMEN_R_LANE_W, 1.8); }
static double rule_lane_a(const double *r, uint32_t n) { return rget(r, n, LUMEN_R_LANE_A, 160.0); }
static double rule_lane_v(const double *r, uint32_t n) { return rget(r, n, LUMEN_R_LANE_V, 16.0); }
static double rule_bump_cost(const double *r, uint32_t n) { return rget(r, n, LUMEN_R_BUMP_COST, 15.0); }
static int rule_strict(const double *r, uint32_t n) {
  return rget(r, n, LUMEN_R_STRICT, 0.0) != 0.0;
}
static int var_on(const double *r, uint32_t n) {
  double v = rget(r, n, LUMEN_R_VAR_JUMP, 0.0);
  return v == 1.0;
}

/* --- road ----------------------------------------------------------- */
static void read_road(double x, const double *pieces, uint32_t n,
                      const uint32_t *lens, double *height, double *grade) {
  double lip = 0.0, best = -1.0, h = 0.0, g = 0.0;
  int hit = 0;
  uint32_t i;
  for (i = 0; i < n; i++) {
    const double *q = pieces + (size_t)i * LUMEN_PIECE_STRIDE;
    uint32_t len = lens ? lens[i] : LUMEN_PIECE_STRIDE;
    double x0, w, x1, y0, rise;
    if (q[0] != 1.0) continue;
    x0 = q[1];
    w = q[2];
    x1 = x0 + w;
    y0 = q[4];
    rise = pg(q, len, 6, 0.0);
    if (x >= x0 && x < x1) {
      double t = w > 0.0001 ? (x - x0) / w : 0.0;
      h = y0 + rise * t;
      g = w > 0.0001 ? rise / w : 0.0;
      hit = 1;
    } else if (x1 <= x && x1 > best) {
      lip = y0 + rise;
      best = x1;
    }
  }
  *height = hit ? h : lip;
  *grade = hit ? g : 0.0;
}

static double road_height(double x, const double *pieces, uint32_t n,
                          const uint32_t *lens) {
  double h, g;
  read_road(x, pieces, n, lens, &h, &g);
  return h;
}
static double road_grade(double x, const double *pieces, uint32_t n,
                         const uint32_t *lens) {
  double h, g;
  read_road(x, pieces, n, lens, &h, &g);
  return g;
}

static double grade_for_pace(double x, const double *pieces, uint32_t n,
                             const uint32_t *lens) {
  double g = road_grade(x, pieces, n, lens);
  double a = road_grade(x - 2.0, pieces, n, lens);
  double b = road_grade(x + 2.0, pieces, n, lens);
  if (g == 0.0 && a == 0.0 && b == 0.0) return 0.0;
  return g * 0.5 + a * 0.25 + b * 0.25;
}

static double pace_on_grade(double speed, double grade) {
  double sin_g, b, scale;
  if (grade == 0.0) return speed;
  sin_g = grade / lm_sqrt(1.0 + grade * grade);
  b = 4.2 * sin_g;
  scale = (-b + lm_sqrt(b * b + 4.0)) * 0.5;
  if (scale < 0.55) scale = 0.55;
  else if (scale > 1.65) scale = 1.65;
  return speed * scale;
}

static int over_gap(double x, double lane, const double *pieces, uint32_t n,
                    const uint32_t *lens) {
  uint32_t i;
  for (i = 0; i < n; i++) {
    const double *q = pieces + (size_t)i * LUMEN_PIECE_STRIDE;
    uint32_t len = lens ? lens[i] : LUMEN_PIECE_STRIDE;
    if (q[0] == 2.0 && hits_lane(q, len, lane) && x >= q[1] &&
        x < q[1] + q[2])
      return 1;
  }
  return 0;
}

static int gap_far_edge(double x, double lane, const double *pieces, uint32_t n,
                        const uint32_t *lens, double *edge) {
  int found = 0;
  uint32_t i;
  for (i = 0; i < n; i++) {
    const double *q = pieces + (size_t)i * LUMEN_PIECE_STRIDE;
    uint32_t len = lens ? lens[i] : LUMEN_PIECE_STRIDE;
    if (q[0] != 2.0 || !hits_lane(q, len, lane)) continue;
    {
      double x1 = q[1], x2 = x1 + q[2];
      if (x < x2 + 0.02 && x >= x1 - 0.02) {
        if (!found || x2 > *edge) *edge = x2;
        found = 1;
      }
    }
  }
  return found;
}

static void lift_out(double *p, const double *pieces, uint32_t n,
                     const uint32_t *lens) {
  int k;
  for (k = 0; k < 4; k++) {
    double edge = 0.0;
    if (!gap_far_edge(p[0], body_lane(p), pieces, n, lens, &edge)) return;
    p[0] = edge + 0.08;
    p[1] = road_height(p[0], pieces, n, lens);
    p[2] = 0.0;
    p[14] = 0.0;
  }
}

/* --- lane, timers --------------------------------------------------- */
static void ease_lane(double *p, double dt, const double *r, uint32_t nr) {
  double lane_w = rule_lane_w(r, nr);
  double lane_a = rule_lane_a(r, nr);
  double lane_v = rule_lane_v(r, nr);
  double target = (p[9] - 1.0) * lane_w;
  double lx = p[10], lv = p[13], delta = target - lx;
  double ad = delta < 0.0 ? -delta : delta;
  double want = delta * 9.0, room, dv, nv, nx;
  if (want > lane_v) want = lane_v;
  else if (want < -lane_v) want = -lane_v;
  room = lane_a * dt;
  dv = want - lv;
  if (dv > room) dv = room;
  else if (dv < -room) dv = -room;
  nv = lv + dv;
  nx = lx + nv * dt;
  if (ad < 0.0008 || (delta >= 0.0 && nx >= target) ||
      (delta < 0.0 && nx <= target)) {
    p[10] = target;
    p[13] = 0.0;
  } else {
    p[10] = nx;
    p[13] = nv;
  }
}

static void pay_bump(double *p, const double *r, uint32_t n) {
  p[11] = rule_grace(r, n);
  p[12] = rule_drag(r, n);
  p[6] = lm_max(0.0, p[6] - rule_bump_cost(r, n));
}

static double run_speed(double speed, const double *p, const double *r,
                        uint32_t n) {
  return p[12] > 0.0 ? speed * rule_drag_scale(r, n) : speed;
}

/* --- pickups, movers ------------------------------------------------ */
static void mark_changed(LumenKernel *k, uint32_t i) {
  uint32_t j;
  if (!k) return;
  if (k->changed_n >= 64) {
    k->changed_n = 65; /* overflow: the host falls back to a full read */
    return;
  }
  for (j = 0; j < k->changed_n; j++) {
    if (k->changed_rows[j] == i) return;
  }
  k->changed_rows[k->changed_n++] = (uint16_t)i;
}

static void pull_pickups(LumenKernel *k, double *pieces, uint32_t n,
                         uint32_t *lens, const double *p, double dt,
                         double radius, const double *r, uint32_t nr) {
  double px, bl, r2, cap;
  uint32_t i;
  if (!(radius > 0.0)) return;
  px = p[0];
  bl = body_lane(p);
  r2 = radius * radius;
  cap = 8.0 * dt;
  for (i = 0; i < n; i++) {
    double *q = pieces + (size_t)i * LUMEN_PIECE_STRIDE;
    uint32_t tl = LUMEN_PIECE_STRIDE;
    uint32_t *lp = lens ? &lens[i] : &tl;
    uint32_t len = *lp;
    double w, cx, pl, lat, dx, adx, st, sign;
    if (q[0] != 5.0) continue;
    w = q[2];
    cx = q[1] + w * 0.5;
    pl = piece_lane(q, len);
    lat = pl < -0.5 ? 0.0 : (pl - bl) * rule_lane_w(r, nr);
    dx = px - cx;
    if (dx * dx + lat * lat > r2) continue;
    adx = dx < 0.0 ? -dx : dx;
    st = adx > cap ? cap : adx;
    sign = dx < 0.0 ? -1.0 : 1.0;
    mark_changed(k, i);
    q[1] = q[1] + sign * st;
    if (pl >= 0.0) pset(q, lp, 5, bl);
  }
}

static void step_rivals(LumenKernel *k, double *pieces, uint32_t n,
                        uint32_t *lens, const double *p, double dt) {
  double px = p[0], want = p[9];
  uint32_t i;
  for (i = 0; i < n; i++) {
    double *q = pieces + (size_t)i * LUMEN_PIECE_STRIDE;
    uint32_t tl = LUMEN_PIECE_STRIDE;
    uint32_t *lp = lens ? &lens[i] : &tl;
    uint32_t len = *lp;
    double spd, cool_max, commit, lane, aim, cool, ahead, next, aim1;
    if (q[0] != 10.0) continue;
    mark_changed(k, i);
    spd = pg(q, len, 7, 2.2);
    cool_max = pg(q, len, 10, 0.0) > 0.0 ? q[10] : 0.42;
    commit = pg(q, len, 11, 0.0) > 0.0 ? q[11] : 7.5;
    lane = pg(q, len, 5, 1.0);
    aim = pg(q, len, 8, lane);
    cool = lm_max(0.0, pg(q, len, 9, 0.0) - dt);
    q[1] -= spd * dt;
    ahead = q[1] - px;
    pset(q, lp, 10, cool_max);
    pset(q, lp, 11, commit);
    if (ahead < commit) {
      pset(q, lp, 9, cool);
      continue;
    }
    if (cool > 0.0) {
      pset(q, lp, 9, cool);
      continue;
    }
    aim1 = want;
    next = lane == aim1 ? lane : lane < aim1 ? lane + 1.0 : lane - 1.0;
    pset(q, lp, 5, next);
    pset(q, lp, 8, aim1);
    pset(q, lp, 9, next == lane ? 0.0 : cool_max);
    (void)aim;
  }
}

static void nudge_flyers(LumenKernel *k, double *pieces, uint32_t n,
                         uint32_t *lens, double dt) {
  uint32_t i;
  for (i = 0; i < n; i++) {
    double *q = pieces + (size_t)i * LUMEN_PIECE_STRIDE;
    uint32_t len = lens ? lens[i] : LUMEN_PIECE_STRIDE;
    double spd;
    if (q[0] != 8.0) continue;
    spd = pg(q, len, 7, 0.0);
    if (spd != 0.0) {
      mark_changed(k, i);
      q[1] -= spd * dt;
    }
  }
}

static void step_poppers(LumenKernel *k, double *pieces, uint32_t n,
                         uint32_t *lens, const double *p, double dt) {
  double px = p[0];
  uint32_t i;
  for (i = 0; i < n; i++) {
    double *q = pieces + (size_t)i * LUMEN_PIECE_STRIDE;
    uint32_t *lp = lens ? &lens[i] : 0;
    uint32_t len = lens ? lens[i] : LUMEN_PIECE_STRIDE;
    double phase, fuse, vx, vy0, bounce, x, vy, y, vy1, floor, ahead, fuse1;
    int close;
    if (q[0] != 9.0) continue;
    mark_changed(k, i);
    phase = pg(q, len, 6, 0.0);
    fuse = pg(q, len, 9, 0.0);
    if (phase > 0.5) {
      double left = fuse - dt;
      if (left <= 0.0) q[0] = 0.0;
      else pset(q, lp, 9, left);
      continue;
    }
    vx = pg(q, len, 7, 0.0);
    vy0 = pg(q, len, 8, 0.0);
    bounce = pg(q, len, 11, 0.0) > 0.0 ? q[11] : 0.7;
    x = q[1] - vx * dt;
    vy = vy0 - 16.0 * dt;
    y = q[4] + vy * dt;
    vy1 = vy;
    floor = road_height(x, pieces, n, lens);
    if (y < floor) {
      y = floor;
      vy1 = lm_max(2.4, -vy * bounce);
    }
    ahead = x - px;
    close = ahead <= 14.0 && x + q[2] > px - 1.0;
    fuse1 = close ? fuse - dt : fuse;
    if (fuse1 <= 0.0) {
      double mid = x + q[2] * 0.5;
      q[1] = mid - 1.7 * 0.5;
      q[2] = 1.7;
      q[3] = 1.25;
      q[4] = road_height(x, pieces, n, lens);
      pset(q, lp, 6, 1.0);
      pset(q, lp, 7, 0.0);
      pset(q, lp, 8, 0.0);
      pset(q, lp, 9, 0.45);
    } else {
      q[1] = x;
      q[4] = y;
      pset(q, lp, 6, 0.0);
      pset(q, lp, 7, vx);
      pset(q, lp, 8, vy1);
      pset(q, lp, 9, fuse1);
    }
  }
}

/* --- variable jump -------------------------------------------------- */
static double var_min(const double *r, uint32_t n) {
  double v = rget(r, n, LUMEN_R_VAR_MIN, 0.06);
  return v > 0.0 ? v : 0.06;
}
static double var_fall(const double *r, uint32_t n) {
  double v = rget(r, n, LUMEN_R_VAR_FALL, 1.45);
  return v > 0.0 ? v : 1.45;
}
static double var_cut(const double *r, uint32_t n) {
  double v = rget(r, n, LUMEN_R_VAR_CUT, 3.0);
  return v > 0.0 ? v : 3.0;
}

static void var_tick(LumenKernel *k, const double *r, uint32_t n, double dt,
                     int held) {
  k->var_t += dt;
  if (!held && k->var_t + 1e-12 >= var_min(r, n)) k->var_released = 1.0;
}

static double var_gravity(LumenKernel *k, const double *r, uint32_t n,
                          double g, double dt, int held, double *vy) {
  double fall, cut, thresh;
  int half, snap;
  var_tick(k, r, n, dt, held);
  fall = var_fall(r, n);
  cut = var_cut(r, n);
  half = rget(r, n, LUMEN_R_VAR_HALF, 1.0) != 0.0;
  snap = rget(r, n, LUMEN_R_VAR_SNAP, 0.0) == 1.0;
  thresh = 0.38 * rule_jump(r, n);
  if (snap && k->var_released != 0.0 && k->var_snapped == 0.0 && *vy > 0.0) {
    *vy *= 0.5;
    k->var_snapped = 1.0;
  }
  if (*vy < -0.02) return g * fall;
  if (half && held && *vy < thresh && *vy > -thresh) return g * 0.5;
  if (!snap && k->var_released != 0.0 && *vy > 0.0) return g * cut;
  return g;
}

/* --- collision ------------------------------------------------------ */
static double gate_half(double w) {
  double depth = lm_max(0.45, w);
  return lm_max(0.22, depth * 0.35) * 0.5;
}

static void hit_span(const double *q, uint32_t len, double *x1, double *x2) {
  double k = q[0], x = q[1], w = q[2], mid = x + w * 0.5;
  (void)len;
  if (k == 4.0) {
    double half = gate_half(w);
    *x1 = mid - half;
    *x2 = mid + half;
  } else if (k == 8.0) {
    *x1 = mid - 0.22;
    *x2 = mid + 0.22;
  } else if (k == 10.0) {
    *x1 = mid - 0.28;
    *x2 = mid + 0.28;
  } else if (k == 7.0) {
    double half = lm_min(w * 0.5, 0.56);
    *x1 = mid - half;
    *x2 = mid + half;
  } else {
    *x1 = x;
    *x2 = x + w;
  }
}

static int meets_side(double lx, double lane, double reach, double lane_w) {
  double d;
  if (lane < -0.5) return 1;
  d = lx - (lane - 1.0) * lane_w;
  d = d < 0.0 ? -d : d;
  return d < reach;
}

static int rects(double ax1, double ay1, double ax2, double ay2, double bx1,
                 double by1, double bx2, double by2) {
  return ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1;
}

static int collide(LumenKernel *kern, double *p, double *pieces, uint32_t n,
                   uint32_t *lens, const double *r, uint32_t nr) {
  double forgive = rule_forgive(r, nr);
  double pad = rule_pad(r, nr);
  double lane_w = rule_lane_w(r, nr);
  double h = p[3] > 0.0 ? rget(r, nr, LUMEN_R_SH, 0.46)
                        : rget(r, nr, LUMEN_R_PH, 1.05);
  double half = rget(r, nr, LUMEN_R_PW, 0.56) / 2.0;
  double hleft = p[0] - half + forgive;
  double hright = p[0] + half - forgive;
  double hbottom = p[1] + forgive;
  double htop = p[1] + h - forgive;
  double pleft = p[0] - half - pad;
  double pright = p[0] + half + pad;
  double pbottom = p[1] - pad;
  double ptop = p[1] + h + pad;
  double lane = body_lane(p);
  double floor = road_height(p[0], pieces, n, lens);
  int event = LUMEN_EV_OK;
  uint32_t i;
  for (i = 0; i < n; i++) {
    double *q = pieces + (size_t)i * LUMEN_PIECE_STRIDE;
    uint32_t len = lens ? lens[i] : LUMEN_PIECE_STRIDE;
    double k, x1, x2, deck, y1, y2, side, hurt, pick;
    if (p[5] <= 0.0) return LUMEN_EV_DEAD;
    hit_span(q, len, &x1, &x2);
    k = q[0];
    deck = (k == 0.0 || k == 1.0 || k == 2.0 || k == 9.0)
               ? 0.0
               : road_height(q[1] + q[2] * 0.5, pieces, n, lens);
    y1 = q[4] + deck;
    y2 = k == 7.0 ? lm_min(y1 + q[3], 1.12) : y1 + q[3];
    side = (k == 7.0 || k == 8.0 || k == 10.0)
               ? meets_side(p[10], piece_lane(q, len),
                            k == 7.0 ? 0.84 : 0.62, lane_w)
               : hits_lane(q, len, lane);
    hurt = side && rects(hleft, hbottom, hright, htop, x1, y1, x2, y2);
    pick = side && rects(pleft, pbottom, pright, ptop, x1, y1, x2, y2);
    if (hurt && (k == 3.0 || k == 4.0 || k == 7.0 || k == 8.0 ||
                 k == 9.0 || k == 10.0)) {
      if (rule_strict(r, nr)) {
        p[5] = 0.0;
        return LUMEN_EV_DEAD;
      }
      if (p[11] > 0.0) continue;
      pay_bump(p, r, nr);
      event = LUMEN_EV_BUMP;
      continue;
    }
    if (pick && k == 5.0) {
      double worth = pg(q, len, 6, 0.0);
      if (!(worth > 0.0)) worth = rule_worth(r, nr);
      q[0] = 0.0;
      mark_changed(kern, i);
      p[6] += worth;
      event = LUMEN_EV_COIN;
    } else if (hurt && k == 6.0 && p[1] <= floor + 0.05 && p[2] <= 0.0) {
      p[2] = rule_jump(r, nr) * 1.28;
      p[3] = 0.0;
      p[14] = 0.0;
      event = LUMEN_EV_SPRING;
    }
  }
  return event;
}

/* --- step ----------------------------------------------------------- */
static uint64_t lm_mix(uint64_t h, uint64_t v);

static int lumen_step_inner(LumenKernel *k, double *p, double *pieces, uint32_t n,
               uint32_t *lens, const double *rules, uint32_t nr, double dt,
               int held, double max_x, double road_scale) {
  double g, jump, air, floor0, grade, speed, slide_dur, coyote_max;
  double lane0, coyote_before, can_ground, buffered, bank;
  int grounded, ground_jump, air_jump;
  double floor1, grade1, climb, advance, x0, cap;
  double scale;
  int event;
  if (!k || !p || !rules) return LUMEN_EV_DEAD;
  if (k) k->changed_n = 0;
  if (p[5] <= 0.0) return LUMEN_EV_DEAD;
  nudge_flyers(k, pieces, n, lens, dt);
  step_rivals(k, pieces, n, lens, p, dt);
  step_poppers(k, pieces, n, lens, p, dt);
  pull_pickups(k, pieces, n, lens, p, dt, rule_magnet(rules, nr), rules, nr);
  g = rule_g(rules, nr);
  jump = rule_jump(rules, nr);
  air = rule_air(rules, nr);
  floor0 = road_height(p[0], pieces, n, lens);
  grade = road_grade(p[0], pieces, n, lens);
  speed = pace_on_grade(run_speed(rule_speed(rules, nr), p, rules, nr),
                        grade_for_pace(p[0], pieces, n, lens));
  slide_dur = rule_slide(rules, nr);
  coyote_max = rule_coyote(rules, nr);
  p[11] = lm_max(0.0, p[11] - dt);
  p[12] = lm_max(0.0, p[12] - dt);
  if (p[7] > 0.0) p[7] = lm_max(0.0, p[7] - dt);
  if (p[8] > 0.0) p[8] = lm_max(0.0, p[8] - dt);
  coyote_before = p[4];
  lane0 = body_lane(p);
  double y0 = p[1];
  int was_over_gap = over_gap(p[0], lane0, pieces, n, lens);
  grounded = y0 <= floor0 + 0.0001 && !was_over_gap;
  if (grounded) p[4] = coyote_max;
  else p[4] = lm_max(0.0, coyote_before - dt);
  can_ground = grounded || p[4] > 0.0;
  buffered = p[7] > 0.0;
  bank = air < 1.0 ? 0.0 : (grounded ? 1.0 : p[15]);
  ground_jump = (buffered && can_ground) ||
                (held && grounded && coyote_before < coyote_max);
  air_jump = buffered && !ground_jump && bank >= 1.0;
  if (ground_jump || air_jump) {
    p[2] = ground_jump ? speed * grade : 0.0;
    p[4] = 0.0;
    p[7] = 0.0;
    p[3] = 0.0;
    p[14] = rule_takeoff(rules, nr);
    if (p[1] < floor0) p[1] = floor0;
    p[15] = ground_jump && air >= 1.0 ? 1.0 : 0.0;
    if (var_on(rules, nr)) {
      k->var_t = 0.0;
      k->var_released = 0.0;
      k->var_snapped = 0.0;
    }
  } else if (air >= 1.0 && grounded) {
    p[15] = 1.0;
  }
  if (var_on(rules, nr) && grounded && !ground_jump && !air_jump) {
    k->var_t = 0.0;
    k->var_released = 0.0;
    k->var_snapped = 0.0;
  }
  if (p[8] > 0.0 && grounded && !ground_jump && !air_jump) {
    p[3] = slide_dur;
    p[8] = 0.0;
  }
  if (p[3] > 0.0) p[3] = lm_max(0.0, p[3] - dt);
  if (p[14] > LM_EPS) {
    double slice = lm_min(p[14], dt);
    p[2] += (jump / rule_takeoff(rules, nr)) * slice;
    if (dt - slice > LM_EPS) p[2] -= g * (dt - slice);
    p[14] = p[14] - slice >= LM_EPS ? p[14] - slice : 0.0;
    if (var_on(rules, nr)) var_tick(k, rules, nr, dt, held);
  } else {
    double g_use;
    p[14] = 0.0;
    g_use = var_on(rules, nr)
                ? var_gravity(k, rules, nr, g, dt, held, &p[2])
                : g;
    p[2] -= g_use * dt;
  }
  p[1] += p[2] * dt;
  x0 = p[0];
  scale = road_scale;
  if (!(scale >= 0.0)) scale = 1.0;
  if (scale > 1.0) scale = 1.0;
  advance = speed * dt * scale;
  p[0] = x0 + advance;
  cap = max_x;
  if (cap != cap) cap = LM_INF;
  if (x0 >= cap) p[0] = x0;
  else if (p[0] > cap) p[0] = cap;
  floor1 = road_height(p[0], pieces, n, lens);
  grade1 = road_grade(p[0], pieces, n, lens);
  climb = (p[0] <= x0 || dt <= 0.0)
              ? 0.0
              : (x0 + advance <= cap ? speed * scale * grade1
                                     : grade1 * ((p[0] - x0) / dt));
  if (grounded && p[2] <= climb + 0.0001 && p[14] <= 0.0 &&
      !over_gap(p[0], body_lane(p), pieces, n, lens)) {
    p[1] = floor1;
    p[2] = climb;
  }
  event = LUMEN_EV_OK;
  if (p[1] <= floor1 && over_gap(p[0], body_lane(p), pieces, n, lens)) {
    if (!rule_strict(rules, nr) && p[4] > 0.0) {
      event = collide(k, p, pieces, n, lens, rules, nr);
      ease_lane(p, dt, rules, nr);
      return event;
    }
    if (rule_strict(rules, nr)) {
      p[5] = 0.0;
      ease_lane(p, dt, rules, nr);
      return LUMEN_EV_DEAD;
    }
    {
      int fresh = p[11] <= 0.0;
      lift_out(p, pieces, n, lens);
      if (fresh) pay_bump(p, rules, nr);
      event = collide(k, p, pieces, n, lens, rules, nr);
      if (event != LUMEN_EV_BUMP && fresh) event = LUMEN_EV_OOPS;
      if (event == LUMEN_EV_OOPS) p[12] = 0.0;
    }
  } else {
    int rising = p[14] > LM_EPS || p[2] > climb + 0.02;
    int pit_wall = was_over_gap && y0 <= floor0 + 0.001 &&
                   p[1] < floor1 - 0.005 && !rising;
    if (pit_wall) {
      if (rule_strict(rules, nr)) {
        p[5] = 0.0;
        ease_lane(p, dt, rules, nr);
        return LUMEN_EV_DEAD;
      }
      {
        int fresh = p[11] <= 0.0;
        p[1] = floor1;
        p[2] = 0.0;
        p[14] = 0.0;
        lift_out(p, pieces, n, lens);
        if (fresh) pay_bump(p, rules, nr);
        event = collide(k, p, pieces, n, lens, rules, nr);
        if (event != LUMEN_EV_BUMP && fresh) event = LUMEN_EV_OOPS;
        if (event == LUMEN_EV_OOPS) p[12] = 0.0;
      }
    } else {
      if (p[1] <= floor1) {
        p[1] = floor1;
        if (!rising) {
          p[2] = climb;
          p[14] = 0.0;
        }
      }
      event = collide(k, p, pieces, n, lens, rules, nr);
    }
  }
  ease_lane(p, dt, rules, nr);
  return event;
}

int lumen_step(LumenKernel *k, double *p, double *pieces, uint32_t n,
               uint32_t *lens, const double *rules, uint32_t nr, double dt,
               int held, double max_x, double road_scale) {
  int ev;
  if (!k) return lumen_step_inner(k, p, pieces, n, lens, rules, nr, dt,
                                  held, max_x, road_scale);
  ev = lumen_step_inner(k, p, pieces, n, lens, rules, nr, dt, held, max_x,
                        road_scale);
  k->changed = k->changed_n > 0;
  return ev;
}

int lumen_pieces_changed(const LumenKernel *k) { return k ? k->changed : 0; }

uint32_t lumen_changed_count(const LumenKernel *k) {
  if (!k) return 0;
  return k->changed_n > 64 ? 0xffffffffu : k->changed_n;
}

int lumen_changed_row(const LumenKernel *k, uint32_t i) {
  if (!k || i >= k->changed_n || i >= 64) return -1;
  return (int)k->changed_rows[i];
}

void lumen_integrate(double *p, const double *rules, double dt, int held) {
  /* Empty-step timing probe: the generic body integrator without pieces. */
  double g = rule_g(rules, LUMEN_R_COUNT);
  double jump = rule_jump(rules, LUMEN_R_COUNT);
  double x = p[0];
  (void)held;
  if (p[5] <= 0.0) return;
  p[11] = lm_max(0.0, p[11] - dt);
  p[12] = lm_max(0.0, p[12] - dt);
  if (p[14] > LM_EPS) {
    double slice = lm_min(p[14], dt);
    p[2] += (jump / rule_takeoff(rules, LUMEN_R_COUNT)) * slice;
    if (dt - slice > LM_EPS) p[2] -= g * (dt - slice);
    p[14] = p[14] - slice >= LM_EPS ? p[14] - slice : 0.0;
  } else {
    p[2] -= g * dt;
  }
  p[1] += p[2] * dt;
  p[0] = x + rule_speed(rules, LUMEN_R_COUNT) * dt;
  if (p[1] < 0.0) {
    p[1] = 0.0;
    p[2] = 0.0;
  }
}

/* --- generic primitives --------------------------------------------- */
double lumen_trajectory(int kind, const double *params, double t) {
  if (kind == LUMEN_TR_LINEAR) {
    return params[0] + (params[1] - params[0]) * t;
  }
  if (kind == LUMEN_TR_SINE) {
    double amp = params[0], freq = params[1], phase = params[2];
    double base = params[3];
    /* sin via the polynomial-free tail: wasm has no libm, so use the
     * double sin intrinsic the host provides. */
    return base + amp * lm_sin(freq * t + phase);
  }
  if (kind == LUMEN_TR_SPRING) {
    double from = params[0], to = params[1], k = params[2], damp = params[3];
    double dt = params[4];
    double x = from;
    (void)dt;
    (void)k;
    (void)damp;
    /* Closed form for the generic damped spring at time t. */
    {
      double omega = k > 0.0 ? lm_sqrt(k) : 1.0;
      double e = lm_exp(-damp * t);
      return to + (x - to) * e * lm_cos(omega * t);
    }
  }
  if (kind == LUMEN_TR_BEZIER) {
    double u = 1.0 - t;
    return u * u * u * params[0] + 3.0 * u * u * t * params[1] +
           3.0 * u * t * t * params[2] + t * t * t * params[3];
  }
  return 0.0;
}

int lumen_aabb_overlap(double x, double y, double w, double h, double bx,
                       double by, double bw, double bh) {
  return x < bx + bw && x + w > bx && y < by + bh && y + h > by;
}

void lumen_field(double px, double py, double cx, double cy, double radius,
                 double strength, int repel, double *out) {
  double dx = px - cx, dy = py - cy;
  double d2 = dx * dx + dy * dy;
  double r2 = radius * radius;
  double sign = repel ? -1.0 : 1.0;
  if (d2 >= r2 || d2 <= 1e-12) {
    out[0] = 0.0;
    out[1] = 0.0;
    return;
  }
  {
    double d = lm_sqrt(d2);
    double f = sign * strength * (1.0 - d / radius);
    out[0] = f * dx / d;
    out[1] = f * dy / d;
  }
}

double lumen_follow(double value, double velocity, double target, double dt,
                    double stiffness, double damping) {
  double a = (target - value) * stiffness - velocity * damping;
  velocity += a * dt;
  value += velocity * dt;
  return value;
}

void lumen_slot(double *out, const double *slot, const double *origin) {
  out[0] = origin[0] + slot[0];
  out[1] = origin[1] + slot[1];
  out[2] = origin[2] + slot[2];
  out[3] = slot[3];
  out[4] = slot[4];
  out[5] = slot[5];
}

uint64_t lumen_hash64(uint64_t x) {
  x ^= x >> 30;
  x *= 0xbf58476d1ce4e5b9ull;
  x ^= x >> 27;
  x *= 0x94d049bb133111ebull;
  x ^= x >> 31;
  return x;
}

uint64_t lumen_rng_next(uint64_t *state) {
  *state += 0x9e3779b97f4a7c15ull;
  return lumen_hash64(*state);
}

static uint64_t lm_mix(uint64_t h, uint64_t v) {
  return lumen_hash64(h ^ lumen_hash64(v));
}

uint64_t lumen_state_hash(const double *player, const double *pieces,
                          uint32_t n, const uint32_t *lens) {
  union { double d; uint64_t u; } bits;
  uint64_t h = 0x6c756d656e72756eull;
  uint32_t i;
  if (!player) return 0;
  for (i = 0; i < LUMEN_PLAYER_SLOTS; i++) {
    bits.d = player[i];
    h = lm_mix(h, bits.u);
  }
  for (i = 0; i < n; i++) {
    uint32_t len = lens ? lens[i] : LUMEN_PIECE_STRIDE;
    uint32_t j;
    h = lm_mix(h, len);
    for (j = 0; j < len && j < LUMEN_PIECE_STRIDE; j++) {
      bits.d = pieces[(size_t)i * LUMEN_PIECE_STRIDE + j];
      h = lm_mix(h, bits.u);
    }
  }
  return h;
}

int64_t lumen_state_hash_lo(const double *player, const double *pieces,
                            uint32_t n, const uint32_t *lens) {
  return (int64_t)(lumen_state_hash(player, pieces, n, lens) & 0xffffffffull);
}
int64_t lumen_state_hash_hi(const double *player, const double *pieces,
                            uint32_t n, const uint32_t *lens) {
  return (int64_t)(lumen_state_hash(player, pieces, n, lens) >> 32);
}

/* --- batch autopilot ------------------------------------------------ */
/* Generic greedy policy, data-driven by the policy words. It is the
 * same mechanism the Aura walk uses (nearest hazard on the body lane,
 * commit inside a window, leave a blocked lane), reduced to the parts
 * that need no theme. Aura still decides whether a candidate is kept. */
static int lane_clear(const double *pieces, uint32_t n, const uint32_t *lens,
                      double x, double lane, double look) {
  uint32_t i;
  for (i = 0; i < n; i++) {
    const double *q = pieces + (size_t)i * LUMEN_PIECE_STRIDE;
    uint32_t len = lens ? lens[i] : LUMEN_PIECE_STRIDE;
    double kind = q[0], dx = q[1] - x;
    if (!(kind == 7.0 || kind == 10.0 || kind == 8.0)) continue;
    if (dx < -0.05 || dx > look) continue;
    if (!hits_lane(q, len, lane)) continue;
    return 0;
  }
  return 1;
}

static int batch_action(const double *p, const double *pieces, uint32_t n,
                        const uint32_t *lens, const double *policy,
                        double *look) {
  double lane = body_lane(p), x = p[0];
  double jump_lo = policy[0], jump_hi = policy[1];
  double slide_lo = policy[2], slide_hi = policy[3];
  double lane_look = policy[4];
  uint32_t i;
  double best = 1e300;
  int best_kind = 0;
  *look = lane_look;
  /* Leave a blocked lane first, exactly one step at a time. */
  if (!lane_clear(pieces, n, lens, x, lane, lane_look)) {
    if (lane < 1.5 && lane_clear(pieces, n, lens, x, lane + 1.0, lane_look)) return 3;
    if (lane > 0.5 && lane_clear(pieces, n, lens, x, lane - 1.0, lane_look)) return 4;
  }
  for (i = 0; i < n; i++) {
    const double *q = pieces + (size_t)i * LUMEN_PIECE_STRIDE;
    uint32_t len = lens ? lens[i] : LUMEN_PIECE_STRIDE;
    double kind = q[0], dx = q[1] - x;
    if (!(kind == 2.0 || kind == 3.0 || kind == 4.0 || kind == 8.0 ||
          kind == 10.0))
      continue;
    if (dx < -0.05 || dx >= best) continue;
    if (!hits_lane(q, len, lane)) continue;
    best = dx;
    best_kind = (int)kind;
  }
  if (best_kind == 0) return 0;
  if (best_kind == 4) {
    if (best >= slide_lo && best <= slide_hi) return 2;
    if (best >= jump_lo && best <= jump_hi) return 3;
  } else if (best_kind == 8 || best_kind == 10) {
    if (best >= slide_lo && best <= slide_hi) return 2;
  } else if (best_kind == 2 || best_kind == 3) {
    if (best >= jump_lo && best <= jump_hi) return 1;
  }
  return 0;
}

int lumen_batch(const double *player, const double *pieces, uint32_t n,
                uint32_t *lens, const double *policy,
                const double *rules, uint32_t n_rules, uint32_t count,
                uint32_t steps, double dt, double *out) {
  uint32_t c;
  if (!player || !pieces || !rules || !out || !policy) return -1;
  for (c = 0; c < count; c++) {
    double p[LUMEN_PLAYER_SLOTS];
    double *work = LM_MALLOC(sizeof(double) * LUMEN_PIECE_STRIDE * n);
    uint32_t *wl = LM_MALLOC(sizeof(uint32_t) * n);
    LumenKernel *k = lumen_create(4096);
    uint32_t i, s;
    int ev = LUMEN_EV_OK;
    double look = 0.0;
    const double *crules = rules + (size_t)c * n_rules;
    if (!work || !wl || !k) {
      LM_FREE(work);
      LM_FREE(wl);
      lumen_destroy(k);
      return -2;
    }
    lm_copy(p, player, LUMEN_PLAYER_SLOTS);
    lm_copy(work, pieces, n * LUMEN_PIECE_STRIDE);
    for (i = 0; i < n; i++) wl[i] = lens ? lens[i] : LUMEN_PIECE_STRIDE;
    for (s = 0; s < steps; s++) {
      int action = batch_action(p, work, n, wl, policy, &look);
      if (action == 1) p[7] = rget(crules, n_rules, LUMEN_R_JBUF, 0.14);
      else if (action == 2) p[8] = rget(crules, n_rules, LUMEN_R_SBUF, 0.14);
      else if (action == 3) p[9] = lm_min(2.0, p[9] + 1.0);
      else if (action == 4) p[9] = lm_max(0.0, p[9] - 1.0);
      ev = lumen_step_inner(k, p, work, n, wl, crules, n_rules, dt, 0, LM_INF, 1.0);
      if (ev == LUMEN_EV_DEAD) break;
    }
    out[c * 5 + 0] = (ev == LUMEN_EV_DEAD) ? 0.0 : 1.0;
    out[c * 5 + 1] = p[0];
    out[c * 5 + 2] = p[6];
    out[c * 5 + 3] = (double)ev;
    out[c * 5 + 4] = (double)s;
    LM_FREE(work);
    LM_FREE(wl);
    lumen_destroy(k);
  }
  return 0;
}
