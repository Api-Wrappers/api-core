import type { CacheRequestOptions } from "../../client/types";
import type { RequestContext } from "../../context/RequestContext";
import type { PluginHost } from "../../plugin/types";
import { raceAbort } from "../../utils/abort";
import { assertNonNegative } from "../../utils/assertNumber";
import { createKeyGenerator } from "./cacheKey";
import { MemoryStore } from "./memoryStore";
import type { CacheEntry, CachePlugin, CachePluginOptions } from "./types";

/** A request on its way to the network that identical requests wait for. */
interface Flight {
	tags: string[];
	waiters: number;
	result: Promise<CacheEntry | undefined>;
	settle(entry: CacheEntry | undefined): void;
}

/** What this plugin remembers about a request it did not answer. */
interface Miss {
	key: string;
	flight?: Flight;
}

/**
 * Caches successful responses, and lets identical requests made at the same
 * time share one network call. A store that fails is logged and skipped.
 */
export function createCachePlugin(
	options: CachePluginOptions = {},
): CachePlugin {
	assertNonNegative("ttlMs", options.ttlMs);
	assertNonNegative("staleWhileRevalidateMs", options.staleWhileRevalidateMs);
	const store = options.store ?? new MemoryStore();
	const generateKey =
		options.generateKey ?? createKeyGenerator(options.ignoreHeaders);
	const methods = new Set(
		(options.methods ?? ["GET"]).map((method) => method.toUpperCase()),
	);

	const flights = new Map<string, Flight>();
	const misses = new WeakMap<object, Miss>();
	const served = new WeakMap<object, string>();
	const revalidating = new Set<string>();
	let host: PluginHost | undefined;

	const attempt = async <T>(
		action: string,
		run: () => T | Promise<T>,
	): Promise<T | undefined> => {
		try {
			return await run();
		} catch (err) {
			host?.logger.warn(`[api-core] Cache ${action} failed:`, err);
			return undefined;
		}
	};

	const serve = (
		ctx: RequestContext,
		key: string,
		entry: CacheEntry,
	): RequestContext => {
		served.set(ctx.scope, key);
		return {
			...ctx,
			syntheticResponse: new Response(null, {
				status: entry.status,
				headers: entry.headers,
			}),
			syntheticBody: { value: entry.body },
		};
	};

	const revalidate = (ctx: RequestContext, key: string) => {
		if (!host || revalidating.has(key) || flights.has(key)) return;
		revalidating.add(key);
		host
			.requestWithResponse(ctx.path, {
				method: ctx.method,
				headers: ctx.headers,
				body: ctx.body,
				query: ctx.query,
				timeoutMs: ctx.timeoutMs,
				idempotent: ctx.idempotent,
				responseType: ctx.responseType,
				detectError: ctx.detectError,
				tags: ctx.tags,
				cacheKey: ctx.cacheKey,
				cache: { ...(ctx.cache || undefined), reload: true },
			})
			.catch((err) =>
				host?.logger.warn("[api-core] Cache revalidation failed:", err),
			)
			.finally(() => revalidating.delete(key));
	};

	const forget = (miss: Miss) => {
		miss.flight?.settle(undefined);
		if (flights.get(miss.key) === miss.flight) flights.delete(miss.key);
	};

	return {
		name: "cache",
		phase: "cache",

		setup(pluginHost) {
			host = pluginHost;
		},

		async beforeRequest(ctx) {
			if (ctx.cache === false || ctx.responseType === "stream") return;
			if (ctx.cacheKey === undefined && !methods.has(ctx.method)) return;
			const key =
				ctx.cacheKey ?? (await attempt("key", () => generateKey(ctx)));
			if (key === undefined) return;

			const previous = misses.get(ctx.scope);
			if (previous?.key === key) return; // a retry of the same request
			if (previous) forget(previous);

			if (!ctx.cache?.reload) {
				const entry = await attempt("read", () => store.get(key));
				if (entry) {
					const { freshUntil } = entry;
					const now = Date.now();
					if (freshUntil === null || now < freshUntil) {
						return serve(ctx, key, entry);
					}
					if (now < freshUntil + staleMs(ctx.cache, options)) {
						revalidate(ctx, key);
						return serve(ctx, key, entry);
					}
				}

				const current = flights.get(key);
				if (current) {
					current.waiters++;
					const shared = await raceAbort(() => current.result, ctx.signal);
					if (shared) return serve(ctx, key, structuredClone(shared));
				}
			}

			const miss: Miss = { key };
			if (!flights.has(key)) {
				miss.flight = createFlight(ctx.tags);
				flights.set(key, miss.flight);
			}
			misses.set(ctx.scope, miss);
		},

		async afterResponse(ctx) {
			const { scope } = ctx.request;
			const hitKey = served.get(scope);
			if (hitKey !== undefined) {
				const meta = { "cache.key": hitKey, "cache.served": true };
				return { ...ctx, meta: { ...ctx.meta, ...meta } };
			}

			const miss = misses.get(scope);
			if (!miss || ctx.error !== undefined) return;
			const meta = { ...ctx.meta, "cache.key": miss.key };
			if (
				/\bno-store\b/i.test(ctx.response.headers.get("cache-control") ?? "")
			) {
				return { ...ctx, meta };
			}

			const requestCache = ctx.request.cache || undefined;
			const ttlMs = requestCache?.ttlMs ?? options.ttlMs;
			const entry: CacheEntry = {
				body: ctx.parsedBody,
				status: ctx.response.status,
				headers: [...ctx.response.headers].filter(
					([name]) => name !== "set-cookie",
				),
				freshUntil: ttlMs === undefined ? null : Date.now() + ttlMs,
				tags: ctx.request.tags ?? [],
			};
			const { flight } = miss;
			if (flight && flight.waiters > 0) flight.settle(structuredClone(entry));

			// The entry was invalidated while this request was running.
			if (flight && flights.get(miss.key) !== flight) return { ...ctx, meta };

			const stored = await attempt("write", async () => {
				await store.set(
					miss.key,
					entry,
					ttlMs === undefined
						? undefined
						: ttlMs + staleMs(requestCache, options),
				);
				return true;
			});
			return {
				...ctx,
				meta: stored ? { ...meta, "cache.stored": true } : meta,
			};
		},

		onFinish(ctx) {
			const miss = misses.get(ctx.scope);
			if (miss) forget(miss);
		},

		async invalidate(key) {
			flights.delete(key);
			await store.delete(key);
		},

		async invalidateByTag(tag) {
			if (!store.deleteByTag) {
				throw new Error("This cache store does not implement deleteByTag");
			}
			for (const [key, flight] of flights) {
				if (flight.tags.includes(tag)) flights.delete(key);
			}
			await store.deleteByTag(tag);
		},
	};
}

function staleMs(
	request: CacheRequestOptions | undefined,
	options: CachePluginOptions,
): number {
	return request?.staleWhileRevalidateMs ?? options.staleWhileRevalidateMs ?? 0;
}

function createFlight(tags: string[] = []): Flight {
	const { promise, resolve } = Promise.withResolvers<CacheEntry | undefined>();
	return { tags, waiters: 0, result: promise, settle: resolve };
}
