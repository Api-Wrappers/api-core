import type { RequestContext } from "../context/RequestContext";
import { assertNonNegative } from "../utils/assertNumber";
import type { RetryConfig, RetryOverrides } from "./types";

const DEFAULT_RETRIABLE_STATUS_CODES = [429, 500, 502, 503, 504];
const DEFAULT_RETRY_ATTEMPTS = 3;

export type RetryPolicy = Required<RetryOverrides>;

/**
 * Combines the client's policy with one request's overrides. Overrides without
 * `maxAttempts` still mean retrying was asked for, so they turn it on.
 */
export function resolveRetryPolicy(
	config: RetryConfig | undefined,
	overrides: RetryOverrides | undefined,
): RetryPolicy {
	const attempts =
		overrides?.maxAttempts ??
		config?.maxAttempts ??
		(overrides ? DEFAULT_RETRY_ATTEMPTS : 1);
	return {
		maxAttempts: Math.max(1, Math.floor(attempts)),
		delayMs: overrides?.delayMs ?? config?.delayMs ?? 500,
		jitter: overrides?.jitter ?? config?.jitter ?? true,
		retriableStatusCodes:
			overrides?.retriableStatusCodes ??
			config?.retriableStatusCodes ??
			DEFAULT_RETRIABLE_STATUS_CODES,
		maxRetryAfterMs:
			overrides?.maxRetryAfterMs ?? config?.maxRetryAfterMs ?? 60_000,
	};
}

/** Whether the request can be sent again without side effects or lost data. */
export function isReplayable(ctx: RequestContext): boolean {
	return ctx.idempotent && !isStreamBody(ctx.body);
}

/** A stream is consumed by the first attempt. */
export function isStreamBody(body: unknown): boolean {
	return body instanceof ReadableStream;
}

export function backoffMs(policy: RetryPolicy, attempt: number): number {
	const exponential = policy.delayMs * 2 ** attempt;
	return Math.round(
		policy.jitter ? exponential * (0.5 + Math.random() * 0.5) : exponential,
	);
}

export function assertRetryOptions(retry: RetryOverrides | undefined): void {
	if (!retry) return;
	assertNonNegative("retry.maxAttempts", retry.maxAttempts);
	assertNonNegative("retry.delayMs", retry.delayMs);
	assertNonNegative("retry.maxRetryAfterMs", retry.maxRetryAfterMs);
	for (const code of retry.retriableStatusCodes ?? []) {
		if (!Number.isInteger(code) || code < 100 || code > 599) {
			throw new RangeError(
				`retry.retriableStatusCodes contains an invalid status: ${code}`,
			);
		}
	}
}
