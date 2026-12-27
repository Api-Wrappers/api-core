import { describe, expect, it } from "bun:test";
import type { RequestContext } from "../context/RequestContext";
import {
	createFetchTransport,
	fetchTransport,
} from "../transport/fetchTransport";
import { requestContext } from "./support";

const makeCtx = (overrides: Partial<RequestContext> = {}) =>
	requestContext({
		method: "POST",
		headers: { "content-type": "application/json" },
		...overrides,
	});

describe("fetchTransport", () => {
	it("sends string bodies without JSON stringifying them", async () => {
		let captured: RequestInit | undefined;
		const transport = createFetchTransport(async (_url, init) => {
			captured = init;
			return new Response("{}");
		});

		await transport.execute(
			makeCtx({
				headers: { "content-type": "text/plain" },
				body: "fields name;",
			}),
		);

		expect(captured?.body).toBe("fields name;");
	});

	it("serializes object bodies as JSON", async () => {
		let captured: RequestInit | undefined;
		const transport = createFetchTransport(async (_url, init) => {
			captured = init;
			return new Response("{}");
		});

		await transport.execute(
			makeCtx({ body: { query: "query { Viewer { id } }" } }),
		);

		expect(captured?.body).toBe('{"query":"query { Viewer { id } }"}');
	});

	it("detects structured JSON content types case-insensitively", async () => {
		let captured: RequestInit | undefined;
		const transport = createFetchTransport(async (_url, init) => {
			captured = init;
			return new Response("{}");
		});

		await transport.execute(
			makeCtx({
				headers: { "content-type": "Application/Problem+JSON" },
				body: new Date("2020-01-01T00:00:00.000Z"),
			}),
		);

		expect(captured?.body).toBe('"2020-01-01T00:00:00.000Z"');
	});

	it("resolves the default global fetch at execution time", async () => {
		const originalFetch = globalThis.fetch;
		let called = false;

		try {
			globalThis.fetch = (async () => {
				called = true;
				return new Response("{}");
			}) as unknown as typeof fetch;

			await fetchTransport.execute(makeCtx({ body: undefined, method: "GET" }));

			expect(called).toBe(true);
		} finally {
			globalThis.fetch = originalFetch;
		}
	});

	it("strips a JSON content type for multipart bodies", async () => {
		let captured: RequestInit | undefined;
		const transport = createFetchTransport(async (_url, init) => {
			captured = init;
			return new Response("{}");
		});

		const form = new FormData();
		form.append("file", "contents");

		await transport.execute(makeCtx({ body: form }));

		expect(captured?.body).toBe(form);
		expect(captured?.headers).toEqual({});
	});

	it("strips a JSON content type for URL-encoded bodies", async () => {
		let captured: RequestInit | undefined;
		const transport = createFetchTransport(async (_url, init) => {
			captured = init;
			return new Response("{}");
		});

		const params = new URLSearchParams({ query: "name" });

		await transport.execute(makeCtx({ body: params }));

		expect(captured?.body).toBe(params);
		expect(captured?.headers).toEqual({});
	});

	it("keeps a non-JSON content type for multipart bodies", async () => {
		let captured: RequestInit | undefined;
		const transport = createFetchTransport(async (_url, init) => {
			captured = init;
			return new Response("{}");
		});

		const form = new FormData();
		form.append("file", "contents");

		await transport.execute(
			makeCtx({
				headers: { "content-type": "multipart/form-data; boundary=custom" },
				body: form,
			}),
		);

		expect(captured?.headers).toEqual({
			"content-type": "multipart/form-data; boundary=custom",
		});
	});

	it("passes the context signal to fetch", async () => {
		let captured: RequestInit | undefined;
		const transport = createFetchTransport(async (_url, init) => {
			captured = init;
			return new Response("{}");
		});
		const { signal } = new AbortController();

		await transport.execute(makeCtx({ signal }));

		expect(captured?.signal).toBe(signal);
	});

	it("marks streamed uploads as half duplex, which Node requires", async () => {
		let captured: (RequestInit & { duplex?: string }) | undefined;
		const transport = createFetchTransport(async (_url, init) => {
			captured = init;
			return new Response("{}");
		});

		await transport.execute(makeCtx({ body: new ReadableStream() }));

		expect(captured?.duplex).toBe("half");
	});
});
