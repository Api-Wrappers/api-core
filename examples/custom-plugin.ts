/** A plugin that measures requests, tried out without the network. */
import { type ApiPlugin, createClient } from "@api-wrappers/api-core";
import {
	createMockTransport,
	jsonResponse,
} from "@api-wrappers/api-core/testing";

function createTimingPlugin(
	report: (route: string, attempts: number, ms: number) => void,
): ApiPlugin {
	const started = new WeakMap<object, number>();
	return {
		name: "timing",
		phase: "observe",
		beforeRequest(ctx) {
			if (ctx.attempt === 0) started.set(ctx.scope, performance.now());
		},
		onFinish(ctx) {
			const start = started.get(ctx.scope);
			if (start === undefined) return;
			report(
				`${ctx.method} ${ctx.path}`,
				ctx.attempt + 1,
				performance.now() - start,
			);
		},
	};
}

const client = createClient({
	baseUrl: "https://api.example.com",
	retry: { maxAttempts: 3, delayMs: 50 },
	transport: createMockTransport([
		jsonResponse({}, { status: 503 }),
		jsonResponse({ id: 1, name: "Ada" }),
	]),
	plugins: [
		createTimingPlugin((route, attempts, ms) => {
			console.log(`${route}: ${attempts} attempts, ${Math.round(ms)} ms`);
		}),
	],
});

console.log(await client.get("/users/1"));
