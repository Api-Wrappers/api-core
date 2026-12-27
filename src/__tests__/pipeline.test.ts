import { describe, expect, it } from "bun:test";
import * as core from "../index";
import type { StandardSchema } from "../types/standardSchema";
import { jsonResponse, mockClient, rejection, tick } from "./support";

const fast = { maxAttempts: 3, delayMs: 1, jitter: false };

describe("error classes", () => {
	const failWith = async (status: number) =>
		(await rejection(
			mockClient(async () => jsonResponse({ why: "x" }, status)).get(
				"/users/1?token=SECRET",
			),
		)) as core.ApiError;

	it("maps statuses to classes and names the request", async () => {
		expect(core.isAuthError(await failWith(401))).toBe(true);
		expect(core.isAuthError(await failWith(403))).toBe(true);
		expect(core.isNotFoundError(await failWith(404))).toBe(true);
		const err = await failWith(500);
		expect(err.message).toBe("GET /users/1 failed with status 500");
		expect(err.url).toBe("https://api.test/users/1");
	});

	it("leaves headers and body out of JSON", async () => {
		expect(JSON.parse(JSON.stringify(await failWith(500)))).toEqual({
			name: "ApiError",
			message: "GET /users/1 failed with status 500",
			status: 500,
			method: "GET",
			url: "https://api.test/users/1",
		});
	});

	it("removes user info from URLs", () => {
		const err = new core.ApiError("x", 500, undefined, undefined, {
			url: "https://user:pass@api.test/a#b",
		});
		expect(err.url).toBe("https://api.test/a");
	});

	it("recognises errors from another copy of api-core", () => {
		class ApiErrorFromOtherCopy extends Error {}
		const foreign = new ApiErrorFromOtherCopy();
		Object.defineProperty(
			foreign,
			Symbol.for("@api-wrappers/api-core/ApiError"),
			{ value: true },
		);
		expect(foreign instanceof core.ApiError).toBe(false);
		expect(core.isApiError(foreign)).toBe(true);
	});

	it("throws ParseError with the raw text for broken JSON", async () => {
		const client = mockClient(
			async () =>
				new Response("{oops", {
					headers: { "content-type": "application/json" },
				}),
		);
		for (const call of [
			client.get("/"),
			client.graphql("/", { query: "{a}" }),
		]) {
			const err = await rejection(call);
			expect(core.isParseError(err)).toBe(true);
			expect((err as core.ParseError).responseBody).toBe("{oops");
		}
	});

	it("unwraps nested plugin errors", () => {
		const cause = new Error("original");
		const wrapped = new core.PluginError(
			"a",
			"setup",
			new core.PluginError("b", "beforeRequest", cause),
		);
		expect(core.unwrapPluginError(wrapped)).toBe(cause);
		expect(core.unwrapPluginError(cause)).toBe(cause);
	});
});

describe("retry safety", () => {
	const count = async (
		send: (client: core.BaseHttpClient) => Promise<unknown>,
	) => {
		let calls = 0;
		const client = mockClient(
			async () => {
				calls++;
				return jsonResponse({}, 503);
			},
			{ retry: fast },
		);
		await rejection(send(client));
		return calls;
	};

	it("retries only what is safe to repeat", async () => {
		expect(await count((c) => c.get("/"))).toBe(3);
		expect(await count((c) => c.put("/", {}))).toBe(3);
		expect(await count((c) => c.delete("/"))).toBe(3);
		expect(await count((c) => c.post("/", {}))).toBe(1);
		expect(await count((c) => c.patch("/", {}))).toBe(1);
		expect(await count((c) => c.post("/", {}, { idempotent: true }))).toBe(3);
		expect(await count((c) => c.get("/", { idempotent: false }))).toBe(1);
	});

	it("never resends a stream body", async () => {
		const body = new ReadableStream();
		expect(await count((c) => c.put("/", body))).toBe(1);
	});

	it("retries GraphQL queries but not mutations", async () => {
		const run = (query: string, options = {}) =>
			count((c) => c.graphql("/", { query, ...options }));
		expect(await run("{ a }")).toBe(3);
		expect(await run("query A { a }")).toBe(3);
		expect(await run("mutation A { a }")).toBe(1);
		expect(await run("# query\nmutation A { a }")).toBe(1);
		expect(await run("mutation A { a }", { idempotent: true })).toBe(3);
		const both = "query A($x: I = {a: 1}) { a } mutation B { b }";
		expect(await run(both, { operationName: "A" })).toBe(3);
		expect(await run(both, { operationName: "B" })).toBe(1);
		expect(await run("fragment F on T { a } mutation B { b }")).toBe(1);
	});

	it("rejects invalid settings up front", () => {
		const make = (config: Partial<core.ClientConfig>) => () =>
			mockClient(async () => jsonResponse({}), config);
		expect(make({ timeoutMs: 0 })).toThrow("timeoutMs");
		expect(make({ timeoutMs: 2 ** 31 })).toThrow("timeoutMs");
		expect(make({ deadlineMs: Number.NaN })).toThrow("deadlineMs");
		expect(make({ retry: { maxAttempts: Number.NaN } })).toThrow("maxAttempts");
		expect(make({ retry: { ...fast, delayMs: -1 } })).toThrow("delayMs");
		expect(make({ retry: { ...fast, retriableStatusCodes: [5] } })).toThrow(
			"invalid status",
		);
	});
});

