import { describe, expect, it } from "bun:test";
import { createClient } from "../client/createClient";
import { createMockTransport, jsonResponse } from "../testing";
import { rejection } from "./support";

const baseUrl = "https://api.test";

describe("createMockTransport", () => {
	it("answers from a list and records requests", async () => {
		const transport = createMockTransport([
			new Error("lost connection"),
			jsonResponse({}, { status: 503 }),
			(request) => jsonResponse({ url: request.url }),
		]);
		const client = createClient({
			baseUrl,
			transport,
			retry: { maxAttempts: 3, delayMs: 0 },
		});
		expect(await client.get<unknown>("/a")).toEqual({ url: `${baseUrl}/a` });
		expect(transport.requests.map(({ attempt }) => attempt)).toEqual([0, 1, 2]);
		expect(
			String(await rejection(client.get("/b", { idempotent: false }))),
		).toContain("has 3 replies");
	});

	it("answers every request from a function", async () => {
		const client = createClient({
			baseUrl,
			transport: createMockTransport(() => jsonResponse({ ok: true })),
		});
		expect(await client.get<unknown>("/")).toEqual({ ok: true });
		expect(await client.get<unknown>("/")).toEqual({ ok: true });
	});
});
