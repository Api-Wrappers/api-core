import { describe, expect, it } from "bun:test";
import { BaseHttpClient } from "../client/BaseHttpClient";
import { createCachePlugin } from "../plugins/cache/cachePlugin";
import { MemoryStore } from "../plugins/cache/memoryStore";
import type { CacheEntry } from "../plugins/cache/types";
import { tick } from "./support";

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

describe("cachePlugin", () => {
	it("stores and serves cached responses", async () => {
		let transportCalls = 0;
		const store = new MemoryStore();
		const client = new BaseHttpClient({
			baseUrl: "https://api.test",
			plugins: [createCachePlugin({ store, ttlMs: 60_000 })],
			transport: {
				execute: async () => {
					transportCalls++;
					return jsonResponse({ data: "fresh" });
				},
			},
		});

		await client.get("/data");
		const second = await client.get<{ data: string }>("/data");

		expect(second.data).toBe("fresh");
		// Second call should come from cache, transport called only once
		expect(transportCalls).toBe(1);
	});

	it("marks response meta when serving a cache hit", async () => {
		const servedFlags: unknown[] = [];
		const store = new MemoryStore();
		const cache = createCachePlugin({ store, ttlMs: 60_000 });
		const client = new BaseHttpClient({
			baseUrl: "https://api.test",
			plugins: [
				{
					name: "observer",
					afterResponse(ctx) {
						servedFlags.push(ctx.meta["cache.served"]);
						return ctx;
					},
				},
				cache,
			],
			transport: {
				execute: async () => jsonResponse({ data: "fresh" }),
			},
		});

		await client.get("/data");
		await client.get("/data");

		expect(servedFlags).toEqual([undefined, true]);
	});

	it("does not cache non-GET requests", async () => {
		let calls = 0;
		const store = new MemoryStore();
		const client = new BaseHttpClient({
			baseUrl: "https://api.test",
			plugins: [createCachePlugin({ store })],
			transport: {
				execute: async () => {
					calls++;
					return jsonResponse({});
				},
			},
		});

		await client.post("/data", { x: 1 });
		await client.post("/data", { x: 1 });

		expect(calls).toBe(2);
	});

	it("uses transport-equivalent query serialization for default keys", async () => {
		let calls = 0;
		const store = new MemoryStore();
		const cache = createCachePlugin({ store });
		const client = new BaseHttpClient({
			baseUrl: "https://api.test",
			plugins: [cache],
			transport: {
				execute: async () => {
					calls++;
					return jsonResponse({ calls });
				},
			},
		});

		await client.get("/search", {
			query: { genre: [1, 2], ignored: null },
		});
		const second = await client.requestWithResponse<{ calls: number }>(
			"/search",
			{ query: { genre: [1, 2] } },
		);

		expect(second.data.calls).toBe(1);
		expect(calls).toBe(1);

		await cache.invalidate(second.meta["cache.key"] as string);
		await client.get("/search", { query: { genre: [1, 2] } });
		expect(calls).toBe(2);
	});

	it("varies cached POST keys by request body", async () => {
		let calls = 0;
		const client = new BaseHttpClient({
			baseUrl: "https://api.test",
			plugins: [createCachePlugin({ methods: ["post"] })],
			transport: {
				execute: async () => {
					calls++;
					return jsonResponse({ calls });
				},
			},
		});

		await client.post("/search", { term: "a" });
		await client.post("/search", { term: "b" }); // different body → separate entry
		expect(calls).toBe(2);

		const cached = await client.post<{ calls: number }>("/search", {
			term: "a",
		});
		expect(cached.calls).toBe(1);
		expect(calls).toBe(2);
	});

	it("matches cacheable methods case-insensitively", async () => {
		let calls = 0;
		const client = new BaseHttpClient({
			baseUrl: "https://api.test",
			plugins: [createCachePlugin({ methods: ["get"] })],
			transport: {
				execute: async () => {
					calls++;
					return jsonResponse({ calls });
				},
			},
		});

		await client.get("/data");
		await client.get("/data");
		expect(calls).toBe(1);
	});

	it("serves cached values that cannot be JSON stringified", async () => {
		let calls = 0;
		const client = new BaseHttpClient({
			baseUrl: "https://api.test",
			plugins: [
				{
					name: "bigint-transform",
					afterResponse(ctx) {
						return { ...ctx, parsedBody: 1n };
					},
				},
				createCachePlugin(),
			],
			transport: {
				execute: async () => {
					calls++;
					return jsonResponse({ value: calls });
				},
			},
		});

		await client.get("/data");
		const second = await client.get<bigint>("/data");

		expect(second).toBe(1n);
		expect(calls).toBe(1);
	});
});

const entry = (body: unknown, tags: string[] = []): CacheEntry => ({
	body,
	status: 200,
	headers: [],
	freshUntil: null,
	tags,
});

describe("MemoryStore", () => {
	it("returns undefined for missing keys", () => {
		expect(new MemoryStore().get("missing")).toBeUndefined();
	});

	it("expires entries after ttlMs", async () => {
		const store = new MemoryStore();
		store.set("key", entry("value"), 10);
		await tick(20);
		expect(store.get("key")).toBeUndefined();
	});

	it("frees expired entries that are never read", async () => {
		const store = new MemoryStore();
		for (let i = 0; i < 100; i++) store.set(`k${i}`, entry(i), 1);
		await tick(10);
		store.set("fresh", entry(1), 1_000);
		expect(store.size).toBe(1);
	});

	it("drops the least recently used entry beyond maxEntries", () => {
		const store = new MemoryStore({ maxEntries: 2 });
		store.set("a", entry(1));
		store.set("b", entry(2));
		store.get("a");
		store.set("c", entry(3));
		expect(store.get("a")?.body).toBe(1);
		expect(store.get("b")).toBeUndefined();
		expect(store.get("c")?.body).toBe(3);
	});

	it("deletes by tag and clears", () => {
		const store = new MemoryStore();
		store.set("a", entry(1, ["user"]));
		store.set("b", entry(2));
		store.deleteByTag("user");
		expect(store.get("a")).toBeUndefined();
		expect(store.get("b")?.body).toBe(2);
		store.clear();
		expect(store.size).toBe(0);
	});
});
