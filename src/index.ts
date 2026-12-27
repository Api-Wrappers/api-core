/**
 * @module @api-wrappers/api-core
 *
 * Shared HTTP client runtime for the `api-wrappers` organisation.
 *
 * ## Quick start
 * ```ts
 * import { createClient, createLoggerPlugin, createCachePlugin } from "@api-wrappers/api-core";
 *
 * const client = createClient({
 *   baseUrl: "https://api.example.com/v1",
 *   plugins: [createLoggerPlugin(), createCachePlugin({ ttlMs: 60_000 })],
 *   retry: { maxAttempts: 3, delayMs: 300 },
 * });
 *
 * const data = await client.get<MyType>("/endpoint");
 * ```
 *
 * ## GraphQL
 * ```ts
 * const data = await client.graphql<MyQuery, MyQueryVariables>("/graphql", {
 *   query: MY_QUERY,
 *   variables: { id: "123" },
 * });
 * ```
 *
 * Plugins run in phases around the network call. See {@link PluginPhase}.
 */

// ─── Client ───────────────────────────────────────────────────────────────────

export { BaseHttpClient } from "./client/BaseHttpClient";
export { createClient } from "./client/createClient";
export type {
	ApiResponse,
	CacheRequestOptions,
	ClientConfig,
	RequestOptions,
	ResponseType,
	RetryConfig,
	RetryOverrides,
	SchemaOptions,
} from "./client/types";

// ─── Context ──────────────────────────────────────────────────────────────────

export type { RequestContext } from "./context/RequestContext";
export type { ResponseContext } from "./context/ResponseContext";

// ─── Errors ───────────────────────────────────────────────────────────────────

export type { ApiErrorDetails } from "./errors/ApiError";
export { ApiError, responseErrorDetails } from "./errors/ApiError";
export { AuthError } from "./errors/AuthError";
export type { ApiCoreError } from "./errors/guards";
export {
	isApiCoreError,
	isApiError,
	isAuthError,
	isGraphQLRequestError,
	isNotFoundError,
	isParseError,
	isPluginError,
	isRateLimitError,
	isTimeoutError,
	isValidationError,
} from "./errors/guards";
export { NotFoundError } from "./errors/NotFoundError";
export { ParseError } from "./errors/ParseError";
export { PluginError, unwrapPluginError } from "./errors/PluginError";
export { RateLimitError } from "./errors/RateLimitError";
export { TimeoutError } from "./errors/TimeoutError";
export { ValidationError } from "./errors/ValidationError";

// ─── Plugin system ────────────────────────────────────────────────────────────

export { PluginManager } from "./plugin/PluginManager";
export type {
	ApiPlugin,
	PluginHost,
	PluginPhase,
	RetryEvent,
} from "./plugin/types";

// ─── Built-in plugins ─────────────────────────────────────────────────────────

export { createAuthPlugin } from "./plugins/auth/authPlugin";
export type { AuthPluginOptions } from "./plugins/auth/types";
export { createCachePlugin } from "./plugins/cache/cachePlugin";
export type { MemoryStoreOptions } from "./plugins/cache/memoryStore";
export { MemoryStore } from "./plugins/cache/memoryStore";
export type {
	CacheEntry,
	CachePlugin,
	CachePluginOptions,
	CacheStore,
} from "./plugins/cache/types";
export { createHeaderRateLimitPlugin } from "./plugins/headerRateLimit/headerRateLimitPlugin";
export type {
	HeaderRateLimitPlugin,
	HeaderRateLimitPluginOptions,
	HeaderRateLimitState,
	RateLimitResetFormat,
} from "./plugins/headerRateLimit/types";
export { createLoggerPlugin } from "./plugins/logger/loggerPlugin";
export type { LoggerPluginOptions } from "./plugins/logger/types";
export { createRateLimitPlugin } from "./plugins/rateLimit/rateLimitPlugin";
export type { RateLimitPluginOptions } from "./plugins/rateLimit/types";
export { createRetryPlugin } from "./plugins/retry/retryPlugin";
export type { RetryPluginOptions } from "./plugins/retry/types";
export { createTimeoutPlugin } from "./plugins/timeout/timeoutPlugin";
export type { TimeoutPluginOptions } from "./plugins/timeout/types";

// ─── GraphQL ─────────────────────────────────────────────────────────────────

export * from "./graphql/index";

// ─── Transport ────────────────────────────────────────────────────────────────

export {
	createFetchTransport,
	fetchTransport,
} from "./transport/fetchTransport";
export type { FetchLike, Transport } from "./transport/types";

// ─── Shared types ─────────────────────────────────────────────────────────────

export type {
	HeaderInput,
	HttpMethod,
	MaybePromise,
	QueryParams,
	QueryPrimitive,
	QueryValue,
} from "./types/common";
export type { LoggerInterface } from "./types/logger";
export type { StandardSchema, ValidationIssue } from "./types/standardSchema";

// ─── Utilities ────────────────────────────────────────────────────────────────

export { buildUrl } from "./utils/buildUrl";
export { isPlainObject } from "./utils/isPlainObject";
export { mergeHeaders } from "./utils/mergeHeaders";
export type { PaginateOptions, Paginator } from "./utils/paginate";
export { paginate } from "./utils/paginate";
export { resolveUrl } from "./utils/resolveUrl";
export { sleep } from "./utils/sleep";
