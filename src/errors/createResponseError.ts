import type { RequestContext } from "../context/RequestContext";
import { parseRetryAfterMs } from "../utils/parseRetryAfterMs";
import { redactUrl } from "../utils/redactUrl";
import { ApiError, type ApiErrorDetails } from "./ApiError";
import { AuthError } from "./AuthError";
import { NotFoundError } from "./NotFoundError";
import { RateLimitError } from "./RateLimitError";

export function requestErrorDetails(
	response: Response,
	request: RequestContext,
): ApiErrorDetails {
	return {
		headers: response.headers,
		method: request.method,
		url: response.url || request.url,
	};
}

/** Maps a non-2xx response to the matching error class. */
export function createResponseError(
	response: Response,
	body: unknown,
	request: RequestContext,
): ApiError {
	const { status } = response;
	const details = requestErrorDetails(response, request);
	if (status === 429) {
		return new RateLimitError(
			parseRetryAfterMs(response.headers.get("retry-after")),
			body,
			undefined,
			details,
		);
	}

	const path = redactUrl(request.url).replace(/^[a-z][^/]*\/\/[^/]*/i, "");
	const message = `${request.method} ${path || "/"} failed with status ${status}`;
	if (status === 401 || status === 403) {
		return new AuthError(message, status, body, undefined, details);
	}
	if (status === 404) {
		return new NotFoundError(message, status, body, undefined, details);
	}
	return new ApiError(message, status, body, undefined, details);
}
