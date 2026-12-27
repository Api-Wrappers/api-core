# Client API

## `createClient(config)`

Creates a `BaseHttpClient`.

```ts
import { createClient } from "@api-wrappers/api-core";

const client = createClient({
	baseUrl: "https://api.example.com",
});
```

## `BaseHttpClient`

Use `BaseHttpClient` directly when building wrapper-specific classes.

```ts
import { BaseHttpClient } from "@api-wrappers/api-core";

class MyApiClient extends BaseHttpClient {
	getUser(id: number) {
		return this.get<User>(`/users/${id}`);
	}
}
```

## Methods

| Method | Description |
| --- | --- |
| `request<T>(path, options)` | Execute a request and return the parsed body. |
| `requestWithResponse<T>(path, options)` | Execute a request and return body, response, request context, and metadata. |
| `get<T>(path, options)` | GET request. |
| `post<T>(path, body, options)` | POST request. |
| `put<T>(path, body, options)` | PUT request. |
| `patch<T>(path, body, options)` | PATCH request. |
| `delete<T>(path, options)` | DELETE request. |
| `head(path, options)` | HEAD request. Returns the response `Headers`. |
| `options<T>(path, options)` | OPTIONS request. |
| `graphql<TData, TVariables>(path, options)` | GraphQL POST request returning `data`. |
| `graphqlWithResponse<TData>(client, path, options)` | A function, not a method. Also returns the response. See [GraphQL](../guides/graphql.md#response-metadata). |
| `use(plugin)` | Add a plugin. It is set up before the next request. |
| `init()` | Initialize plugins. Called lazily before the first request. |
| `dispose()` | Run plugin cleanup hooks. |

## Response Parsing

Requests parse JSON automatically when the response content type is JSON and
fall back to text for other bodies. Pass `responseType` to override that:

```ts
await client.get<string>("/robots.txt", { responseType: "text" });
await client.post<ArrayBuffer>("/games.pb", "fields id;", {
	responseType: "arrayBuffer",
});
```

## `requestWithResponse<T>(path, options)`

Use `requestWithResponse` when you need more than just parsed data. Prefer
`request` for normal API calls, and choose `requestWithResponse` for wrappers,
instrumentation, caching decisions, or debugging where headers/status/request
context matter.

```ts
const result = await client.requestWithResponse<MoviePage>("/movie/popular");

result.data; // Parsed response body
result.response.status; // Raw status code
result.response.headers.get("x-ratelimit-remaining"); // Header access
result.request.url; // Resolved URL, without the query
result.meta["cache.served"]; // Plugin-provided metadata
```

## Cancellation

Pass `signal` to cancel a request at any stage: waiting for a rate limiter or a
shared cache request, connecting, reading the body, or waiting to retry. The
promise rejects with the signal's reason. A signal that has already aborted
never reaches the transport.

## `ApiResponse<T>`

Returned by `requestWithResponse`.

| Field | |
| --- | --- |
| `data` | The parsed body |
| `response` | The `Response`, for its status and headers |
| `request` | What was sent: method, URL, and headers |
| `meta` | Values from plugins, such as `cache.key` and `cache.served` |
