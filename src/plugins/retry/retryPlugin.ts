import { assertRetryOptions } from "../../client/retryPolicy";
import type { ApiPlugin } from "../../plugin/types";
import type { RetryPluginOptions } from "./types";

/**
 * Changes the retry policy for matching requests. Unset options come from
 * `ClientConfig.retry`; without that, requests get 3 attempts.
 */
export function createRetryPlugin(options: RetryPluginOptions = {}): ApiPlugin {
	const { when, ...overrides } = options;
	assertRetryOptions(overrides);

	return {
		name: "retry",

		beforeRequest(ctx) {
			if (when && !when(ctx)) return;
			return { ...ctx, retry: { ...ctx.retry, ...overrides } };
		},
	};
}
