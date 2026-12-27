import type { MaybePromise } from "../../types/common";

export interface AuthPluginOptions {
	/** Returns the token for a request. Called before every attempt. */
	getToken: () => MaybePromise<string | null | undefined>;
	/** Header name to set. Defaults to `authorization`. */
	headerName?: string;
	/**
	 * Token scheme prefix. Defaults to `Bearer`. Pass `null` to write the raw
	 * token value without a scheme.
	 */
	scheme?: string | null;
	/**
	 * Called when the server answers 401, with the rejected token. Drop or
	 * refresh it here; the request is then sent once more with a new
	 * `getToken()` result. Requests that fail together share one call.
	 */
	onUnauthorized?: (rejectedToken: string) => MaybePromise<void>;
}
