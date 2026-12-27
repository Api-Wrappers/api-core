import { ApiError, type ApiErrorDetails } from "./ApiError";
import { brandError } from "./brand";

/** The requested resource does not exist. */
export class NotFoundError extends ApiError {
	constructor(
		message: string,
		status = 404,
		responseBody?: unknown,
		cause?: unknown,
		details?: ApiErrorDetails,
	) {
		super(message, status, responseBody, cause, details);
		this.name = "NotFoundError";
		brandError(this, "NotFoundError");
	}
}
