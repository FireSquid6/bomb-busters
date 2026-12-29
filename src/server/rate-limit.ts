interface Bucket { tokens: number; at: number }

/** Token bucket: `burst` immediate uses, then one more every `refillMs`. */
export class RateLimit {
  private buckets = new Map<string, Bucket>();
  constructor(private burst: number, private refillMs: number, private now: () => number, private maxKeys = 10_000) {}

  take(key: string): boolean {
    const time = this.now();
    let bucket = this.buckets.get(key);
    if (!bucket) {
      if (this.buckets.size >= this.maxKeys) this.prune(time);
      bucket = { tokens: this.burst, at: time };
      this.buckets.set(key, bucket);
    }
    bucket.tokens = Math.min(this.burst, bucket.tokens + (time - bucket.at) / this.refillMs);
    bucket.at = time;
    if (bucket.tokens < 1) return false;
    bucket.tokens--;
    return true;
  }
  private prune(time: number) {
    for (const [key, bucket] of this.buckets) {
      if (bucket.tokens + (time - bucket.at) / this.refillMs >= this.burst) this.buckets.delete(key);
    }
    // Bounded memory matters more than remembering every address during a flood.
    if (this.buckets.size >= this.maxKeys) this.buckets.clear();
  }
}

/** One IPv6 customer usually controls a whole /64, so count it as one client. */
export function clientKey(address: string): string {
  const ip = address.trim().toLowerCase();
  if (!ip.includes(":")) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mapped) return mapped[1]!;
  const [head = "", tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return groups.slice(0, 4).map(group => group.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
