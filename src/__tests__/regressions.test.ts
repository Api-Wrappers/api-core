/**
 * Every bug here was reproduced on 1.1.1. Each test failed there.
 */
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import * as core from "../index";
import { jsonResponse, mockClient, rejection, tick } from "./support";

const {
	createAuthPlugin,
	createCachePlugin,
	createClient,
	createHeaderRateLimitPlugin,
	createRateLimitPlugin,
	createRetryPlugin,
	gql,
} = core;

const fast = { maxAttempts: 3, delayMs: 1, jitter: false };

let server: Server;
let base = "";
let dropped = 0;

beforeAll(async () => {
	server = createServer((req, res) => {
		const json = { "content-type": "application/json" };
		if (req.url?.startsWith("/stall")) {
			res.writeHead(200, json);
			res.write('{"a":');
			return;
		}
		if (req.url?.startsWith("/drop")) {
			dropped++;
			if (dropped === 1) {
				res.writeHead(200, { ...json, "content-length": "100" });
				res.write('{"a":');
				setTimeout(() => res.destroy(), 20);
				return;
			}
			res.writeHead(200, json);
			res.end('{"ok":true}');
			return;
		}
		if (req.url?.startsWith("/fail")) {
			res.writeHead(404, json);
			res.end("{}");
			return;
		}
		let body = "";
		req.on("data", (chunk) => {
			body += chunk;
		});
		req.on("end", () => {
			res.writeHead(200, json);
			res.end(
				JSON.stringify({
					body,
					contentType: req.headers["content-type"] ?? null,
					auth: req.headers.authorization ?? null,
				}),
			);
		});
	});
	await new Promise<void>((resolve) =>
		server.listen(0, "127.0.0.1", () => resolve()),
	);
	base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
	server.closeAllConnections();
	server.close();
});

describe("credentials", () => {
	it("keeps query secrets out of ApiError", async () => {
		const err = (await rejection(
			createClient({ baseUrl: base }).get("/fail", {
				query: { api_key: "SECRET" },
			}),
		)) as core.ApiError;
		expect(err.url).toBe(`${base}/fail`);
		expect(JSON.stringify(err)).not.toContain("SECRET");
	});

	it("refuses to send a request to another origin", async () => {
		let calls = 0;
		const client = mockClient(
			async () => {
				calls++;
				return jsonResponse({});
			},
			{ plugins: [createAuthPlugin("token")] },
		);
		const err = await rejection(client.get("https://evil.test/x?key=SECRET"));
		expect(String(err)).toContain("https://evil.test");
		expect(String(err)).not.toContain("SECRET");
		expect(calls).toBe(0);
	});
});

describe("timeouts and aborts", () => {
	it("times out while the body is stalled", async () => {
		const client = createClient({ baseUrl: base, timeoutMs: 100 });
		expect(core.isTimeoutError(await rejection(client.get("/stall")))).toBe(
			true,
		);
	});

	it("aborts while the body is stalled", async () => {
		const controller = new AbortController();
		setTimeout(() => controller.abort(new Error("cancelled")), 50);
		const err = await rejection(
			createClient({ baseUrl: base }).get("/stall", {
				signal: controller.signal,
			}),
		);
		expect(String(err)).toContain("cancelled");
	});

	it("times out a custom transport that ignores the timeout", async () => {
		const client = mockClient(() => new Promise(() => {}), { timeoutMs: 30 });
		expect(core.isTimeoutError(await rejection(client.get("/")))).toBe(true);
	});
});