describe("deadline", () => {
	it("limits all attempts together", async () => {
		let calls = 0;
		const client = mockClient(
			() => {
				calls++;
				return new Promise(() => {});
			},
			{ retry: { ...fast, maxAttempts: 50 }, timeoutMs: 20, deadlineMs: 90 },
		);
		const start = Date.now();
		const err = await rejection(client.get("/"));
		expect(core.isTimeoutError(err)).toBe(true);
		expect(Date.now() - start).toBeLessThan(400);
		expect(calls).toBeGreaterThan(1);
		expect(calls).toBeLessThan(10);
	});

	it("covers time spent queueing for a rate limiter", async () => {
		const client = mockClient(async () => jsonResponse({}), {
			plugins: [core.createRateLimitPlugin({ minTimeMs: 5_000 })],
		});
		await client.get("/");
		const err = await rejection(client.get("/", { deadlineMs: 30 }));
		expect(core.isTimeoutError(err)).toBe(true);
	});

	it("reports the real error when the next wait would not fit", async () => {
		const client = mockClient(
			async () => jsonResponse({}, 429, { "retry-after": "30" }),
			{ retry: fast, deadlineMs: 500 },
		);
		const err = await rejection(client.get("/"), 200);
		expect((err as core.RateLimitError).retryAfterMs).toBe(30_000);
	});
});

describe("origins", () => {
	it("allows the base origin and listed origins", async () => {
		const urls: string[] = [];
		const client = mockClient(
			async (ctx) => {
				urls.push(ctx.url);
				return jsonResponse({});
			},
			{ allowedOrigins: ["https://uploads.test"] },
		);
		await client.get("https://api.test:443/next");
		await client.get("https://uploads.test/file");
		await rejection(client.get("https://api.test.evil.test/"));
		await rejection(client.get("http://api.test/"));
		await client.get("//evil.test/x");
		expect(urls).toEqual([
			"https://api.test:443/next",
			"https://uploads.test/file",
			"https://api.test/evil.test/x",
		]);
	});
});

