import type { RequestOptions } from "../client/types";

/**
 * The shape of a single error object inside a GraphQL `errors` array,
 * as specified by the GraphQL over HTTP specification.
 *
 * @typeParam TAdditionalFields - Provider-specific top-level fields attached to
 * an error object, such as AniList's numeric `status` field.
 * @typeParam TExtensions - Shape of the standard GraphQL `extensions` field.
 */
export type GraphQLErrorDetail<
	TAdditionalFields extends object = Record<never, never>,
	TExtensions = Record<string, unknown>,
> = {
	/** Human-readable error message. */
	message: string;
	/**
	 * Path into the response `data` tree where the error occurred.
	 * Each element is a field name (string) or list index (number).
	 */
	path?: (string | number)[];
	/** Source locations in the document that triggered the error. */
	locations?: { line: number; column: number }[];
	/** Arbitrary extension data attached by the server. */
	extensions?: TExtensions;
} & TAdditionalFields;

/**
 * Raw response envelope returned by any spec-compliant GraphQL server.
 * `data` is absent on a request-level failure; `errors` is absent on
 * a fully successful response.
 */
export interface GraphQLResponse<
	TData = unknown,
	TError extends GraphQLErrorDetail = GraphQLErrorDetail,
> {
	data?: TData;
	errors?: TError[];
	extensions?: Record<string, unknown>;
}

/** Request settings that apply to GraphQL calls unchanged. */
export type GraphQLTransportOptions = Pick<
	RequestOptions,
	| "cache"
	| "cacheKey"
	| "deadlineMs"
	| "headers"
	| "idempotent"
	| "signal"
	| "tags"
	| "timeoutMs"
>;

/**
 * Options for {@link BaseHttpClient.graphql}. `idempotent` defaults to `true`
 * for queries and `false` for mutations.
 *
 * @typeParam TVariables - Shape of the variables object.
 */
export interface GraphQLRequestOptions<
	TVariables extends object = Record<string, unknown>,
> extends GraphQLTransportOptions {
	/**
	 * The GraphQL query or mutation document string.
	 * @example `query GetUser($id: ID!) { user(id: $id) { name } }`
	 */
	query: string;
	/** Variables to substitute into the document. */
	variables?: TVariables;
	/** Operation to execute when the document contains several. */
	operationName?: string;
}
