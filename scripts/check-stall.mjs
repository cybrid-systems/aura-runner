// The bridge drops a page socket whose send queue stays full.
import { readSendQueued, stallDue, STALL_BYTES, STALL_MS } from "../bridge/stall.mjs";

const line = [
  "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode",
  "   6: 0100007F:1F90 0100007F:8BC4 01 0039A875:00240A6E 04:000012F6 00000000 501 0 4455881 2 000000005e10d171",
  "   7: 0100007F:223D 0100007F:AA2E 01 00000000:00000000 00:00000000 00000000 501 0 4451949 1 00000000eaffb1c1",
].join("\n");

const queued = readSendQueued(line, "", 8080, 35780);
if (queued !== 0x39a875) throw new Error("tx queue " + queued);
if (readSendQueued(line, "", 8080, 1) !== 0) throw new Error("other port matched");
if (readSendQueued("", line, 8080, 35780) !== 0x39a875) throw new Error("tcp6 miss");

const quiet = stallDue(100, 0, 1000);
if (quiet.due || quiet.since !== 0) throw new Error("small queue must reset");
const arm = stallDue(STALL_BYTES, 0, 5000);
if (arm.due || arm.since !== 5000) throw new Error("first full sample only arms");
const hold = stallDue(STALL_BYTES + 10, arm.since, 5000 + STALL_MS);
if (!hold.due || hold.since !== 5000) throw new Error("full queue must drop");
const cleared = stallDue(0, hold.since, 9000);
if (cleared.due || cleared.since !== 0) throw new Error("a drained queue must clear");

console.log("stall ok");
