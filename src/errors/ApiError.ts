import { redactUrl } from "../utils/redactUrl";
import { brandError } from "./brand";

/** Optional diagnostics attached to {@link ApiError}. */
export interface ApiErrorDetails {
	/** Response headers, when the error came from an HTTP response. */
	headers?: Headers;
	/** Request method. */
	method?: string;
	/**
	 * Request or final response URL. Stored without its query string, fragment,
	 * or user info, because those often carry API keys.
	 */
	url?: string;
}

/** Base class for every error that carries an HTTP status. */
export class ApiError extends Error {
	readonly status: number;
	readonly responseBody: unknown;
	override readonly cause: unknown;
	readonly headers?: Headers;
	readonly method?: string;
	readonly url?: string;

	constructor(
		message: string,
		status: number,
		responseBody?: unknown,
		cause?: unknown,
		details?: ApiErrorDetails,
	) {
		super(message);
		this.name = "ApiError";
		this.status = status;
		this.responseBody = responseBody;
		this.cause = cause;
		this.headers = details?.headers;
		this.method = details?.method;
		this.url = details?.url === undefined ? undefined : redactUrl(details.url);
		brandError(this, "ApiError");
	}

	/** Leaves out headers and body, which can hold credentials or user data. */
	toJSON(): Record<string, unknown> {
		return {
			name: this.name,
			message: this.message,
			status: this.status,
			method: this.method,
			url: this.url,
		};
	}
}

/**
 * Extracts {@link ApiErrorDetails} from a `Response`. Useful for custom
 * transports and plugins that construct their own errors.
 */
export function responseErrorDetails(response: Response): ApiErrorDetails {
	return {
		headers: response.headers,
		...(response.url ? { url: response.url } : {}),
	};
}