describe("plugin lifecycle", () => {
	it("runs phases from the outside in and back out", async () => {
		const order: string[] = [];
		const plugin = (
			name: string,
			phase?: core.PluginPhase,
		): core.ApiPlugin => ({
			name,
			phase,
			beforeRequest: () => void order.push(name),
			afterResponse: () => void order.push(`/${name}`),
		});
		const client = mockClient(async () => jsonResponse({}), {
			plugins: [
				plugin("limit", "limit"),
				plugin("cache", "cache"),
				plugin("request"),
				plugin("auth", "auth"),
				plugin("observe", "observe"),
			],
		});
		await client.get("/");
		expect(order.join(" ")).toBe(
			"observe request auth cache limit /limit /cache /auth /request /observe",
		);
	});

	it("skips inner plugins when one answers without the network", async () => {
		const seen: string[] = [];
		const client = mockClient(async () => jsonResponse({}), {
			plugins: [
				{
					name: "offline",
					beforeRequest: (ctx) => ({
						...ctx,
						syntheticResponse: jsonResponse({ offline: true }),
					}),
				},
				{
					name: "inner",
					phase: "limit",
					beforeRequest: () => void seen.push("before"),
					afterResponse: () => void seen.push("after"),
				},
			],
		});
		expect(await client.get<unknown>("/")).toEqual({ offline: true });
		expect(seen).toEqual([]);
	});

	it("reports each retry once and the final error once", async () => {
		const events: string[] = [];
		const spy: core.ApiPlugin = {
			name: "spy",
			onRetry: ({ attempt }) => void events.push(`retry ${attempt}`),
			onError: (error) => void events.push(`error ${String(error)}`),
			onFinish: () => void events.push("finish"),
		};
		let calls = 0;
		const client = mockClient(
			async () => {
				calls++;
				if (calls === 1) throw new Error("socket");
				return jsonResponse({}, 503);
			},
			{ retry: fast, plugins: [spy] },
		);
		await rejection(client.get("/"));
		expect(events).toEqual([
			"retry 0",
			"retry 1",
			"error ApiError: GET / failed with status 503",
			"finish",
		]);
	});

	it("sets up plugins added later, and retries only failed setups", async () => {
		const setups: string[] = [];
		let fail = true;
		const client = mockClient(async () => jsonResponse({}), {
			plugins: [
				{ name: "ok", setup: () => void setups.push("ok") },
				{
					name: "flaky",
					setup() {
						if (fail) throw new Error("not yet");
						setups.push("flaky");
					},
				},
			],
		});
		await rejection(client.get("/"));
		fail = false;
		await client.get("/");
		client.use({ name: "late", setup: () => void setups.push("late") });
		await client.get("/");
		expect(setups).toEqual(["ok", "flaky", "late"]);
	});

	it("reports every failed dispose", async () => {
		const bad = (name: string): core.ApiPlugin => ({
			name,
			dispose() {
				throw new Error(name);
			},
		});
		const client = mockClient(async () => jsonResponse({}), {
			plugins: [bad("a"), bad("b")],
		});
		const err = await rejection(client.dispose());
		expect((err as AggregateError).errors).toHaveLength(2);
	});
});

describe("auth refresh", () => {
	const server = () => {
		let valid = "new";
		let token = "old";
		let refreshes = 0;
		let calls = 0;
		return {
			stats: () => ({ calls, refreshes }),
			revokeAll() {
				valid = "none";
			},
			client: (config: Partial<core.ClientConfig> = {}) =>
				mockClient(
					async (ctx) => {
						calls++;
						await tick(5);
						return ctx.headers.authorization === `Bearer ${valid}`
							? jsonResponse({ ok: true })
							: jsonResponse({}, 401);
					},
					{
						...config,
						plugins: [
							...(config.plugins ?? []),
							core.createAuthPlugin({
								getToken: () => token,
								async onUnauthorized(rejected) {
									expect(rejected).toBe("old");
									refreshes++;
									await tick(5);
									token = "new";
								},
							}),
						],
					},
				),
		};
	};

	it("refreshes once for many failed requests and resends each, POST included", async () => {
		const { client, stats } = server();
		const api = client();
		const results = await Promise.all([
			api.get("/a"),
			api.get("/b"),
			api.post("/c", {}),
		]);
		expect(results).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
		expect(stats()).toEqual({ calls: 6, refreshes: 1 });
	});

	it("gives up after one resend", async () => {
		const { client, stats, revokeAll } = server();
		revokeAll();
		const err = await rejection(client({ retry: fast }).get("/"));
		expect(core.isAuthError(err)).toBe(true);
		expect(stats()).toEqual({ calls: 2, refreshes: 1 });
	});

	it("works together with the cache", async () => {
		const { client, stats } = server();
		const api = client({ plugins: [core.createCachePlugin()] });
		await api.get("/a");
		await api.get("/a");
		expect(stats()).toEqual({ calls: 2, refreshes: 1 });
	});

	it("passes on a failed refresh and tries again next time", async () => {
		let attempts = 0;
		const client = mockClient(async () => jsonResponse({}, 401), {
			plugins: [
				core.createAuthPlugin({
					getToken: () => "t",
					onUnauthorized() {
						attempts++;
						throw new Error("refresh failed");
					},
				}),
			],
		});
		const err = await rejection(client.get("/"));
		expect(String(core.unwrapPluginError(err))).toContain("refresh failed");
		await rejection(client.get("/"));
		expect(attempts).toBe(2);
	});
});

