// Shared game clock. The Mac (host) is the time reference; the iPhone estimates the offset to it
// with ping/pong (NTP style, keeping the lowest-latency samples).

export class Clock {
  constructor(isHost) {
    this.isHost = isHost;
    this.offsetMs = 0;
    this.samples = [];
    this.synced = isHost;
    this.rtt = 0;
  }

  // Shared time in seconds.
  now() {
    return (performance.now() + this.offsetMs) / 1000;
  }

  addSample(sentPerf, hostMs, recvPerf) {
    const rtt = recvPerf - sentPerf;
    if (rtt < 0 || rtt > 5000) return;
    const off = hostMs + rtt / 2 - recvPerf;
    this.samples.push({ rtt, off });
    if (this.samples.length > 20) this.samples.shift();
    let best = this.samples[0];
    for (const s of this.samples) if (s.rtt < best.rtt) best = s;
    if (!this.synced && this.samples.length >= 3) {
      this.offsetMs = best.off;
      this.synced = true;
    } else if (this.synced) {
      // move gently so time never jumps noticeably
      this.offsetMs += (best.off - this.offsetMs) * 0.3;
    } else {
      this.offsetMs = best.off;
    }
    this.rtt = best.rtt;
  }

  reset() {
    if (this.isHost) return;
    this.samples = [];
    this.synced = false;
  }
}
