import type { RequestContext } from "../context/RequestContext";
import type { ResponseContext } from "../context/ResponseContext";
import { createResponseError } from "../errors/createResponseError";
import { ValidationError } from "../errors/ValidationError";
import { executeGraphQL } from "../graphql/executeGraphQL";
import type { GraphQLRequestOptions } from "../graphql/types";
import { PluginManager } from "../plugin/PluginManager";
import type { ApiPlugin, PluginHost } from "../plugin/types";
import {
	bodyHasOwnContentType,
	createFetchTransport,
} from "../transport/fetchTransport";
import type { Transport } from "../transport/types";
import type { HttpMethod } from "../types/common";
import type { LoggerInterface } from "../types/logger";
import type { StandardSchema } from "../types/standardSchema";
import { createAbortScope, raceAbort } from "../utils/abort";
import { assertPositive } from "../utils/assertNumber";
import { mergeHeaders } from "../utils/mergeHeaders";
import { parseRetryAfterMs } from "../utils/parseRetryAfterMs";
import { isAbsoluteUrl, resolveUrl } from "../utils/resolveUrl";
import { sleep } from "../utils/sleep";
import { followSignal, readBody } from "./readBody";
import {
	assertRetryOptions,
	backoffMs,
	isReplayable,
	isStreamBody,
	type RetryPolicy,
	resolveRetryPolicy,
} from "./retryPolicy";
import type {
	ApiResponse,
	ClientConfig,
	RequestOptions,
	SchemaOptions,
} from "./types";

const UNSAFE_METHODS: readonly HttpMethod[] = ["POST", "PATCH"];

type MethodOptions<T> = Omit<RequestOptions, "method"> & SchemaOptions<T>;
type BodylessOptions<T> = Omit<RequestOptions, "method" | "body"> &
	SchemaOptions<T>;

/**
 * HTTP client that owns the plugin lifecycle, timeouts, and retries. Plugins
 * are set up on the first request; call {@link dispose} to release them.
 *
 * Application code should use {@link createClient}. Extend this class to build
 * a wrapper package:
 *
 * @example
 * ```ts
 * class MyApiClient extends BaseHttpClient {
 *   getUser(id: string) { return this.get<User>(`/users/${id}`); }
 * }
 * ```
 */
export class BaseHttpClient {
	protected readonly config: ClientConfig;
	protected readonly pluginManager: PluginManager;
	private readonly logger: LoggerInterface;
	private readonly transport: Transport;
	private readonly allowedOrigins: ReadonlySet<string>;
	private setupPromise: Promise<void> | undefined;

	constructor(config: ClientConfig) {
		assertConfig(config);
		this.config = config;
		this.logger = config.logger ?? console;
		this.transport = config.transport ?? createFetchTransport(config.fetch);
		this.allowedOrigins = new Set(
			[
				...(isAbsoluteUrl(config.baseUrl) ? [config.baseUrl] : []),
				...(config.allowedOrigins ?? []),
			].map((url) => new URL(url).origin),
		);
		this.pluginManager = new PluginManager(this.logger);
		for (const plugin of config.plugins ?? []) {
			this.pluginManager.register(plugin);
		}
	}

	/** Adds a plugin. It is set up before the next request. */
	use(plugin: ApiPlugin): this {
		this.pluginManager.register(plugin);
		return this;
	}

	/** Sets up plugins ahead of the first request, which otherwise does it. */
	async init(): Promise<void> {
		const host: PluginHost = {
			logger: this.logger,
			requestWithResponse: (path, options) =>
				this.requestWithResponse(path, options),
		};
		while (this.pluginManager.needsSetup) {
			this.setupPromise ??= this.pluginManager.setup(host).finally(() => {
				this.setupPromise = undefined;
			});
			await this.setupPromise;
		}
	}

	/** Disposes all plugins. Call when the client is no longer needed. */
	async dispose(): Promise<void> {
		await this.pluginManager.dispose();
	}

