interface CacheEntry<T> {
  expiresAtMs: number;
  value: T;
}

/**
 * Memory-bounded in-memory TTL cache with LRU promotion and oldest-entry eviction
 * so long-running processes never accumulate unbounded lookup entries.
 */
export class BoundedTtlCache<T> {
  private readonly entries = new Map<string, CacheEntry<T>>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;

  constructor(maxEntries: number, defaultTtlMs: number) {
    this.maxEntries = Math.max(1, Math.floor(maxEntries));
    this.defaultTtlMs = Math.max(1, Math.floor(defaultTtlMs));
  }

  get(key: string, nowMs: number = Date.now()): T | null {
    const cached = this.entries.get(key);
    if (!cached) {
      return null;
    }
    if (cached.expiresAtMs <= nowMs) {
      this.entries.delete(key);
      return null;
    }
    // Promote on hit to preserve recently used entries under cap pressure.
    this.entries.delete(key);
    this.entries.set(key, cached);
    return cached.value;
  }

  set(
    key: string,
    value: T,
    nowMs: number = Date.now(),
    ttlMs: number = this.defaultTtlMs
  ): void {
    if (this.entries.has(key)) {
      this.entries.delete(key);
    } else if (this.entries.size >= this.maxEntries) {
      this.pruneExpired(nowMs);
      if (this.entries.size >= this.maxEntries) {
        const oldestKey = this.entries.keys().next().value;
        if (oldestKey !== undefined) {
          this.entries.delete(oldestKey);
        }
      }
    }

    this.entries.set(key, {
      expiresAtMs: nowMs + ttlMs,
      value,
    });
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }

  private pruneExpired(nowMs: number): void {
    for (const [key, entry] of this.entries.entries()) {
      if (entry.expiresAtMs <= nowMs) {
        this.entries.delete(key);
      }
    }
  }
}
