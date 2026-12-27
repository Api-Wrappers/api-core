import type { ApiResponse, RequestOptions } from "../client/types";
import type { RequestContext } from "../context/RequestContext";
import type { ResponseContext } from "../context/ResponseContext";
import type { MaybePromise } from "../types/common";
import type { LoggerInterface } from "../types/logger";

/**
 * Where a plugin sits around the network call, outermost first:
 *
 * - `observe`: logging, metrics, tracing. Sees every request and the final result.
 * - `request`: changes the request or the parsed result. The default.
 * - `auth`: adds credentials.
 * - `cache`: may answer without the network. Runs after auth so entries are
 *   separated by credentials.
 * - `limit`: waits for permission to use the network.
 */
export type PluginPhase = "observe" | "request" | "auth" | "cache" | "limit";

/** The client surface available to {@link ApiPlugin.setup}. */
export interface PluginHost {
	readonly logger: LoggerInterface;
	requestWithResponse<T = unknown>(
		path: string,
		options?: RequestOptions,
	): Promise<ApiResponse<T>>;
}

export interface RetryEvent {
	/** Zero-based index of the attempt that failed. */
	attempt: number;
	/** Time until the next attempt. */
	delayMs: number;
	/** Why the attempt failed. */
	error: unknown;
}

export interface ApiPlugin {
	/** Display name used in error messages. */
	name: string;
	/** Defaults to `"request"`. Plugins in one phase run in registration order. */
	phase?: PluginPhase;
	/** When false the plugin is ignored. Defaults to true. */
	enabled?: boolean;

	/** Called once per client, before its first request. */
	setup?(host: PluginHost): MaybePromise<void>;

	/** Called before each attempt. Return a changed context, or nothing to keep it. */
	// biome-ignore lint/suspicious/noConfusingVoidType: void is the public hook signal for keeping the current context.
	beforeRequest?(ctx: RequestContext): MaybePromise<RequestContext | void>;

	/**
	 * Called after each attempt that got a response, including error responses,
	 * in the reverse of `beforeRequest` order.
	 */
	// biome-ignore lint/suspicious/noConfusingVoidType: void is the public hook signal for keeping the current context.
	afterResponse?(ctx: ResponseContext): MaybePromise<ResponseContext | void>;

	/** Called when an attempt failed and another will follow, before the wait. */
	onRetry?(event: RetryEvent, ctx: RequestContext): MaybePromise<void>;

	/** Called once with the error the caller will receive. */
	onError?(error: unknown, ctx: RequestContext): MaybePromise<void>;

	/** Called once when the request is over, however it ended. Free resources here. */
	onFinish?(ctx: RequestContext): MaybePromise<void>;

	/** Called when the client is disposed. */
	dispose?(): MaybePromise<void>;
}