describe("retries", () => {
	it("waits exactly Retry-After without multiplying it", async () => {
		const times: number[] = [];
		const client = mockClient(
			async () => {
				times.push(Date.now());
				return jsonResponse({}, 429, { "retry-after": "0.1" });
			},
			{ retry: { ...fast, maxAttempts: 4 } },
		);
		await rejection(client.get("/"));
		const lastGap = (times[3] ?? 0) - (times[2] ?? 0);
		expect(times).toHaveLength(4);
		expect(lastGap).toBeGreaterThanOrEqual(90);
		expect(lastGap).toBeLessThan(250);
	});

	it("honours Retry-After on 503", async () => {
		const times: number[] = [];
		const client = mockClient(
			async () => {
				times.push(Date.now());
				return jsonResponse({}, 503, { "retry-after": "0.1" });
			},
			{ retry: { ...fast, maxAttempts: 2 } },
		);
		await rejection(client.get("/"));
		expect((times[1] ?? 0) - (times[0] ?? 0)).toBeGreaterThanOrEqual(90);
	});

	it("fails instead of retrying at once when Retry-After is huge", async () => {
		let calls = 0;
		const client = mockClient(
			async () => {
				calls++;
				return jsonResponse({}, 429, { "retry-after": "9999999" });
			},
			{ retry: fast },
		);
		expect(core.isRateLimitError(await rejection(client.get("/")))).toBe(true);
		expect(calls).toBe(1);
	});

	it("retries an error response whose JSON body is broken", async () => {
		let calls = 0;
		const client = mockClient(
			async () => {
				calls++;
				return new Response("<html>bad gateway", {
					status: 502,
					headers: { "content-type": "application/json" },
				});
			},
			{ retry: fast },
		);
		const err = (await rejection(client.get("/"))) as core.ApiError;
		expect(calls).toBe(3);
		expect(err.status).toBe(502);
		expect(err.responseBody).toBe("<html>bad gateway");
	});

	it("retries a GET whose connection drops mid-body", async () => {
		dropped = 0;
		const client = createClient({ baseUrl: base, retry: fast });
		expect(await client.get<{ ok: boolean }>("/drop")).toEqual({ ok: true });
	});

	it("does not resend a POST after a 500 or a network error", async () => {
		let calls = 0;
		const failing = mockClient(
			async () => {
				calls++;
				if (calls === 1) return jsonResponse({}, 500);
				throw new Error("socket closed");
			},
			{ retry: fast },
		);
		await rejection(failing.post("/orders", {}));
		expect(calls).toBe(1);
		await rejection(failing.post("/orders", {}));
		expect(calls).toBe(2);
	});

	it("createRetryPlugin() retries by default", async () => {
		let calls = 0;
		const client = mockClient(
			async () => {
				calls++;
				return jsonResponse({}, 503, { "retry-after": "0" });
			},
			{ plugins: [createRetryPlugin()] },
		);
		await rejection(client.get("/"));
		expect(calls).toBe(3);
	});
});

describe("requests", () => {
	it("sends no content-type without a body", async () => {
		const result = await createClient({ baseUrl: base }).get<{
			contentType: string | null;
		}>("/echo");
		expect(result.contentType).toBeNull();
	});

	it("rejects a baseUrl containing a query", () => {
		expect(() => createClient({ baseUrl: "https://a.test/v1?k=1" })).toThrow(
			"baseUrl",
		);
	});

	it("disposes every plugin when one throws", async () => {
		let disposed = false;
		const client = mockClient(async () => jsonResponse({}), {
			plugins: [
				{
					name: "a",
					dispose() {
						disposed = true;
					},
				},
				{
					name: "b",
					dispose() {
						throw new Error("x");
					},
				},
			],
		});
		await rejection(client.dispose());
		expect(disposed).toBe(true);
	});
});

