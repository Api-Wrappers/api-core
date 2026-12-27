import type { LoggerInterface } from "../../types/logger";

export interface LoggerPluginOptions {
	logRequest?: boolean;
	logResponse?: boolean;
	/** Log retries (as warnings) and the final error. */
	logError?: boolean;
	/**
	 * Include `ctx.body` in request logs. Defaults to `false` so sensitive
	 * payloads are not emitted unless a caller opts in.
	 */
	logBody?: boolean;
	/** Shapes the body before it is logged when `logBody` is on. */
	redactBody?: (body: unknown) => unknown;
	/** Defaults to the client's logger. */
	logger?: LoggerInterface;
}
