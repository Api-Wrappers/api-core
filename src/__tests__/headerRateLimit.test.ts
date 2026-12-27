import { describe, expect, it } from "bun:test";
import type { ResponseContext } from "../context/ResponseContext";
import { createHeaderRateLimitPlugin } from "../plugins/headerRateLimit/headerRateLimitPlugin";
import { requestContext } from "./support";

const request = requestContext({ method: "POST" });

function response(headers: HeadersInit): ResponseContext {
	return {
		request,
		response: new Response(null, { status: 200, headers }),
		meta: {},
	};
}

describe("createHeaderRateLimitPlugin", () => {
	it("waits until a server-reported reset after the budget is exhausted", async () => {
		let currentTime = 1_000;
		const waits: number[] = [];
		const plugin = createHeaderRateLimitPlugin({
			now: () => currentTime,
			wait: async (ms) => {
				waits.push(ms);
				currentTime += ms;
			},
		});

		await plugin.afterResponse?.(
			response({
				"x-ratelimit-limit": "90",
				"x-ratelimit-remaining": "0",
				"x-ratelimit-reset": "3",
			}),
		);
		await plugin.beforeRequest?.(request);

		expect(waits).toEqual([2_000]);
		// The window reset, and this request took one from the new budget.
		expect(plugin.getState()).toEqual({ limit: 90, remaining: 89 });
	});

	it("honours Retry-After independently of remaining headers", async () => {
		let currentTime = 10_000;
		const waits: number[] = [];
		const plugin = createHeaderRateLimitPlugin({
			now: () => currentTime,
			wait: async (ms) => {
				waits.push(ms);
				currentTime += ms;
			},
		});

		await plugin.afterResponse?.(response({ "retry-after": "5" }));
		expect(plugin.getState().blockedUntil).toBe(15_000);
		await plugin.beforeRequest?.(request);

		expect(waits).toEqual([5_000]);
	});
});
