// A peer that stops reading leaves the only core session in a zero
// window. Linux probes that window for minutes, the picture never
// moves, and the next page cannot connect. Drop once the unacked
// send queue has stayed large.

export const STALL_BYTES = 1024 * 1024;
export const STALL_MS = 3000;

// /proc/net/tcp and tcp6. The port is the hex field after the address.
// tx_queue is the first half of the queue column. A missing row is 0.
export function tcpSendQueued(text, localPort, remotePort) {
  if (!text || !localPort || !remotePort) return 0;
  const lines = String(text).split("\n");
  for (let i = 1; i < lines.length; i++) {
    const p = lines[i].trim().split(/\s+/);
    if (p.length < 5 || !p[1] || !p[2] || !p[4]) continue;
    const loc = p[1].split(":");
    const rem = p[2].split(":");
    if (Number.parseInt(loc[1], 16) !== localPort) continue;
    if (Number.parseInt(rem[1], 16) !== remotePort) continue;
    const tx = Number.parseInt(p[4].split(":")[0], 16);
    return Number.isFinite(tx) ? tx : 0;
  }
  return 0;
}

export function readSendQueued(ipv4, ipv6, localPort, remotePort) {
  return Math.max(
    tcpSendQueued(ipv4, localPort, remotePort),
    tcpSendQueued(ipv6, localPort, remotePort),
  );
}

// `since` is the first sample that was already over the byte line, or 0.
export function stallDue(queued, since, now, bytes = STALL_BYTES, wait = STALL_MS) {
  if (!(queued >= bytes)) return { due: false, since: 0 };
  const start = since || now;
  return { due: now - start >= wait, since: start };
}
