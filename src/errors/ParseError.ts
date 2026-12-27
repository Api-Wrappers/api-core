import { ApiError, type ApiErrorDetails } from "./ApiError";
import { brandError } from "./brand";

/** A successful response whose body is not valid JSON. `responseBody` is the raw text. */
export class ParseError extends ApiError {
	constructor(
		status: number,
		responseBody: string,
		cause: unknown,
		details?: ApiErrorDetails,
	) {
		super(
			"Response body is not valid JSON",
			status,
			responseBody,
			cause,
			details,
		);
		this.name = "ParseError";
		brandError(this, "ParseError");
	}
}
