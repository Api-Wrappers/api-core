import type {
	CacheRequestOptions,
	ResponseType,
	RetryOverrides,
} from "../client/types";
import type { HttpMethod, QueryParams } from "../types/common";
import type { ResponseContext } from "./ResponseContext";

export interface RequestContext {
	/** Path or URL as the caller passed it. */
	readonly path: string;
	/** Resolved URL, without `query`. */
	url: string;
	method: HttpMethod;
	headers: Record<string, string>;
	body?: unknown;
	query?: QueryParams;
	/** Aborts on the caller's signal or when `deadlineMs` runs out. */
	signal?: AbortSignal;
	/** Free-form values for sharing data between plugins. Reset on each attempt. */
	meta: Record<string, unknown>;
	/**
	 * Identity of this logical request. The same object is present on every
	 * context copy and every attempt, so a plugin can keep private state in a
	 * `WeakMap` keyed by it. Never replace it.
	 */
	readonly scope: object;
	cacheKey?: string;
	cache?: false | CacheRequestOptions;
	tags?: string[];
	/** Whether sending the request twice is safe. Unsafe requests are not retried. */
	idempotent: boolean;
	/** Retry settings applied on top of `ClientConfig.retry`. */
	retry?: RetryOverrides;
	/**
	 * Number of retry attempts still available after this one, counting down to
	 * `0` on the last. Set by the client.
	 */
	retryCount: number;
	/** Zero-based index of the current attempt (0 = first try). */
	attempt: number;
	/** Limit for one attempt, covering the response body. Enforced by the client. */
	timeoutMs?: number;
	responseType?: ResponseType;
	errorResponseType?: ResponseType;
	detectError?: (ctx: ResponseContext) => Error | undefined;
	/**
	 * Set during `beforeRequest` to answer without the network. Plugins in later
	 * phases are skipped for this request, so a cache hit never waits for a rate
	 * limiter.
	 */
	syntheticResponse?: Response;
	/** Parsed body for `syntheticResponse`. Without it the response is parsed. */
	syntheticBody?: { value: unknown };
}
