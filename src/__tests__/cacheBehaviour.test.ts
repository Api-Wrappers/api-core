import { describe, expect, it } from "bun:test";
import * as core from "../index";
import { jsonResponse, mockClient, rejection, tick } from "./support";

function counting(
	options: core.CachePluginOptions = {},
	reply: (n: number) => Response | Promise<Response> = (n) =>
		jsonResponse({ n }),
	config: Partial<core.ClientConfig> = {},
) {
	let calls = 0;
	const cache = core.createCachePlugin(options);
	const client = mockClient(
		async () => {
			calls++;
			return reply(calls);
		},
		{ plugins: [cache], ...config },
	);
	const get = (requestOptions?: core.RequestOptions) =>
		client.get<{ n: number }>("/x", requestOptions).then(({ n }) => n);
	return { cache, client, get, calls: () => calls };
}

describe("cache behaviour", () => {
	it("honours cache: false, reload, and a per-request TTL", async () => {
		const { get } = counting({ ttlMs: 60_000 });
		expect(await get()).toBe(1);
		expect(await get({ cache: false })).toBe(2);
		expect(await get()).toBe(1);
		expect(await get({ cache: { reload: true, ttlMs: 10 } })).toBe(3);
		expect(await get()).toBe(3);
		await tick(20);
		expect(await get()).toBe(4);
	});

	for (const baseUrl of ["https://api.test/v1", "/v1"]) {
		it(`serves stale data while refreshing it (${baseUrl})`, async () => {
			const { get, client, calls } = counting(
				{ ttlMs: 10, staleWhileRevalidateMs: 10_000 },
				undefined,
				{ baseUrl },
			);
			expect(await get()).toBe(1);
			await tick(20);
			expect(await Promise.all([get(), get(), get()])).toEqual([1, 1, 1]);
			await tick(5);
			expect(await get()).toBe(2);
			expect(calls()).toBe(2);
			const { request } = await client.requestWithResponse("/x");
			expect(request.url).toBe(`${baseUrl}/x`);
		});
	}

	it("keeps the original status and headers on a hit, without cookies", async () => {
		const { client } = counting({}, () =>
			jsonResponse({}, 201, { "x-total": "9", "set-cookie": "sid=1" }),
		);
		await client.get("/x");
		const hit = await client.requestWithResponse("/x");
		expect(hit.meta["cache.served"]).toBe(true);
		expect(hit.response.status).toBe(201);
		expect(hit.response.headers.get("x-total")).toBe("9");
		expect(hit.response.headers.get("set-cookie")).toBeNull();
	});

	it("does not store no-store responses or failures", async () => {
		const noStore = counting({}, (n) =>
			jsonResponse({ n }, 200, { "cache-control": "private, no-store" }),
		);
		await noStore.get();
		expect(await noStore.get()).toBe(2);

		const failing = counting({}, (n) => jsonResponse({ n }, n < 2 ? 500 : 200));
		await rejection(failing.get());
		expect(await failing.get()).toBe(2);
	});

	it("releases waiting requests when the first one fails", async () => {
		const { get } = counting({}, async (n) => {
			await tick(10);
			return jsonResponse({ n }, n === 1 ? 500 : 200);
		});
		const results = await Promise.allSettled([get(), get(), get()]);
		expect(results.map((result) => result.status)).toEqual([
			"rejected",
			"fulfilled",
			"fulfilled",
		]);
	});

	it("keeps waiting requests joined across a retry", async () => {
		const { get, calls } = counting(
			{},
			async (n) => {
				await tick(10);
				return jsonResponse({ n }, n === 1 ? 503 : 200);
			},
			{ retry: { maxAttempts: 2, delayMs: 1 } },
		);
		expect(await Promise.all([get(), get()])).toEqual([2, 2]);
		expect(calls()).toBe(2);
	});

	it("lets one waiting request abort without affecting the rest", async () => {
		const { get } = counting({}, async (n) => {
			await tick(30);
			return jsonResponse({ n });
		});
		const controller = new AbortController();
		const first = get();
		const second = rejection(get({ signal: controller.signal }));
		await tick(5);
		controller.abort(new Error("stop"));
		expect(String(await second)).toContain("stop");
		expect(await first).toBe(1);
	});

	it("continues when the request others wait for is aborted", async () => {
		const { get } = counting({}, async (n) => {
			await tick(20);
			return jsonResponse({ n });
		});
		const controller = new AbortController();
		const first = rejection(get({ signal: controller.signal }));
		const second = get();
		await tick(5);
		controller.abort(new Error("stop"));
		await first;
		expect(await second).toBe(2);
	});

	it("does not store a response that was invalidated while in flight", async () => {
		const { get, cache } = counting({ generateKey: () => "k" }, async (n) => {
			await tick(20);
			return jsonResponse({ n });
		});
		const first = get();
		await tick(5);
		await cache.invalidate("k");
		expect(await first).toBe(1);
		expect(await get()).toBe(2);
	});

	it("does not cache bodies it cannot compare", async () => {
		const { client, calls } = counting({ methods: ["POST"] });
		const form = () => {
			const data = new FormData();
			data.set("a", "1");
			return data;
		};
		await client.post("/x", form());
		await client.post("/x", form());
		expect(calls()).toBe(2);
		await client.post("/x", new Uint8Array([1, 2]));
		await client.post("/x", new Uint8Array([1, 2]));
		expect(calls()).toBe(3);
		await client.post("/x", new Uint8Array([1, 3]));
		expect(calls()).toBe(4);
	});

	it("keeps credentials out of generated keys and ignores tracing headers", async () => {
		const { client, calls } = counting({ ignoreHeaders: ["X-Build"] });
		const send = (build: string) =>
			client.requestWithResponse("/x", {
				query: { api_key: "SECRET" },
				headers: {
					authorization: "TOKEN",
					"x-request-id": build,
					"x-build": build,
				},
			});
		const { meta } = await send("1");
		await send("2");
		expect(calls()).toBe(1);
		expect(String(meta["cache.key"])).not.toMatch(/SECRET|TOKEN/);
	});

	it("explains a store without tag support", async () => {
		const store = { get: () => null, set() {}, delete() {}, clear() {} };
		const cache = core.createCachePlugin({ store });
		expect(String(await rejection(cache.invalidateByTag("a")))).toContain(
			"deleteByTag",
		);
	});
});