	/**
	 * Sends a request and returns the parsed body.
	 *
	 * @param path - Path appended to `ClientConfig.baseUrl`.
	 * @throws {@link ApiError} for non-2xx responses, as {@link AuthError} (401,
	 *   403), {@link NotFoundError} (404) or {@link RateLimitError} (429) where
	 *   one applies.
	 * @throws {@link TimeoutError} when `timeoutMs` or `deadlineMs` runs out.
	 */
	async request<T = unknown>(
		path: string,
		options: RequestOptions & SchemaOptions<T> = {},
	): Promise<T> {
		const result = await this.requestWithResponse<T>(path, options);
		return result.data;
	}

	/** Like {@link request}, but also returns the response and plugin metadata. */
	async requestWithResponse<T = unknown>(
		path: string,
		options: RequestOptions & SchemaOptions<T> = {},
	): Promise<ApiResponse<T>> {
		assertPositive("timeoutMs", options.timeoutMs);
		assertPositive("deadlineMs", options.deadlineMs);
		const url = this.resolveRequestUrl(path);
		await this.init();

		const deadlineMs = options.deadlineMs ?? this.config.deadlineMs;
		const abort = createAbortScope(
			options.signal,
			deadlineMs,
			`Request exceeded its ${deadlineMs}ms deadline`,
		);
		const initial = this.createContext(path, url, options, abort.signal);
		let ctx = initial;
		const deadlineAt = Date.now() + (deadlineMs ?? Number.POSITIVE_INFINITY);
		let resent = false;

		try {
			for (let attempt = 0; ; attempt++) {
				// A resend after refreshed credentials does not use up a retry.
				const retriesUsed = attempt - (resent ? 1 : 0);
				ctx = this.nextAttempt(initial, attempt, retriesUsed);
				ctx = await this.pluginManager.beforeRequest(ctx);
				const policy = resolveRetryPolicy(this.config.retry, ctx.retry);
				const maxAttempts = isReplayable(ctx) ? policy.maxAttempts : 1;
				ctx = {
					...ctx,
					retryCount: Math.max(0, maxAttempts - 1 - retriesUsed),
					timeoutMs: options.timeoutMs ?? ctx.timeoutMs,
				};

				const outcome = await this.runAttempt(ctx, options.signal);
				const { result } = outcome;
				if (result && result.error === undefined) {
					return {
						data: await validate(result.parsedBody, options.schema),
						response: result.response,
						request: ctx,
						meta: result.meta,
					};
				}

				if (result?.resend && !resent && !isStreamBody(ctx.body)) {
					resent = true;
					await this.pluginManager.onRetry(
						{ attempt, delayMs: 0, error: outcome.error },
						ctx,
					);
					continue;
				}

				const delayMs = retryDelay(outcome, policy, retriesUsed);
				if (abort.signal.aborted) throw abort.signal.reason;
				if (
					delayMs === undefined ||
					ctx.retryCount === 0 ||
					Date.now() + delayMs >= deadlineAt
				) {
					throw outcome.error;
				}
				await this.pluginManager.onRetry(
					{ attempt, delayMs, error: outcome.error },
					ctx,
				);
				await sleep(delayMs, abort.signal);
			}
		} catch (err) {
			await this.pluginManager.onError(err, ctx);
			throw err;
		} finally {
			await this.pluginManager.onFinish(ctx);
			abort.release();
		}
	}

	private resolveRequestUrl(path: string): string {
		if (isAbsoluteUrl(path)) {
			const { origin } = new URL(path);
			if (!this.allowedOrigins.has(origin)) {
				throw new TypeError(
					`Refusing to send a request to ${origin}. Add it to allowedOrigins to share this client's headers and credentials with it.`,
				);
			}
		}
		return resolveUrl(this.config.baseUrl, path);
	}

