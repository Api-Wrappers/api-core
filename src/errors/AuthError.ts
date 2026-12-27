import { ApiError, type ApiErrorDetails } from "./ApiError";
import { brandError } from "./brand";

/** The credentials were missing, rejected (401), or not allowed (403). */
export class AuthError extends ApiError {
	constructor(
		message: string,
		status = 401,
		responseBody?: unknown,
		cause?: unknown,
		details?: ApiErrorDetails,
	) {
		super(message, status, responseBody, cause, details);
		this.name = "AuthError";
		brandError(this, "AuthError");
	}
}