describe("header rate limiter", () => {
	it("spends one new budget after a reset instead of releasing everyone", async () => {
		// A server that allows 3 requests per 100ms window.
		const limit = 3;
		const perWindow: number[] = [];
		let resetAt = 0;
		const client = mockClient(
			async () => {
				if (Date.now() >= resetAt) {
					resetAt = Date.now() + 100;
					perWindow.push(0);
				}
				const used = (perWindow.pop() ?? 0) + 1;
				perWindow.push(used);
				return jsonResponse({}, 200, {
					"x-ratelimit-limit": String(limit),
					"x-ratelimit-remaining": String(limit - used),
					"x-ratelimit-reset": String(resetAt),
				});
			},
			{
				plugins: [
					core.createHeaderRateLimitPlugin({
						resetFormat: "unix-milliseconds",
						bufferMs: 5,
					}),
				],
			},
		);
		await client.get("/");
		await Promise.all(Array.from({ length: 8 }, () => client.get("/")));
		expect(perWindow).toEqual([3, 3, 3]);
	});

	it("holds back the very first burst with initialLimit and windowMs", async () => {
		let calls = 0;
		const client = mockClient(
			async () => {
				calls++;
				return jsonResponse({});
			},
			{
				plugins: [
					core.createHeaderRateLimitPlugin({ initialLimit: 5, windowMs: 100 }),
				],
			},
		);
		const all = Promise.all(Array.from({ length: 8 }, () => client.get("/")));
		await tick(40);
		expect(calls).toBe(5);
		await all;
		expect(calls).toBe(8);
	});

	it("throws RateLimitError rather than waiting longer than maxWaitMs", async () => {
		const client = mockClient(
			async () => jsonResponse({}, 200, { "retry-after": "3600" }),
			{ plugins: [core.createHeaderRateLimitPlugin()] },
		);
		await client.get("/");
		const err = await rejection(client.get("/"));
		expect((err as core.RateLimitError).retryAfterMs).toBeGreaterThan(
			3_500_000,
		);
	});

	it("shares one budget between clients", async () => {
		let active = 0;
		let peak = 0;
		const limiter = core.createRateLimitPlugin({ maxConcurrent: 1 });
		const make = () =>
			mockClient(
				async () => {
					peak = Math.max(peak, ++active);
					await tick(5);
					active--;
					return jsonResponse({});
				},
				{ plugins: [limiter] },
			);
		await Promise.all([make().get("/"), make().get("/"), make().get("/")]);
		expect(peak).toBe(1);
	});
});
