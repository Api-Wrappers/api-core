import type { ApiPlugin } from "../../plugin/types";
import { assertPositive } from "../../utils/assertNumber";
import type { TimeoutPluginOptions } from "./types";

/**
 * Sets the per-attempt timeout from the plugin pipeline. Prefer
 * `ClientConfig.timeoutMs` for a fixed value. A `timeoutMs` passed with a
 * request still wins.
 */
export function createTimeoutPlugin(options: TimeoutPluginOptions): ApiPlugin {
	const { timeoutMs } = options;
	assertPositive("timeoutMs", timeoutMs);
	return {
		name: "timeout",
		beforeRequest: (ctx) => ({ ...ctx, timeoutMs }),
	};
}
