import {
	executeGraphQL,
	type GraphQLApiResponse,
	type GraphQLClientLike,
} from "./executeGraphQL";
import type { GraphQLRequestOptions } from "./types";

export type { GraphQLApiResponse, GraphQLClientLike } from "./executeGraphQL";

/**
 * Like {@link BaseHttpClient.graphql}, but keeps the raw response, request
 * context, plugin metadata, and GraphQL extensions.
 */
export async function graphqlWithResponse<
	TData = unknown,
	TVariables extends object = Record<string, unknown>,
>(
	client: GraphQLClientLike,
	path: string,
	options: GraphQLRequestOptions<TVariables>,
): Promise<GraphQLApiResponse<TData>> {
	return executeGraphQL<TData, TVariables>(client, path, options);
}
