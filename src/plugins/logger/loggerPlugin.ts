import type { ApiPlugin } from "../../plugin/types";
import type { LoggerInterface } from "../../types/logger";
import { redactUrl } from "../../utils/redactUrl";
import type { LoggerPluginOptions } from "./types";

/**
 * Logs each attempt, its response status, retries, and the final error. URLs
 * are logged without their query string, which often carries API keys.
 */
export function createLoggerPlugin(
	options: LoggerPluginOptions = {},
): ApiPlugin {
	const {
		logRequest = true,
		logResponse = true,
		logError = true,
		logBody = false,
		redactBody = (body: unknown) => body,
	} = options;
	let logger: LoggerInterface = options.logger ?? console;

	return {
		name: "logger",
		phase: "observe",

		setup(host) {
			logger = options.logger ?? host.logger;
		},

		beforeRequest(ctx) {
			if (!logRequest) return;
			logger.info(`[api-core] --> ${ctx.method} ${redactUrl(ctx.url)}`, {
				attempt: ctx.attempt,
				...(logBody && { body: redactBody(ctx.body) }),
			});
		},

		afterResponse({ request, response }) {
			if (!logResponse) return;
			logger.info(
				`[api-core] <-- ${response.status} ${request.method} ${redactUrl(request.url)}`,
			);
		},

		onRetry({ attempt, delayMs, error }, ctx) {
			if (!logError) return;
			logger.warn(
				`[api-core] RETRY ${ctx.method} ${redactUrl(ctx.url)} in ${delayMs}ms`,
				{ attempt, error },
			);
		},

		onError(error, ctx) {
			if (!logError) return;
			logger.error(`[api-core] ERR ${ctx.method} ${redactUrl(ctx.url)}`, error);
		},
	};
}
