import { ApiError, type ApiErrorDetails } from "./ApiError";
import { brandError } from "./brand";

export class RateLimitError extends ApiError {
	readonly retryAfterMs: number | undefined;

	constructor(
		retryAfterMs?: number,
		responseBody?: unknown,
		cause?: unknown,
		details?: ApiErrorDetails,
	) {
		super("Rate limit exceeded", 429, responseBody, cause, details);
		this.name = "RateLimitError";
		this.retryAfterMs = retryAfterMs;
		brandError(this, "RateLimitError");
	}

	override toJSON(): Record<string, unknown> {
		return { ...super.toJSON(), retryAfterMs: this.retryAfterMs };
	}
}
