import type { BaseHttpClient } from "../client/BaseHttpClient";
import type { ApiResponse } from "../client/types";
import type { ResponseContext } from "../context/ResponseContext";
import { ApiError } from "../errors/ApiError";
import { requestErrorDetails } from "../errors/createResponseError";
import { isPlainObject } from "../utils/isPlainObject";
import { mergeHeaders } from "../utils/mergeHeaders";
import { GraphQLRequestError } from "./GraphQLRequestError";
import { isQueryOperation } from "./parseDefinitions";
import type {
	GraphQLErrorDetail,
	GraphQLRequestOptions,
	GraphQLResponse,
} from "./types";

export interface GraphQLApiResponse<TData> extends ApiResponse<TData> {
	/** Optional GraphQL response extensions returned by the server. */
	extensions?: Record<string, unknown>;
}

/** The client surface needed to run a GraphQL operation. */
export type GraphQLClientLike = Pick<BaseHttpClient, "requestWithResponse">;

/** Runs a GraphQL operation and unwraps the response envelope. */
export async function executeGraphQL<
	TData = unknown,
	TVariables extends object = Record<string, unknown>,
>(
	client: GraphQLClientLike,
	path: string,
	options: GraphQLRequestOptions<TVariables>,
): Promise<GraphQLApiResponse<TData>> {
	const { query, variables, operationName, headers, ...requestOptions } =
		options;

	const result = await client.requestWithResponse<GraphQLResponse<TData>>(
		path,
		{
			...requestOptions,
			method: "POST",
			body: {
				query,
				...(variables !== undefined && { variables }),
				...(operationName !== undefined && { operationName }),
			},
			headers: mergeHeaders(headers, { "content-type": "application/json" }),
			idempotent: options.idempotent ?? isQueryOperation(query, operationName),
			detectError: detectGraphQLError,
		},
	);

	return {
		...result,
		data: result.data.data as TData,
		extensions: result.data.extensions,
	};
}

/**
 * Finds the GraphQL failure in a response. Errors win even when partial data is
 * present; callers can read `partialData` from the error.
 */
function detectGraphQLError({
	parsedBody: body,
	request,
	response,
}: ResponseContext): ApiError | undefined {
	// Rate limiting keeps its own error type, which carries `retryAfterMs`.
	if (response.status === 429) return undefined;

	const errors = isPlainObject(body) ? body.errors : undefined;
	if (Array.isArray(errors) && errors.length > 0) {
		return new GraphQLRequestError(
			errors as GraphQLErrorDetail[],
			(body as GraphQLResponse).data,
			undefined,
			{
				...requestErrorDetails(response, request),
				status: response.status,
			},
		);
	}
	if (!response.ok) return undefined;

	const isEnvelope =
		isPlainObject(body) &&
		body.data !== undefined &&
		(errors === undefined || errors === null || Array.isArray(errors));
	return isEnvelope
		? undefined
		: new ApiError(
				"Invalid GraphQL response envelope",
				response.status,
				body,
				undefined,
				requestErrorDetails(response, request),
			);
}
