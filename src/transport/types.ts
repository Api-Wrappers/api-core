import type { RequestContext } from "../context/RequestContext";

export type FetchLike = (
	input: string | URL | Request,
	init?: RequestInit,
) => Promise<Response>;

/**
 * Performs one network exchange. Pass `ctx.signal` on so timeouts and aborts
 * stop the work; the client stops waiting either way.
 */
export interface Transport {
	execute(ctx: RequestContext): Promise<Response>;
}