describe("response handling", () => {
	it("detectError fails a 200 and can use the default error", async () => {
		const client = mockClient(async () => jsonResponse({ success: false }));
		const err = await rejection(
			client.get("/", { detectError: () => new Error("nope") }),
		);
		expect(String(err)).toBe("Error: nope");
	});

	it("lets a plugin recover a failed response", async () => {
		const client = mockClient(async () => jsonResponse({}, 404), {
			plugins: [
				{
					name: "optional",
					afterResponse: (ctx) => ({
						...ctx,
						error: undefined,
						parsedBody: null,
					}),
				},
			],
		});
		expect(await client.get<null>("/")).toBeNull();
	});

	const numberSchema: StandardSchema<{ n: number }> = {
		"~standard": {
			version: 1,
			vendor: "test",
			validate: (value) =>
				typeof (value as { n: unknown }).n === "number"
					? { value: { n: (value as { n: number }).n + 1 } }
					: { issues: [{ message: "n must be a number", path: ["n"] }] },
		},
	};

	it("validates with a Standard Schema and infers the type", async () => {
		const good = mockClient(async () => jsonResponse({ n: 1 }));
		const result = await good.get("/", { schema: numberSchema });
		const n: number = result.n;
		expect(n).toBe(2);

		const bad = mockClient(async () => jsonResponse({ n: "1" }));
		const err = await rejection(bad.get("/", { schema: numberSchema }));
		expect(core.isValidationError(err)).toBe(true);
		expect((err as core.ValidationError).issues[0]?.path).toEqual(["n"]);
	});

	it("lets a wrapper pass untyped options through to a typed call", async () => {
		class Wrapper extends core.BaseHttpClient {
			user(options?: core.RequestOptions): Promise<{ id: number }> {
				return this.post("/user", {}, options);
			}
		}
		const wrapper = new Wrapper({
			baseUrl: "https://api.test",
			transport: { execute: async () => jsonResponse({ id: 1 }) },
		});
		expect((await wrapper.user({ timeoutMs: 100 })).id).toBe(1);
	});

	it("head returns the headers", async () => {
		const client = mockClient(
			async () => new Response(null, { headers: { etag: "abc" } }),
		);
		expect((await client.head("/")).get("etag")).toBe("abc");
	});

	it("streams a body that outlives the timeout but not the caller's abort", async () => {
		const encoder = new TextEncoder();
		const controller = new AbortController();
		const client = mockClient(
			async () =>
				new Response(
					new ReadableStream({
						async start(stream) {
							stream.enqueue(encoder.encode("one"));
							await tick(60);
							stream.enqueue(encoder.encode("two"));
						},
					}),
				),
			{ timeoutMs: 20 },
		);
		const body = await client.get<ReadableStream<Uint8Array>>("/", {
			responseType: "stream",
			signal: controller.signal,
		});
		const reader = body.getReader();
		const read = async () =>
			new TextDecoder().decode((await reader.read()).value);
		expect(await read()).toBe("one");
		expect(await read()).toBe("two");
		const pending = rejection(reader.read());
		controller.abort(new Error("stop"));
		expect(String(await pending)).toContain("stop");
	});
});

describe("Retry-After parsing", () => {
	it("supports HTTP dates end to end", async () => {
		const at = new Date(Date.now() + 5_000).toUTCString();
		const client = mockClient(async () =>
			jsonResponse({}, 429, { "retry-after": at }),
		);
		const err = (await rejection(client.get("/"))) as core.RateLimitError;
		expect(err.retryAfterMs).toBeGreaterThan(3_000);
		expect(err.retryAfterMs).toBeLessThanOrEqual(5_000);
	});
});

describe("paginate", () => {
	const make = (maxItems?: number) => {
		const fetched: number[] = [];
		const pages = [[1, 2], [3, 4], [5]];
		return {
			fetched,
			list: core.paginate({
				start: 0,
				maxItems,
				fetchPage: async (cursor) => {
					fetched.push(cursor);
					return pages[cursor] ?? [];
				},
				getItems: (page) => page,
				getNext: (_page, cursor) =>
					cursor + 1 < pages.length ? cursor + 1 : undefined,
			}),
		};
	};

	it("yields items, pages, and arrays", async () => {
		expect(await make().list.all()).toEqual([1, 2, 3, 4, 5]);
		expect(await Array.fromAsync(make().list.pages())).toEqual([
			[1, 2],
			[3, 4],
			[5],
		]);
	});

	it("fetches no more pages than it needs", async () => {
		const limited = make(2);
		expect(await limited.list.all()).toEqual([1, 2]);
		expect(limited.fetched).toEqual([0]);

		const stopped = make();
		for await (const item of stopped.list) if (item === 3) break;
		expect(stopped.fetched).toEqual([0, 1]);
	});
});
