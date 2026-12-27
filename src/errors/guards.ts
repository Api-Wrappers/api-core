import type { GraphQLRequestError } from "../graphql/GraphQLRequestError";
import type { ApiError } from "./ApiError";
import type { AuthError } from "./AuthError";
import { hasBrand } from "./brand";
import type { NotFoundError } from "./NotFoundError";
import type { ParseError } from "./ParseError";
import type { PluginError } from "./PluginError";
import type { RateLimitError } from "./RateLimitError";
import type { TimeoutError } from "./TimeoutError";
import type { ValidationError } from "./ValidationError";

export type ApiCoreError =
	| ApiError
	| AuthError
	| GraphQLRequestError
	| NotFoundError
	| ParseError
	| RateLimitError
	| TimeoutError
	| ValidationError;

export function isApiError(error: unknown): error is ApiError {
	return hasBrand(error, "ApiError");
}

export function isAuthError(error: unknown): error is AuthError {
	return hasBrand(error, "AuthError");
}

export function isNotFoundError(error: unknown): error is NotFoundError {
	return hasBrand(error, "NotFoundError");
}

export function isParseError(error: unknown): error is ParseError {
	return hasBrand(error, "ParseError");
}

export function isPluginError(error: unknown): error is PluginError {
	return hasBrand(error, "PluginError");
}

export function isRateLimitError(error: unknown): error is RateLimitError {
	return hasBrand(error, "RateLimitError");
}

export function isTimeoutError(error: unknown): error is TimeoutError {
	return hasBrand(error, "TimeoutError");
}

export function isValidationError(error: unknown): error is ValidationError {
	return hasBrand(error, "ValidationError");
}

export function isGraphQLRequestError(
	error: unknown,
): error is GraphQLRequestError {
	return hasBrand(error, "GraphQLRequestError");
}

/** True for every error api-core creates itself, except {@link PluginError}. */
export function isApiCoreError(error: unknown): error is ApiCoreError {
	return isApiError(error) || isTimeoutError(error) || isValidationError(error);
}
