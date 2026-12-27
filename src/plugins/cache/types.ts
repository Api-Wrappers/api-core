import type { RequestContext } from "../../context/RequestContext";
import type { ApiPlugin } from "../../plugin/types";
import type { HttpMethod, MaybePromise } from "../../types/common";

/** A stored response. JSON-safe when the body is, so it can live in Redis. */
export interface CacheEntry {
	body: unknown;
	status: number;
	headers: [string, string][];
	/** Epoch ms after which the entry is stale, or `null` for never. */
	freshUntil: number | null;
	tags: string[];
}

export interface CacheStore {
	/** Returns the entry, or `null`/`undefined` for a miss. */
	get(key: string): MaybePromise<CacheEntry | null | undefined>;
	/**
	 * Stores an entry for at most `ttlMs`, or without a limit when it is unset.
	 * Values must be copied: callers may change the objects they receive.
	 */
	set(key: string, entry: CacheEntry, ttlMs?: number): MaybePromise<void>;
	delete(key: string): MaybePromise<void>;
	/** Needed only for {@link CachePlugin.invalidateByTag}. */
	deleteByTag?(tag: string): MaybePromise<void>;
	clear(): MaybePromise<void>;
}

export interface CachePluginOptions {
	/** Defaults to a {@link MemoryStore}. */
	store?: CacheStore;
	/** How long an entry is fresh. Without it entries never expire. */
	ttlMs?: number;
	/**
	 * How long after `ttlMs` an entry may still be served while a new response is
	 * fetched in the background. Defaults to `0`.
	 */
	staleWhileRevalidateMs?: number;
	/** HTTP methods to cache. Defaults to `["GET"]`. */
	methods?: (HttpMethod | Lowercase<HttpMethod>)[];
	/**
	 * Headers that do not change the response. Every other request header is part
	 * of the default key, so users never share entries. Tracing and request ID
	 * headers are always ignored.
	 */
	ignoreHeaders?: string[];
	/**
	 * Replaces the default key, which covers the method, URL, query, headers,
	 * body and response type. Return `undefined` to leave a request uncached. A
	 * custom key must separate users itself.
	 */
	generateKey?: (ctx: RequestContext) => MaybePromise<string | undefined>;
}

export interface CachePlugin extends ApiPlugin {
	/**
	 * Removes one entry. The key is the request's `cacheKey`, or the generated
	 * one reported as `meta["cache.key"]` by `requestWithResponse`.
	 */
	invalidate(key: string): Promise<void>;
	/** Removes all entries whose request had the given tag. */
	invalidateByTag(tag: string): Promise<void>;
}
