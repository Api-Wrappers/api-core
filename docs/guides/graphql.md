# GraphQL

`client.graphql()` sends a GraphQL operation through the same request pipeline
as REST calls. Auth, retry, timeout, rate-limit, cache, logging, and custom
plugins all still apply.

## Basic Query

```ts
const data = await client.graphql("/", {
	query: `
		query {
			Viewer { id name }
		}
	`,
});
```

Use `gql` when you want a familiar template tag for editor tooling without
adding a GraphQL parser dependency:

```ts
import { gql } from "@api-wrappers/api-core";

const GET_VIEWER = gql`
	query {
		Viewer { id name }
	}
`;

await client.graphql("/", {
	query: GET_VIEWER,
	signal: abortController.signal,
});
```

## Typed Query And Variables

```ts
interface GetMediaQuery {
	Media: {
		id: number;
		title: { romaji: string };
	};
}

interface GetMediaVariables {
	id: number;
}

const data = await client.graphql<GetMediaQuery, GetMediaVariables>("/", {
	query: `
		query GetMedia($id: Int) {
			Media(id: $id) {
				id
				title { romaji }
			}
		}
	`,
	variables: { id: 1 },
	operationName: "GetMedia",
});

data.Media.title.romaji;
```

## GraphQL Errors

GraphQL responses with an `errors` array throw `GraphQLRequestError`, even when
the response also contains partial data.

```ts
import { isGraphQLRequestError } from "@api-wrappers/api-core";

try {
	await client.graphql("/graphql", { query });
} catch (error) {
	if (isGraphQLRequestError(error)) {
		console.log(error.graphqlErrors);
		console.log(error.partialData);
	}
}
```

This applies whatever the HTTP status is, and `error.status` holds that status.
A 429 stays a `RateLimitError`. Other failures throw `ApiError` or
`TimeoutError`.

## Retries

Queries follow the client's retry policy. Mutations are sent once unless you
pass `idempotent: true`.

## Response Metadata

Use `graphqlWithResponse` when you need the raw response, request context, or
plugin metadata alongside the parsed `data`. It runs the same pipeline and
reports application errors to plugins through `onError`, just like
`client.graphql()`.

```ts
import { graphqlWithResponse } from "@api-wrappers/api-core";

const result = await graphqlWithResponse<GetMediaQuery>(client, "/graphql", {
	query: GET_MEDIA,
	variables: { id: 1 },
});

result.data.Media.title.romaji;
result.response.headers.get("x-ratelimit-remaining");
result.extensions;
```

## Caching GraphQL Requests

GraphQL requests are POST requests, so the cache plugin does not cache them by
default. An explicit `cacheKey` opts an operation in. The key is used exactly as
given, so include the user when the data is private. Responses with errors are
never cached.

```ts
await client.graphql<GetMediaQuery, GetMediaVariables>("/", {
	query: GET_MEDIA,
	variables: { id },
	cacheKey: `gql:GetMedia:${id}`,
	tags: ["media"],
});
```
