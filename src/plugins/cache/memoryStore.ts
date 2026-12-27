import type { CacheEntry, CacheStore } from "./types";

interface StoredEntry {
	entry: CacheEntry;
	expiresAt: number;
}

export interface MemoryStoreOptions {
	/** Oldest-used entries are dropped beyond this. Defaults to `1000`. */
	maxEntries?: number;
}

/** In-process store with a size limit. Entries are copied in and out. */
export class MemoryStore implements CacheStore {
	/** Ordered from least to most recently used. */
	private readonly entries = new Map<string, StoredEntry>();
	private readonly maxEntries: number;
	/** Nothing expires before this, so writes can skip looking until then. */
	private nextExpiry = Number.POSITIVE_INFINITY;

	constructor(options: MemoryStoreOptions = {}) {
		this.maxEntries = options.maxEntries ?? 1_000;
		if (!(this.maxEntries >= 1)) {
			throw new RangeError("maxEntries must be at least 1");
		}
	}

	get size(): number {
		return this.entries.size;
	}

	get(key: string): CacheEntry | undefined {
		const stored = this.entries.get(key);
		if (!stored) return undefined;
		this.entries.delete(key);
		if (Date.now() >= stored.expiresAt) return undefined;
		this.entries.set(key, stored);
		return structuredClone(stored.entry);
	}

	set(key: string, entry: CacheEntry, ttlMs?: number): void {
		const now = Date.now();
		if (now >= this.nextExpiry) this.dropExpired(now);

		const expiresAt = ttlMs === undefined ? Infinity : now + ttlMs;
		this.nextExpiry = Math.min(this.nextExpiry, expiresAt);
		this.entries.delete(key);
		this.entries.set(key, { entry: structuredClone(entry), expiresAt });

		if (this.entries.size > this.maxEntries) {
			for (const oldest of this.entries.keys()) {
				this.entries.delete(oldest);
				break;
			}
		}
	}

	delete(key: string): void {
		this.entries.delete(key);
	}

	deleteByTag(tag: string): void {
		for (const [key, { entry }] of this.entries) {
			if (entry.tags.includes(tag)) this.entries.delete(key);
		}
	}

	clear(): void {
		this.entries.clear();
		this.nextExpiry = Number.POSITIVE_INFINITY;
	}

	private dropExpired(now: number): void {
		this.nextExpiry = Number.POSITIVE_INFINITY;
		for (const [key, { expiresAt }] of this.entries) {
			if (now >= expiresAt) this.entries.delete(key);
			else this.nextExpiry = Math.min(this.nextExpiry, expiresAt);
		}
	}
}
