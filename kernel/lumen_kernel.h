/* Lumen Run deterministic kernel ABI.
 *
 * The kernel is a generic data-driven executor. It knows motion,
 * collision, trajectories, force fields and slots. It does not know any
 * theme, level, NPC, coin, law or world. Aura compiles every rule and
 * every piece into the compact parameter table and passes it here.
 *
 * All values are IEEE-754 double, little-endian on the wire. A step is
 * fixed order, fixed precision and has no wall clock, so the same input
 * sequence yields the same bits on the server .so and the browser WASM.
 *
 * Versioning: bump LUMEN_ABI_VERSION for any layout or semantics change.
 * A loader that sees a different number must refuse the kernel and fall
 * back to the Aura/JS path. Never make a version mean two things.
 */
#ifndef LUMEN_KERNEL_H
#define LUMEN_KERNEL_H

#if defined(LUMEN_FREESTANDING) || defined(__wasm__)
typedef unsigned char uint8_t;
typedef unsigned int uint32_t;
typedef unsigned short uint16_t;
typedef unsigned long long uint64_t;
typedef signed long long int64_t;
typedef __SIZE_TYPE__ size_t;
#else
#include <stddef.h>
#include <stdint.h>
#endif

#ifdef __cplusplus
extern "C" {
#endif

#ifndef LUMEN_ABI_VERSION
#define LUMEN_ABI_VERSION 1
#endif

/* Parameter table header, double words. */
#define LUMEN_TABLE_MAGIC 0x4c554d45u /* LUME */
#define LUMEN_TABLE_VERSION 1
#define LUMEN_TABLE_HDR 8
/* magic, version, byte-length, seq, effective-frame, flags, reserved, crc */

/* Piece row: k x w h y lane phase vx vy fuse look bounce. */
#define LUMEN_PIECE_STRIDE 12

/* Events returned by lumen_step. The Aura and JS wrappers map these to
 * their existing strings so a golden stays byte-identical. */
enum {
  LUMEN_EV_OK = 0,
  LUMEN_EV_COIN = 1,
  LUMEN_EV_SPRING = 2,
  LUMEN_EV_BUMP = 3,
  LUMEN_EV_OOPS = 4,
  LUMEN_EV_DEAD = 5
};

/* Rules table words. Missing words keep the documented fallback. */
enum {
  LUMEN_R_G = 0,
  LUMEN_R_JUMP = 1,
  LUMEN_R_SPEED = 2,
  LUMEN_R_SLIDE = 3,
  LUMEN_R_COYOTE = 4,
  LUMEN_R_FORGIVE = 5,
  LUMEN_R_PH = 6,
  LUMEN_R_PW = 7,
  LUMEN_R_SH = 8,
  LUMEN_R_WORTH = 9,
  LUMEN_R_AIR = 10,
  LUMEN_R_MAGNET = 11,
  LUMEN_R_PAD = 12,
  LUMEN_R_JBUF = 13,
  LUMEN_R_SBUF = 14,
  LUMEN_R_STRICT = 15,
  LUMEN_R_VAR_JUMP = 16,
  LUMEN_R_VAR_MIN = 17,
  LUMEN_R_VAR_FALL = 18,
  LUMEN_R_VAR_CUT = 19,
  LUMEN_R_VAR_HALF = 20,
  LUMEN_R_VAR_SNAP = 21,
  LUMEN_R_GRACE = 22,
  LUMEN_R_DRAG = 23,
  LUMEN_R_DRAG_SCALE = 24,
  LUMEN_R_TAKEOFF = 25,
  LUMEN_R_LANE_W = 26,
  LUMEN_R_LANE_A = 27,
  LUMEN_R_LANE_V = 28,
  LUMEN_R_BUMP_COST = 29,
  LUMEN_R_COUNT = 30
};

typedef struct LumenKernel LumenKernel;

/* --- lifecycle ------------------------------------------------------ */
uint32_t lumen_abi_version(void);
const char *lumen_abi_build(void); /* arch/build tag, static string */
LumenKernel *lumen_create(uint32_t table_capacity);
void lumen_destroy(LumenKernel *k);

/* Validate a table header and body. Returns 0 on success, negative on
 * refusal. A loader must fall back, not guess, on a negative answer. */
int lumen_table_check(const double *table, uint32_t words);

/* Publish a compact parameter table into the back buffer and flip the
 * front pointer. The step reads a consistent front version; a publish
 * never blocks a step. Returns the new sequence (even) or 0 on error.
 * A caller that publishes from another thread gets the same guarantee
 * in the .so build: the sequence word has release/acquire ordering. */
uint64_t lumen_table_publish(LumenKernel *k, const double *table, uint32_t words,
                             double effective_frame);
/* Read the current front table into out. Returns the words copied and
 * leaves seq (if non-null) at the last sequence. */
uint32_t lumen_table_read(LumenKernel *k, double *out, uint32_t capacity,
                          uint64_t *seq);
uint64_t lumen_table_seq(LumenKernel *k);

/* --- deterministic physics ----------------------------------------- */
/* One fixed step. player is LUMEN_PLAYER_SLOTS doubles, pieces is
 * n rows of LUMEN_PIECE_STRIDE, lens is the authored field count of
 * each row (0 means LUMEN_PIECE_STRIDE). Rules is the table above.
 * held is 1 when the jump key is still down. Returns LUMEN_EV_*.
 *
 * The stored player is written in place (same shape as web/sim.mjs).
 * The Aura wrapper copies it into its immutable vector, so a trial
 * child cannot leak into the parent. */
#define LUMEN_PLAYER_SLOTS 16
int lumen_step(LumenKernel *k, double *player, double *pieces, uint32_t n,
               uint32_t *lens, const double *rules, uint32_t n_rules,
               double dt, int held, double max_x, double road_scale);
/* 1 when the last step changed any piece word or authored length. The
 * wrapper uses it to keep the caller's list identity when nothing moved. */
int lumen_pieces_changed(const LumenKernel *k);
/* Rows the last step wrote, in first-write order. More than 64 writes
 * reports UINT32_MAX and the host does a full read. The kernel reports
 * slot indices only; it never names a gameplay meaning. */
uint32_t lumen_changed_count(const LumenKernel *k);
int lumen_changed_row(const LumenKernel *k, uint32_t i);

/* Same integrator without the moving pieces. Used by the trajectory
 * checks and by the empty-step timing. */
void lumen_integrate(double *player, const double *rules, double dt, int held);

/* --- generic primitives (no gameplay) ------------------------------- */
/* Trajectory kinds. Arguments are a small parameter block, see docs. */
enum {
  LUMEN_TR_LINEAR = 0,
  LUMEN_TR_SINE = 1,
  LUMEN_TR_SPRING = 2,
  LUMEN_TR_BEZIER = 3
};
double lumen_trajectory(int kind, const double *params, double t);

/* Axis-aligned body at (x,y,w,h) against (bx,by,bw,bh). */
int lumen_aabb_overlap(double x, double y, double w, double h,
                       double bx, double by, double bw, double bh);

/* Parameterised attract/repel field. Returns (fx, fy) into out. */
void lumen_field(double px, double py, double cx, double cy, double radius,
                 double strength, int repel, double *out);

/* Critically-damped follow toward a target. */
double lumen_follow(double value, double velocity, double target, double dt,
                    double stiffness, double damping);

/* Slot transform: position, scale, yaw, colour slot. Deterministic and
 * allocation free. */
void lumen_slot(double *out, const double *slot, const double *origin);

/* Deterministic 64-bit hash / PRNG. Aura seeds it; no clock, no ASLR. */
uint64_t lumen_hash64(uint64_t x);
uint64_t lumen_rng_next(uint64_t *state);

/* Bitwise hash of one state. Used by the .so/wasm parity check and by
 * a replay digest; it never rounds through a decimal string. */
uint64_t lumen_state_hash(const double *player, const double *pieces,
                          uint32_t n, const uint32_t *lens);
/* Two 32-bit halves so a host whose integers are doubles can compare
 * the digest exactly. */
int64_t lumen_state_hash_lo(const double *player, const double *pieces,
                            uint32_t n, const uint32_t *lens);
int64_t lumen_state_hash_hi(const double *player, const double *pieces,
                            uint32_t n, const uint32_t *lens);

/* Batch autopilot entry: run count candidate rule tables over one road
 * snapshot. policy is four doubles: jump-to-gap [near,far], slide-to-gate
 * [near,far]. out is count rows of [pass, margin, x, score, event]. */
/* rules is count blocks of n_rules words (one candidate per block).
 * policy: [jump-near, jump-far, slide-near, slide-far, lane-look, lead].
 * out is count rows of [pass, x, score, event, steps]. */
int lumen_batch(const double *player, const double *pieces, uint32_t n,
                uint32_t *lens, const double *policy,
                const double *rules, uint32_t n_rules, uint32_t count,
                uint32_t steps, double dt, double *out);

#ifdef __cplusplus
}
#endif
#endif /* LUMEN_KERNEL_H */