describe("cache", () => {
	it("never serves one user's response to another", async () => {
		const client = mockClient(
			async (ctx) => jsonResponse({ user: ctx.headers.authorization }),
			{ plugins: [createCachePlugin()] },
		);
		await client.get("/me", { headers: { authorization: "alice" } });
		expect(
			await client.get<{ user: string }>("/me", {
				headers: { authorization: "bob" },
			}),
		).toEqual({ user: "bob" });
	});

	it("never serves one user's response to another through the auth plugin", async () => {
		let token = "alice";
		const client = mockClient(
			async (ctx) => jsonResponse({ user: ctx.headers.authorization }),
			{ plugins: [createCachePlugin(), createAuthPlugin(() => token)] },
		);
		await client.get("/me");
		token = "bob";
		expect(await client.get<{ user: string }>("/me")).toEqual({
			user: "Bearer bob",
		});
	});

	it("does not let callers change cached data", async () => {
		const client = mockClient(async () => jsonResponse({ n: 1 }), {
			plugins: [createCachePlugin()],
		});
		for (let i = 0; i < 3; i++) {
			const value = await client.get<{ n: number }>("/x");
			expect(value.n).toBe(1);
			value.n = 999;
		}
	});

	it("separates URLSearchParams bodies", async () => {
		const client = mockClient(
			async (ctx) => jsonResponse({ got: String(ctx.body) }),
			{ plugins: [createCachePlugin({ methods: ["POST"] })] },
		);
		await client.post("/s", new URLSearchParams("q=a"));
		expect(
			await client.post<{ got: string }>("/s", new URLSearchParams("q=b")),
		).toEqual({ got: "q=b" });
	});

	it("separates response types", async () => {
		const client = mockClient(async () => jsonResponse({ a: 1 }), {
			plugins: [createCachePlugin()],
		});
		await client.get("/x");
		expect(await client.get<string>("/x", { responseType: "text" })).toBe(
			'{"a":1}',
		);
	});

	it("caches GraphQL when a cacheKey is given", async () => {
		let calls = 0;
		const client = mockClient(
			async () => {
				calls++;
				return jsonResponse({ data: { a: 1 } });
			},
			{ plugins: [createCachePlugin()] },
		);
		await client.graphql("/g", { query: "{a}", cacheKey: "k" });
		await client.graphql("/g", { query: "{a}", cacheKey: "k" });
		expect(calls).toBe(1);
	});

	it("does not cache GraphQL errors", async () => {
		let calls = 0;
		const client = mockClient(
			async () => {
				calls++;
				return jsonResponse(
					calls === 1
						? { errors: [{ message: "temporary" }] }
						: { data: { a: 1 } },
				);
			},
			{ plugins: [createCachePlugin({ methods: ["POST"] })] },
		);
		await rejection(client.graphql("/g", { query: "{a}" }));
		expect(await client.graphql<{ a: number }>("/g", { query: "{a}" })).toEqual(
			{ a: 1 },
		);
	});

	it("treats null from a store as a miss", async () => {
		const client = mockClient(async () => jsonResponse({ a: 1 }), {
			plugins: [
				createCachePlugin({
					store: { get: async () => null, set() {}, delete() {}, clear() {} },
				}),
			],
		});
		expect(await client.get<{ a: number }>("/x")).toEqual({ a: 1 });
	});

	it("uses the network when the store is down", async () => {
		const down = () => {
			throw new Error("redis down");
		};
		const client = mockClient(async () => jsonResponse({ a: 1 }), {
			plugins: [
				createCachePlugin({
					store: { get: down, set: down, delete() {}, clear() {} },
				}),
			],
		});
		expect(await client.get<{ a: number }>("/x")).toEqual({ a: 1 });
	});

	it("shares identical in-flight requests", async () => {
		let calls = 0;
		const client = mockClient(
			async () => {
				calls++;
				await tick(20);
				return jsonResponse({ n: 1 });
			},
			{ plugins: [createCachePlugin()] },
		);
		const results = await Promise.all(
			Array.from({ length: 10 }, () => client.get<{ n: number }>("/x")),
		);
		expect(calls).toBe(1);
		expect(results.every((result) => result.n === 1)).toBe(true);
	});

	it("does not make cache hits wait for the rate limiter", async () => {
		const client = mockClient(async () => jsonResponse({}), {
			plugins: [createRateLimitPlugin({ minTimeMs: 300 }), createCachePlugin()],
		});
		await client.get("/x");
		const start = Date.now();
		await client.get("/x");
		await client.get("/x");
		expect(Date.now() - start).toBeLessThan(200);
	});
});

describe("rate limiting", () => {
	it("supports two limiters without deadlocking", async () => {
		const client = mockClient(async () => jsonResponse({ ok: true }), {
			plugins: [
				createRateLimitPlugin({ maxConcurrent: 1 }),
				createRateLimitPlugin({ minTimeMs: 1 }),
			],
		});
		await client.get("/1");
		const second = await Promise.race([
			client.get<{ ok: boolean }>("/2"),
			tick(500).then(() => "deadlock"),
		]);
		expect(second).toEqual({ ok: true });
	});

	it("does not send more requests than the server says remain", async () => {
		let calls = 0;
		const client = mockClient(
			async () => {
				calls++;
				await tick(20);
				return jsonResponse({}, 200, {
					"x-ratelimit-remaining": "1",
					"x-ratelimit-reset": String(Date.now() / 1000 + 30),
				});
			},
			{ plugins: [createHeaderRateLimitPlugin()] },
		);
		await client.get("/");
		calls = 0;
		const controller = new AbortController();
		const burst = Promise.allSettled(
			Array.from({ length: 10 }, () =>
				client.get("/", { signal: controller.signal }),
			),
		);
		await tick(100);
		expect(calls).toBe(1);
		controller.abort();
		await burst;
	});
});

describe("GraphQL", () => {
	it("keeps the error type and status on a 4xx", async () => {
		const client = mockClient(async () =>
			jsonResponse({ errors: [{ message: "Not Found." }], data: null }, 404),
		);
		const err = await rejection(client.graphql("/g", { query: "{a}" }));
		expect(core.isGraphQLRequestError(err)).toBe(true);
		expect((err as core.ApiError).status).toBe(404);
	});

	it("rejects an envelope with neither data nor errors", async () => {
		const client = mockClient(async () => jsonResponse({ message: "hi" }));
		const err = await rejection(client.graphql("/g", { query: "{a}" }));
		expect(String(err)).toContain("Invalid GraphQL response envelope");
	});

	it("ignores fragment text inside comments", () => {
		const source = `# fragment A on B
query { x { y } }
fragment A on B { z }`;
		expect(gql([source] as unknown as TemplateStringsArray)).toBe(source);
	});

	it("does not stop at braces inside strings", () => {
		expect(() =>
			core.dedupeGraphQLFragmentDefinitions(
				'fragment A on B { f(s:"}") g } fragment A on B { f(s:"}") h }',
			),
		).toThrow("Conflicting");
	});
});
