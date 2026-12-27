# Exports

## Client

- `createClient`
- `BaseHttpClient`
- `RequestOptions`
- `ResponseType`
- `ApiResponse`
- `ClientConfig`
- `LoggerInterface`
- `RetryConfig`
- `RetryOverrides`
- `CacheRequestOptions`
- `SchemaOptions`

## Context

- `RequestContext`
- `ResponseContext`

## Errors

- `ApiError`
- `ApiErrorDetails`
- `responseErrorDetails`
- `AuthError`
- `NotFoundError`
- `ParseError`
- `PluginError`
- `RateLimitError`
- `ValidationError`
- `TimeoutError`
- `GraphQLRequestError`
- `ApiCoreError`
- `isApiCoreError`
- `isApiError`
- `isAuthError`
- `isNotFoundError`
- `isParseError`
- `isPluginError`
- `isValidationError`
- `unwrapPluginError`
- `isGraphQLRequestError`
- `isRateLimitError`
- `isTimeoutError`

## Plugin System

- `ApiPlugin`
- `PluginManager`
- `PluginHost`
- `PluginPhase`
- `RetryEvent`

## Built-In Plugins

- `createAuthPlugin`
- `AuthPluginOptions`
- `createCachePlugin`
- `CachePlugin`
- `CachePluginOptions`
- `CacheStore`
- `CacheEntry`
- `MemoryStore`
- `MemoryStoreOptions`
- `createHeaderRateLimitPlugin`
- `HeaderRateLimitPlugin`
- `HeaderRateLimitPluginOptions`
- `HeaderRateLimitState`
- `RateLimitResetFormat`
- `createLoggerPlugin`
- `LoggerPluginOptions`
- `createRateLimitPlugin`
- `RateLimitPluginOptions`
- `createRetryPlugin`
- `RetryPluginOptions`
- `createTimeoutPlugin`
- `TimeoutPluginOptions`

## GraphQL

Also available from `@api-wrappers/api-core/graphql`.

- `gql`
- `dedupeGraphQLFragmentDefinitions`
- `graphqlWithResponse`
- `GraphQLApiResponse`
- `GraphQLClientLike`
- `createGraphQLRequester`
- `CreateGraphQLRequesterOptions`
- `GraphQLRequester`
- `GraphQLRequesterOptions`
- `GraphQLErrorDetail`
- `GraphQLRequestOptions`
- `GraphQLResponse`
- `GraphQLTransportOptions`

## Transport

- `Transport`
- `FetchLike`
- `createFetchTransport`
- `fetchTransport`

## Shared Types

- `HttpMethod`
- `HeaderInput`
- `MaybePromise`
- `QueryParams`
- `QueryPrimitive`
- `QueryValue`
- `StandardSchema`
- `ValidationIssue`

## Utilities

- `buildUrl`
- `isPlainObject`
- `mergeHeaders`
- `paginate`
- `Paginator`
- `PaginateOptions`
- `resolveUrl`
- `sleep`

## Testing

From `@api-wrappers/api-core/testing` only.

- `createMockTransport`
- `MockTransport`
- `MockReply`
- `MockHandler`
- `jsonResponse`