	private createContext(
		path: string,
		url: string,
		options: RequestOptions,
		signal: AbortSignal,
	): RequestContext {
		const method = options.method ?? "GET";
		const sendsJson =
			options.body !== undefined &&
			method !== "GET" &&
			method !== "HEAD" &&
			!bodyHasOwnContentType(options.body);
		return {
			path,
			url,
			method,
			headers: mergeHeaders(
				sendsJson ? { "content-type": "application/json" } : undefined,
				this.config.defaultHeaders,
				options.headers,
			),
			body: options.body,
			query: options.query,
			signal,
			meta: {},
			scope: {},
			cacheKey: options.cacheKey,
			cache: options.cache,
			tags: options.tags,
			idempotent: options.idempotent ?? !UNSAFE_METHODS.includes(method),
			retryCount: 0,
			attempt: 0,
			timeoutMs: options.timeoutMs ?? this.config.timeoutMs,
			responseType: options.responseType,
			errorResponseType: options.errorResponseType,
			detectError: options.detectError,
		};
	}

	private nextAttempt(
		initial: RequestContext,
		attempt: number,
		retriesUsed: number,
	): RequestContext {
		const { maxAttempts } = resolveRetryPolicy(this.config.retry, undefined);
		return {
			...initial,
			meta: {},
			attempt,
			retryCount: isReplayable(initial)
				? Math.max(0, maxAttempts - 1 - retriesUsed)
				: 0,
		};
	}

	private async runAttempt(
		ctx: RequestContext,
		callerSignal: AbortSignal | undefined,
	): Promise<AttemptOutcome> {
		let received: ResponseContext;
		try {
			received = await this.exchange(ctx, callerSignal);
		} catch (error) {
			return { error };
		}
		const result = settleError(
			received,
			await this.pluginManager.afterResponse(received),
		);
		return { error: result.error, result };
	}

	/** One round trip. Rejects only when no complete response arrived. */
	private async exchange(
		ctx: RequestContext,
		callerSignal: AbortSignal | undefined,
	): Promise<ResponseContext> {
		if (ctx.syntheticResponse) {
			const { body, error } = ctx.syntheticBody
				? { body: ctx.syntheticBody.value }
				: await readBody(ctx.syntheticResponse, ctx);
			return withError(ctx, ctx.syntheticResponse, body, error);
		}

		const abort = createAbortScope(
			ctx.signal,
			ctx.timeoutMs,
			`Request timed out after ${ctx.timeoutMs}ms`,
		);
		try {
			let response = await raceAbort(
				async () => this.transport.execute({ ...ctx, signal: abort.signal }),
				abort.signal,
			);
			if (ctx.responseType === "stream" && response.ok) {
				response = followSignal(response, callerSignal);
			}
			const { body, error } = await raceAbort(async () => {
				try {
					return await readBody(response, ctx);
				} catch (err) {
					// The status already says what went wrong.
					if (!response.ok) return { body: undefined };
					throw err;
				}
			}, abort.signal);
			return withError(ctx, response, body, error);
		} catch (err) {
			throw abort.signal.aborted ? abort.signal.reason : err;
		} finally {
			abort.release();
		}
	}

	// ─── Convenience methods ────────────────────────────────────────────────────

	get<T = unknown>(path: string, options?: MethodOptions<T>): Promise<T> {
		return this.request<T>(path, { ...options, method: "GET" });
	}

	/** Not retried unless `options.idempotent` is `true`. */
	post<T = unknown>(
		path: string,
		body?: unknown,
		options?: BodylessOptions<T>,
	): Promise<T> {
		return this.request<T>(path, { ...options, method: "POST", body });
	}

	put<T = unknown>(
		path: string,
		body?: unknown,
		options?: BodylessOptions<T>,
	): Promise<T> {
		return this.request<T>(path, { ...options, method: "PUT", body });
	}

	/** Not retried unless `options.idempotent` is `true`. */
	patch<T = unknown>(
		path: string,
		body?: unknown,
		options?: BodylessOptions<T>,
	): Promise<T> {
		return this.request<T>(path, { ...options, method: "PATCH", body });
	}

