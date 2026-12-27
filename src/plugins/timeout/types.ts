export interface TimeoutPluginOptions {
	/** Limit for each attempt in milliseconds. Overrides `ClientConfig.timeoutMs`. */
	timeoutMs: number;
}
