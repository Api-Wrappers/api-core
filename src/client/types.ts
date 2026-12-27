import type { RequestContext } from "../context/RequestContext";
import type { ResponseContext } from "../context/ResponseContext";
import type { ApiPlugin } from "../plugin/types";
import type { FetchLike, Transport } from "../transport/types";
import type { HeaderInput, HttpMethod, QueryParams } from "../types/common";
import type { LoggerInterface } from "../types/logger";
import type { StandardSchema } from "../types/standardSchema";

/**
 * How a response body is read. `"auto"` parses JSON content types and returns
 * text for the rest. `"stream"` returns the unread `ReadableStream`.
 */
export type ResponseType =
	| "auto"
	| "json"
	| "text"
	| "arrayBuffer"
	| "blob"
	| "stream";

/** Retry settings that can be changed for a single request. */
export interface RetryOverrides {
	/** Maximum total attempts, including the first. */
	maxAttempts?: number;
	/** Base delay in ms, doubled after each attempt. Defaults to `500`. */
	delayMs?: number;
	/**
	 * Multiplies the backoff by a random value in `[0.5, 1)` so parallel clients
	 * do not retry together. Defaults to `true`.
	 */
	jitter?: boolean;
	/** Status codes that trigger a retry. Defaults to `[429, 500, 502, 503, 504]`. */
	retriableStatusCodes?: readonly number[];
	/**
	 * Longest `Retry-After` to wait for, in ms. A longer one fails straight away
	 * with the response's own error. Defaults to `60_000`.
	 */
	maxRetryAfterMs?: number;
}

/**
 * Retry behaviour for a client. Only requests that are safe to repeat are
 * retried: see {@link RequestOptions.idempotent}.
 */
export interface RetryConfig extends RetryOverrides {
	maxAttempts: number;
}

/** Per-request settings read by {@link createCachePlugin}. */
export interface CacheRequestOptions {
	/** Skip the stored entry, then store the new response. */
	reload?: boolean;
	/** Overrides the plugin's `ttlMs`. */
	ttlMs?: number;
	/** Overrides the plugin's `staleWhileRevalidateMs`. */
	staleWhileRevalidateMs?: number;
}

/** Per-request options accepted by {@link BaseHttpClient.request}. */
export interface RequestOptions {
	/** HTTP method. Defaults to `"GET"`. */
	method?: HttpMethod;
	/** Headers merged over `ClientConfig.defaultHeaders`. */
	headers?: HeaderInput;
	/**
	 * Request body. Objects and arrays are sent as JSON; forms, buffers, blobs
	 * and streams are sent as they are. Ignored for GET and HEAD.
	 */
	body?: unknown;
	/**
	 * Query parameters. Nullish values are skipped and arrays become repeated
	 * parameters.
	 */
	query?: QueryParams;
	/** Cancels the request at any stage, including queueing and retry waits. */
	signal?: AbortSignal;
	/**
	 * Limit for each attempt in ms, covering the response body. Wins over
	 * {@link createTimeoutPlugin} and `ClientConfig.timeoutMs`.
	 */
	timeoutMs?: number;
	/**
	 * Limit for the whole call in ms: queueing, every attempt, and the waits
	 * between them. Overrides `ClientConfig.deadlineMs`.
	 */
	deadlineMs?: number;
	/**
	 * Whether repeating the request is safe, which decides if it may be retried.
	 * Defaults to `true` for every method except POST and PATCH. Set it on a POST
	 * that only reads, or one carrying an idempotency key.
	 */
	idempotent?: boolean;
	/**
	 * Exact cache key for {@link createCachePlugin}. Opts any method into caching.
	 * The key is used as given, so include the user when the response is private.
	 */
	cacheKey?: string;
	/** Cache settings for this request, or `false` to leave the cache out. */
	cache?: false | CacheRequestOptions;
	/** Labels for cache invalidation, metrics, or plugin conditions. */
	tags?: string[];
	/** How to read a successful body. Defaults to `"auto"`. */
	responseType?: ResponseType;
	/** How to read an error body. Defaults to `"auto"`. */
	errorResponseType?: Exclude<ResponseType, "stream">;
	/**
	 * Decides whether a response is a failure, for APIs that report errors in a
	 * successful response. Return an error to throw it. `ctx.error` holds the
	 * default error for non-2xx responses, kept when this returns nothing.
	 */
	detectError?: (ctx: ResponseContext) => Error | undefined;
}

/**
 * Kept apart from {@link RequestOptions} so wrappers can pass those through
 * without knowing the response type.
 */
export interface SchemaOptions<T> {
	/**
	 * Validates the final data with any Standard Schema library and sets the
	 * return type. Throws {@link ValidationError} when it does not match.
	 */
	schema?: StandardSchema<T>;
}

export interface ApiResponse<T = unknown> {
	data: T;
	response: Response;
	request: RequestContext;
	meta: Record<string, unknown>;
}

/** Configuration passed to {@link BaseHttpClient} or {@link createClient}. */
export interface ClientConfig {
	/**
	 * URL prepended to every path. Must not contain a query string or fragment.
	 * @example "https://api.example.com/v1"
	 */
	baseUrl: string;
	/**
	 * Other origins that absolute request URLs may point to. Requests elsewhere
	 * throw, because they would carry this client's headers and credentials.
	 * @example ["https://uploads.example.com"]
	 */
	allowedOrigins?: readonly string[];
	/** Headers sent with every request. Per-request `headers` win. */
	defaultHeaders?: HeaderInput;
	/** Plugins registered for the lifetime of this client. */
	plugins?: ApiPlugin[];
	/** Replaces the network layer. Wins over `fetch`. */
	transport?: Transport;
	/** Custom `fetch` used by the default transport. */
	fetch?: FetchLike;
	/** Default limit for each attempt in ms, covering the response body. */
	timeoutMs?: number;
	/** Default limit for a whole call in ms, retries and queueing included. */
	deadlineMs?: number;
	/** Retry policy. Without it requests are not retried. */
	retry?: RetryConfig;
	/** Logger for internal diagnostics and built-in plugins. Defaults to `console`. */
	logger?: LoggerInterface;
}
