import { RateLimitError } from "../../errors/RateLimitError";
import { assertNonNegative, assertPositive } from "../../utils/assertNumber";
import { parseRetryAfterMs } from "../../utils/parseRetryAfterMs";
import { sleep } from "../../utils/sleep";
import type {
	HeaderRateLimitPlugin,
	HeaderRateLimitPluginOptions,
	HeaderRateLimitState,
	RateLimitResetFormat,
} from "./types";

/** A reset time that moves further than this belongs to a new window. */
const NEW_WINDOW_MS = 1_000;

/**
 * Keeps requests within the budget an API reports in its response headers. Each
 * request reserves one from the budget before it is sent, and waits for the
 * reset when none is left.
 */
export function createHeaderRateLimitPlugin(
	options: HeaderRateLimitPluginOptions = {},
): HeaderRateLimitPlugin {
	const limitHeader = options.limitHeader ?? "x-ratelimit-limit";
	const remainingHeader = options.remainingHeader ?? "x-ratelimit-remaining";
	const resetHeader = options.resetHeader ?? "x-ratelimit-reset";
	const retryAfterHeader = options.retryAfterHeader ?? "retry-after";
	const resetFormat = options.resetFormat ?? "unix-seconds";
	const { windowMs, bufferMs = 0, maxWaitMs = 60_000 } = options;
	const now = options.now ?? Date.now;
	const wait = options.wait ?? sleep;
	assertNonNegative("bufferMs", bufferMs);
	assertNonNegative("maxWaitMs", maxWaitMs);
	assertPositive("windowMs", windowMs);
	assertPositive("initialLimit", options.initialLimit);

	const state: HeaderRateLimitState = {};
	if (options.initialLimit !== undefined) {
		state.limit = options.initialLimit;
		state.remaining = options.initialLimit;
	}

	/** Starts a new budget once the current window is over. */
	const rollWindow = (time: number) => {
		if (state.blockedUntil !== undefined && time >= state.blockedUntil) {
			delete state.blockedUntil;
		}
		if (state.resetAt !== undefined && time >= state.resetAt + bufferMs) {
			delete state.resetAt;
			if (state.limit === undefined) delete state.remaining;
			else state.remaining = state.limit;
		}
	};

	/** Epoch ms until which there is nothing to spend, or `undefined`. */
	const nextOpening = (): number | undefined => {
		if (state.blockedUntil !== undefined) return state.blockedUntil;
		const exhausted = state.remaining !== undefined && state.remaining <= 0;
		// Without a known reset, waiting could last forever: ask the server.
		if (!exhausted || state.resetAt === undefined) return undefined;
		return state.resetAt + bufferMs;
	};

	return {
		name: "header-rate-limit",
		phase: "limit",

		async beforeRequest(ctx) {
			for (;;) {
				const time = now();
				rollWindow(time);
				const opening = nextOpening();
				if (opening === undefined) break;

				const waitMs = opening - time;
				if (waitMs - bufferMs > maxWaitMs) throw new RateLimitError(waitMs);
				await wait(waitMs, ctx.signal);
			}

			if (state.remaining !== undefined) state.remaining--;
			if (windowMs !== undefined) state.resetAt ??= now() + windowMs;
		},

		afterResponse({ response: { headers } }) {
			const time = now();
			rollWindow(time);

			const limit = parseNumber(headers.get(limitHeader));
			const remaining = parseNumber(headers.get(remainingHeader));
			const resetAt = parseResetAt(headers.get(resetHeader), resetFormat, time);
			const retryAfterMs = parseRetryAfterMs(
				headers.get(retryAfterHeader),
				time,
			);

			if (limit !== undefined) state.limit = limit;
			if (remaining !== undefined) {
				const sameWindow =
					state.resetAt !== undefined &&
					(resetAt ?? 0) - state.resetAt < NEW_WINDOW_MS;
				// Responses arrive out of order, and the server has not counted
				// requests still on their way. Within one window the lower number
				// is the safe one.
				state.remaining = sameWindow
					? Math.min(state.remaining ?? remaining, remaining)
					: remaining;
			}
			if (resetAt !== undefined && resetAt > time) state.resetAt = resetAt;
			if (retryAfterMs !== undefined && retryAfterMs > 0) {
				state.blockedUntil = Math.max(
					state.blockedUntil ?? 0,
					time + retryAfterMs + bufferMs,
				);
			}
		},

		getState: () => ({ ...state }),
	};
}

function parseResetAt(
	value: string | null,
	format: RateLimitResetFormat,
	now: number,
): number | undefined {
	const parsed = parseNumber(value);
	if (parsed === undefined) return undefined;
	if (format === "unix-milliseconds") return parsed;
	return format === "delay-seconds" ? now + parsed * 1_000 : parsed * 1_000;
}

function parseNumber(value: string | null): number | undefined {
	if (value === null || value.trim() === "") return undefined;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : undefined;
}
