import { createClient } from "../client/createClient";
import type { ClientConfig } from "../client/types";
import type { RequestContext } from "../context/RequestContext";

export const silentLogger = { info() {}, warn() {}, error() {} };

export function jsonResponse(
	body: unknown,
	status = 200,
	headers: Record<string, string> = {},
): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json", ...headers },
	});
}

/** Client whose network is the given handler. */
export function mockClient(
	execute: (ctx: RequestContext) => Promise<Response>,
	config: Partial<ClientConfig> = {},
) {
	return createClient({
		baseUrl: "https://api.test",
		transport: { execute },
		logger: silentLogger,
		...config,
	});
}

/** Settles to the rejection reason, failing if the promise resolves or hangs. */
export async function rejection(
	promise: Promise<unknown>,
	withinMs = 1_000,
): Promise<unknown> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const hung = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error(`still pending after ${withinMs}ms`)),
			withinMs,
		);
	});
	const settled = promise.then(
		() => ({ rejected: false, reason: undefined }),
		(reason: unknown) => ({ rejected: true, reason }),
	);
	try {
		const result = await Promise.race([settled, hung]);
		if (!result.rejected) throw new Error("expected a rejection");
		return result.reason;
	} finally {
		clearTimeout(timer);
	}
}

export const tick = (ms: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, ms));

export function requestContext(
	overrides: Partial<RequestContext> = {},
): RequestContext {
	return {
		path: "/v1",
		url: "https://api.test/v1",
		method: "GET",
		headers: {},
		meta: {},
		scope: {},
		idempotent: true,
		retryCount: 0,
		attempt: 0,
		...overrides,
	};
}
