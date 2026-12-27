import type { ApiPlugin } from "../../plugin/types";

export type RateLimitResetFormat =
	| "unix-seconds"
	| "unix-milliseconds"
	| "delay-seconds";

export interface HeaderRateLimitState {
	/** Requests allowed per window. */
	limit?: number;
	/** Requests left in this window, less those already sent. */
	remaining?: number;
	/** Epoch ms when the window resets. */
	resetAt?: number;
	/** Epoch ms before which nothing is sent, from `Retry-After`. */
	blockedUntil?: number;
}

export interface HeaderRateLimitPluginOptions {
	limitHeader?: string;
	remainingHeader?: string;
	resetHeader?: string;
	retryAfterHeader?: string;
	resetFormat?: RateLimitResetFormat;
	/**
	 * Requests allowed per window before the server has reported a limit. Without
	 * it the first burst is not held back.
	 */
	initialLimit?: number;
	/**
	 * Window length, for APIs that do not send a reset header. The window is
	 * taken to start with the first request.
	 */
	windowMs?: number;
	/** Extra wait after a reset, for clocks that disagree. Defaults to `0`. */
	bufferMs?: number;
	/**
	 * Longest wait for budget, not counting `bufferMs`. A longer one throws
	 * {@link RateLimitError}. Defaults to `60_000`.
	 */
	maxWaitMs?: number;
	now?: () => number;
	wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/** Register one instance on several clients to share its budget between them. */
export interface HeaderRateLimitPlugin extends ApiPlugin {
	getState(): Readonly<HeaderRateLimitState>;
}