	delete<T = unknown>(path: string, options?: MethodOptions<T>): Promise<T> {
		return this.request<T>(path, { ...options, method: "DELETE" });
	}

	/** Returns the response headers, which are all a HEAD response has. */
	async head(
		path: string,
		options?: Omit<RequestOptions, "method" | "body">,
	): Promise<Headers> {
		const { response } = await this.requestWithResponse(path, {
			...options,
			method: "HEAD",
		});
		return response.headers;
	}

	options<T = unknown>(path: string, options?: MethodOptions<T>): Promise<T> {
		return this.request<T>(path, { ...options, method: "OPTIONS" });
	}

	/**
	 * Runs a GraphQL operation and returns its `data`. Queries are retried like a
	 * GET; mutations only when `options.idempotent` is `true`.
	 *
	 * @throws {@link GraphQLRequestError} when the response contains `errors`,
	 *   whatever its HTTP status, except 429, which stays a
	 *   {@link RateLimitError}.
	 *
	 * @example
	 * ```ts
	 * const data = await client.graphql<GetUserQuery, GetUserQueryVariables>(
	 *   "/graphql",
	 *   { query: GET_USER, variables: { id: "123" } },
	 * );
	 * ```
	 */
	async graphql<
		TData = unknown,
		TVariables extends object = Record<string, unknown>,
	>(path: string, options: GraphQLRequestOptions<TVariables>): Promise<TData> {
		const result = await executeGraphQL<TData, TVariables>(this, path, options);
		return result.data;
	}
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** `result` is missing when no complete response arrived. */
interface AttemptOutcome {
	error: unknown;
	result?: ResponseContext;
}

/** Time to wait before another attempt, or `undefined` when one would not help. */
function retryDelay(
	outcome: AttemptOutcome,
	policy: RetryPolicy,
	retriesUsed: number,
): number | undefined {
	if (!outcome.result) return backoffMs(policy, retriesUsed);

	const { status, headers } = outcome.result.response;
	if (!policy.retriableStatusCodes.includes(status)) return undefined;
	const retryAfterMs = parseRetryAfterMs(headers.get("retry-after"));
	if (retryAfterMs === undefined) return backoffMs(policy, retriesUsed);
	return retryAfterMs > policy.maxRetryAfterMs ? undefined : retryAfterMs;
}

function withError(
	request: RequestContext,
	response: Response,
	parsedBody: unknown,
	parseError?: Error,
): ResponseContext {
	const ctx: ResponseContext = {
		request,
		response,
		parsedBody,
		meta: {},
		error:
			parseError ??
			(response.ok
				? undefined
				: createResponseError(response, parsedBody, request)),
	};
	if (parseError) return ctx;
	return { ...ctx, error: request.detectError?.(ctx) ?? ctx.error };
}

/** Works the error out again when a plugin swapped the response or body. */
function settleError(
	before: ResponseContext,
	after: ResponseContext,
): ResponseContext {
	const changed =
		after.response !== before.response ||
		after.parsedBody !== before.parsedBody;
	if (!changed || after.error !== before.error) return after;
	const { error } = withError(after.request, after.response, after.parsedBody);
	return { ...after, error };
}

async function validate<T>(
	data: unknown,
	schema: StandardSchema<T> | undefined,
): Promise<T> {
	if (!schema) return data as T;
	const result = await schema["~standard"].validate(data);
	if (result.issues) {
		const reasons = result.issues.map((issue) => issue.message).join("; ");
		throw new ValidationError(
			`Response did not match its schema: ${reasons}`,
			result.issues,
		);
	}
	return result.value;
}

function assertConfig(config: ClientConfig): void {
	if (/[?#]/.test(config.baseUrl)) {
		throw new TypeError(
			"baseUrl must not contain a query string or fragment. Pass parameters through `query`.",
		);
	}
	assertPositive("timeoutMs", config.timeoutMs);
	assertPositive("deadlineMs", config.deadlineMs);
	assertRetryOptions(config.retry);
}
