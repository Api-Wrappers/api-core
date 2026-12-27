/** @module @api-wrappers/api-core/graphql */

export type {
	CreateGraphQLRequesterOptions,
	GraphQLRequester,
	GraphQLRequesterOptions,
} from "./createGraphQLRequester";
export { createGraphQLRequester } from "./createGraphQLRequester";
export type { GraphQLApiResponse, GraphQLClientLike } from "./executeGraphQL";
export { GraphQLRequestError } from "./GraphQLRequestError";
export { dedupeGraphQLFragmentDefinitions, gql } from "./gql";
export { graphqlWithResponse } from "./graphqlWithResponse";
export type {
	GraphQLErrorDetail,
	GraphQLRequestOptions,
	GraphQLResponse,
	GraphQLTransportOptions,
} from "./types";
