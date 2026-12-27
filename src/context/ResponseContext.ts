import type { RequestContext } from "./RequestContext";

/**
 * The result of one attempt as it flows through the `afterResponse` chain,
 * which runs for failed responses too.
 */
export interface ResponseContext {
	/** The request context that produced this response. */
	request: RequestContext;
	/** The raw `Response`. Its body has already been read. */
	response: Response;
	/** Parsed body. A plugin may replace it to change what the caller receives. */
	parsedBody?: unknown;
	/**
	 * The error this response will be thrown as, or `undefined` for a success.
	 * Set it to fail the request, or clear it to recover. If a plugin replaces
	 * `response` or `parsedBody` and leaves this alone, it is worked out again.
	 */
	error?: unknown;
	/**
	 * Set to send the request once more without using up a retry, for example
	 * after refreshing credentials. Honoured once per request.
	 */
	resend?: boolean;
	/**
	 * Values returned to the caller as `ApiResponse.meta`. Prefix keys with the
	 * plugin name, e.g. `"cache.served"`.
	 */
	meta: Record<string, unknown>;
}
