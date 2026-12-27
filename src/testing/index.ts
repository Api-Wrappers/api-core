/** @module @api-wrappers/api-core/testing */

import type { RequestContext } from "../context/RequestContext";
import type { Transport } from "../transport/types";
import type { MaybePromise } from "../types/common";

export type MockHandler = (request: RequestContext) => MaybePromise<Response>;

/** A response, an error to reject with, or a function producing a response. */
export type MockReply = Response | Error | MockHandler;

export interface MockTransport extends Transport {
	/** Every request sent so far, oldest first. */
	readonly requests: readonly RequestContext[];
}

/**
 * A transport that answers without the network. A function answers every
 * request; a list is used up in order and throws when it runs out.
 *
 * @example
 * ```ts
 * const transport = createMockTransport([
 *   new Response(null, { status: 503 }),
 *   jsonResponse({ id: 1 }),
 * ]);
 * const client = createClient({ baseUrl: "https://api.test", transport });
 * ```
 */
export function createMockTransport(
	replies: readonly MockReply[] | MockHandler,
): MockTransport {
	const requests: RequestContext[] = [];
	return {
		requests,
		async execute(ctx) {
			const index = requests.push(ctx) - 1;
			const reply = typeof replies === "function" ? replies : replies[index];
			if (reply === undefined) {
				throw new Error(
					`Mock transport got request ${index + 1} (${ctx.method} ${ctx.url}) but has ${replies.length} replies`,
				);
			}
			if (reply instanceof Error) throw reply;
			return typeof reply === "function" ? reply(ctx) : reply;
		},
	};
}

/** A JSON response for use with {@link createMockTransport}. */
export function jsonResponse(body: unknown, init?: ResponseInit): Response {
	return Response.json(body, init);
}
