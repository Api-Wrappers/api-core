/**
 * Error classes are branded with registered symbols so the guards still match
 * when two copies of api-core, or its ESM and CJS builds, are loaded together.
 * `instanceof` fails across copies.
 */
export type ErrorBrand =
	| "ApiError"
	| "AuthError"
	| "GraphQLRequestError"
	| "NotFoundError"
	| "ParseError"
	| "PluginError"
	| "RateLimitError"
	| "TimeoutError"
	| "ValidationError";

function brandSymbol(brand: ErrorBrand): symbol {
	return Symbol.for(`@api-wrappers/api-core/${brand}`);
}

export function brandError(error: Error, brand: ErrorBrand): void {
	Object.defineProperty(error, brandSymbol(brand), { value: true });
}

export function hasBrand(error: unknown, brand: ErrorBrand): boolean {
	return (
		typeof error === "object" && error !== null && brandSymbol(brand) in error
	);
}
