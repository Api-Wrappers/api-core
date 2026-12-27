<h1 align="center">@api-wrappers/api-core</h1>

<p align="center">
  Shared TypeScript HTTP runtime for API wrapper libraries.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@api-wrappers/api-core"><img alt="npm version" src="https://img.shields.io/npm/v/@api-wrappers/api-core"></a>
  <a href="https://github.com/Api-Wrappers/api-core/blob/main/LICENSE"><img alt="license" src="https://img.shields.io/npm/l/@api-wrappers/api-core"></a>
  <a href="https://github.com/Api-Wrappers/api-core/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Api-Wrappers/api-core/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/Api-Wrappers/api-core/stargazers"><img alt="GitHub Repo stars" src="https://img.shields.io/github/stars/api-wrappers/api-core"></a>
</p>

`@api-wrappers/api-core` is the shared runtime that powers the Api-Wrappers
package ecosystem. It gives wrapper packages a small, predictable foundation for
request execution, retries, timeouts, auth headers, caching, rate limiting,
GraphQL requests, custom transports, and plugin-based request/response
middleware.

This package exists so each wrapper does not need to reimplement fetch handling,
error parsing, retry behavior, timeout behavior, auth headers, cache hooks, or
test transports. Wrapper packages can focus on domain-specific endpoints and
types while sharing one maintained HTTP layer.

## Why use this?

- Keep REST and GraphQL wrappers on one consistent request pipeline.
- Reuse battle-tested auth, retry, timeout, cache, logger, and rate-limit
  plugins instead of rewriting them per API.
- Make wrapper clients easier to test by swapping `fetch` or the full
  `Transport`.
- Preserve strict TypeScript types while still handling unknown runtime errors
  through exported error classes and guards.
- Support Node, Bun, browsers, and edge runtimes without committing wrappers to
  one server environment.
- Give contributors one runtime contract to understand before improving any
  wrapper package.

## Used by

`api-core` is intended to be the foundation under Api-Wrappers packages such as:

- [`@api-wrappers/tmdb-wrapper`](https://github.com/Api-Wrappers/tmdb-wrapper)
- [`@api-wrappers/igdb-wrapper`](https://github.com/Api-Wrappers/igdb-wrapper)
- [`@api-wrappers/anilist-wrapper`](https://github.com/Api-Wrappers/anilist-wrapper)

## When should you use this directly?

Use `@api-wrappers/api-core` directly when you are building a typed API wrapper,
SDK, integration package, or internal service client and want shared HTTP
behavior without locking into a large framework. It is also useful when you need
a testable transport abstraction around `fetch`.

## When should you not use this?

Do not use this package when you only need one or two direct `fetch` calls, when
a provider's official SDK already covers your use case well, or when your
application needs generated clients from an OpenAPI or GraphQL schema as the
primary source of truth. `api-core` is a runtime foundation, not a schema
generator, endpoint catalog, or full application data-fetching framework.

## API Coverage

`api-core` covers the shared HTTP runtime concerns wrapper packages usually
need:

- Typed REST helpers: `get`, `post`, `put`, `patch`, `delete`, `head`,
  `options`, and `request`.
- `requestWithResponse` for wrappers that need response headers, status, or
  plugin metadata.
- GraphQL helper with typed `data` and `variables`.
- Plugins in named phases, with hooks for requests, responses, retries, errors,
  and cleanup.
- Built-in auth with token refresh, cache, logger, rate-limit, header
  rate-limit, retry, and timeout plugins.
- Retries that never repeat a write unless you say it is safe.
- Response validation with any Standard Schema library, and a `paginate` helper.
- Native `HeadersInit` support for default, per-request, and GraphQL headers.
- Type guards for ergonomic `unknown` error handling in TypeScript.
- Fetch transport with JSON bodies, raw string bodies, abort signals, and
  timeout handling.
- Response parsing for JSON, text, and binary payloads, plus raw streams.
- Query string support for primitives and repeated array values.
- ESM and CommonJS builds with TypeScript declarations.

## Runtime support

- Node 22 or newer, Bun, current browsers, and edge runtimes.
- TypeScript 5 or newer, if you use TypeScript.
- Upgrading from 1.x? See the
  [migration guide](docs/guides/migrating-to-v2.md).

## Installation

```bash
bun add @api-wrappers/api-core
```

```bash
npm install @api-wrappers/api-core
```

## Examples

### Basic REST request

```ts
import { createClient } from "@api-wrappers/api-core";

interface Movie {
	id: number;
	title: string;
}

interface MovieSearchResponse {
	page: number;
	results: Array<Movie>;
}

const client = createClient({
	baseUrl: "https://api.example.com/v1",
	defaultHeaders: { accept: "application/json" },
});

const movies = await client.get<MovieSearchResponse>("/search/movie", {
	query: {
		query: "Arrival",
		page: 1,
	},
});

console.log(movies.results[0]?.title);
```

### Auth plugin

```ts
import { createAuthPlugin, createClient } from "@api-wrappers/api-core";

const tokenStore: { accessToken?: string } = {
	accessToken: "provider-access-token",
};

const client = createClient({
	baseUrl: "https://api.example.com/v1",
	plugins: [
		createAuthPlugin({
			getToken: () => tokenStore.accessToken,
			headerName: "authorization",
			scheme: "Bearer",
		}),
	],
});

await client.get("/account");
```

The token is loaded for each request. Add `onUnauthorized` to replace a token
the server rejects and send the request once more.

### Retry plugin

```ts
import { createClient, createRetryPlugin } from "@api-wrappers/api-core";

const client = createClient({
	baseUrl: "https://api.example.com/v1",
	plugins: [
		createRetryPlugin({
			maxAttempts: 3,
			delayMs: 300,
			jitter: true,
			retriableStatusCodes: [429, 500, 502, 503, 504],
		}),
	],
});

await client.get("/temporarily-flaky-resource");
```

POST and PATCH are only retried with `idempotent: true`. See
[Retries](docs/guides/conditional-retries.md).

### Timeout plugin

```ts
import { createClient, createTimeoutPlugin } from "@api-wrappers/api-core";

const client = createClient({
	baseUrl: "https://api.example.com/v1",
	plugins: [createTimeoutPlugin({ timeoutMs: 10_000 })],
});

await client.get("/slow-report");
```

Requests that exceed the timeout throw `TimeoutError`. The limit applies to each
attempt and covers the response body. Use `deadlineMs` to limit the whole call.

### GraphQL request

```ts
import { createClient, gql } from "@api-wrappers/api-core";

interface ViewerQuery {
	Viewer: {
		id: number;
		name: string;
	};
}

const client = createClient({
	baseUrl: "https://graphql.example.com",
});

const data = await client.graphql<ViewerQuery>("/", {
	query: gql`
		query Viewer {
			Viewer {
				id
				name
			}
		}
	`,
});

console.log(data.Viewer.name);
```

### Custom fetch / transport

Use `fetch` when you only need to swap the fetch implementation:

```ts
import { createClient } from "@api-wrappers/api-core";
import type { FetchLike } from "@api-wrappers/api-core";

const tracedFetch: FetchLike = async (input, init) => {
	console.log("api-core request", input);
	return fetch(input, init);
};

const client = createClient({
	baseUrl: "https://api.example.com/v1",
	fetch: tracedFetch,
});
```

Use `transport` when tests or nonstandard runtimes need full execution control:

```ts
import { createClient } from "@api-wrappers/api-core";
import type { Transport } from "@api-wrappers/api-core";

interface EchoBody {
	url: string;
	method: string;
}

const testTransport: Transport = {
	async execute(ctx) {
		const body: EchoBody = {
			url: ctx.url,
			method: ctx.method,
		};

		return new Response(JSON.stringify(body), {
			headers: { "content-type": "application/json" },
		});
	},
};

const client = createClient({
	baseUrl: "https://api.example.com/v1",
	transport: testTransport,
});
```

## Quick Start

```ts
import {
	createAuthPlugin,
	createClient,
	createRetryPlugin,
	createTimeoutPlugin,
} from "@api-wrappers/api-core";

interface User {
	id: string;
	name: string;
}

const client = createClient({
	baseUrl: "https://api.example.com/v1",
	defaultHeaders: { accept: "application/json" },
	plugins: [
		createAuthPlugin(() => process.env.API_TOKEN),
		createRetryPlugin({ maxAttempts: 3, delayMs: 300 }),
		createTimeoutPlugin({ timeoutMs: 30_000 }),
	],
});

const user = await client.get<User>("/users/123");
```

`baseUrl` and request paths are slash-safe:

```ts
client.get("/users");
client.get("users");
```

Both work with `baseUrl: "https://api.example.com/v1/"`.

## Client Configuration

```ts
import { createClient } from "@api-wrappers/api-core";

const client = createClient({
	baseUrl: "https://api.example.com",
	defaultHeaders: {
		accept: "application/json",
	},
	timeoutMs: 10_000,
	retry: {
		maxAttempts: 2,
		delayMs: 250,
		jitter: true,
		retriableStatusCodes: [429, 500, 502, 503, 504],
	},
	plugins: [],
	logger: console,
});
```

| Option | Purpose |
| --- | --- |
| `baseUrl` | Base URL prepended to relative request paths. |
| `defaultHeaders` | Headers merged into every request. Per-request headers win. |
| `allowedOrigins` | Other origins that absolute request URLs may point to. |
| `timeoutMs` | Default timeout for each attempt, body included. |
| `deadlineMs` | Default limit for a whole call, retries included. |
| `retry` | Global retry policy. Can be overridden by `createRetryPlugin`. |
| `plugins` | Plugin list for auth, cache, logging, rate limiting, etc. |
| `transport` | Full request executor override, useful in tests. |
| `fetch` | Custom fetch implementation used by the default transport. |
| `logger` | Internal diagnostics logger. Defaults to `console`. |

## Requests

```ts
await client.get<SearchResult>("/search", {
	query: {
		q: "alien",
		page: 2,
		with_genres: [878, 12],
		skip: undefined,
	},
	headers: { accept: "application/json" },
	timeoutMs: 5_000,
	signal: abortController.signal,
	tags: ["search"],
	cacheKey: "search:alien:2",
});
```

Query values can be strings, numbers, booleans, nullish values, or arrays of
those primitives. `null` and `undefined` are skipped. Arrays are encoded as
repeated query parameters:

```txt
?with_genres=878&with_genres=12
```

### Request Methods

```ts
client.get<T>(path, options);
client.post<T>(path, body, options);
client.put<T>(path, body, options);
client.patch<T>(path, body, options);
client.delete<T>(path, options);
client.head(path, options); // returns Headers
client.options<T>(path, options);
client.request<T>(path, { method: "POST", body });
```

Plain objects and arrays are JSON encoded. Strings and native `BodyInit`
values are sent as-is, which supports APIs that expect text query languages.
`FormData`, `URLSearchParams`, blobs, and binary buffers are passed through
without a default `content-type` so the runtime can set the correct one,
including the multipart boundary:

```ts
const games = await client.post<Array<Game>>(
	"/games",
	"fields name,rating; limit 10;",
	{
		headers: {
			"content-type": "text/plain",
			accept: "application/json",
		},
	},
);
```

Binary responses can stay on the shared request path by selecting an explicit
response type:

```ts
const bytes = await client.post<ArrayBuffer>("/games.pb", query, {
	headers: { accept: "application/octet-stream" },
	responseType: "arrayBuffer",
});
```

### Response Metadata

Use `requestWithResponse` when a wrapper needs more than the parsed body:

```ts
const result = await client.requestWithResponse<MoviePage>("/movie/popular");

result.data;
result.response.status;
result.response.headers.get("x-ratelimit-remaining");
result.request.url;
result.meta["cache.served"];
```

## GraphQL

```ts
interface GetMediaQuery {
	Media: { id: number; title: { romaji: string } };
}

interface GetMediaVariables {
	id: number;
}

const data = await client.graphql<GetMediaQuery, GetMediaVariables>("/", {
	query: `
		query GetMedia($id: Int) {
			Media(id: $id) { id title { romaji } }
		}
	`,
	variables: { id: 1 },
	operationName: "GetMedia",
});

console.log(data.Media.title.romaji);
```

GraphQL uses the same transport, plugin lifecycle, timeout handling, and error
classes as REST requests. Queries are retried; mutations are not unless marked
`idempotent`.

## Built-In Plugins

| Plugin | Purpose |
| --- | --- |
| `createAuthPlugin` | Adds a token, and can refresh it after a 401. |
| `createCachePlugin` | Caches responses and joins identical requests. |
| `createRateLimitPlugin` | Limits concurrency, spacing, or requests per interval. |
| `createHeaderRateLimitPlugin` | Follows the limits an API reports in its headers. |
| `createRetryPlugin` | Changes the retry policy for matching requests. |
| `createTimeoutPlugin` | Sets the timeout from the plugin pipeline. |
| `createLoggerPlugin` | Logs requests, responses, retries, and errors. |

They can be listed in any order. See
[Built-in plugins](docs/guides/built-in-plugins.md) for options and examples.

## Pagination

```ts
import { paginate } from "@api-wrappers/api-core";

const movies = paginate({
	start: 1,
	fetchPage: (page) => client.get<MoviePage>("/movies", { query: { page } }),
	getItems: (page) => page.results,
	getNext: (page, number) =>
		number < page.total_pages ? number + 1 : undefined,
	maxItems: 100,
});

for await (const movie of movies) console.log(movie.title);
for await (const page of movies.pages()) console.log(page.results.length);
```

## Custom Plugins

```ts
import type { ApiPlugin } from "@api-wrappers/api-core";

export function createClientIdPlugin(clientId: string): ApiPlugin {
	return {
		name: "client-id",
		beforeRequest(ctx) {
			return {
				...ctx,
				headers: {
					...ctx.headers,
					"client-id": clientId,
				},
			};
		},
	};
}
```

Hooks may return a new context or `undefined` to keep the current one.

| Hook | When it runs |
| --- | --- |
| `setup(host)` | Once, before the first request. |
| `beforeRequest(ctx)` | Before each attempt. |
| `afterResponse(ctx)` | After each response, including error responses. |
| `onRetry(event, ctx)` | When a failed attempt will be repeated. |
| `onError(error, ctx)` | Once, with the error the caller gets. |
| `onFinish(ctx)` | Once, however the request ended. |
| `dispose()` | When `client.dispose()` is called. |

Read [docs/guides/plugins.md](docs/guides/plugins.md) for the full plugin
contract.

## Error Handling

```ts
import {
	isApiError,
	isGraphQLRequestError,
	isRateLimitError,
	isTimeoutError,
} from "@api-wrappers/api-core";

try {
	await client.get("/resource");
} catch (error) {
	if (isRateLimitError(error)) {
		console.log(error.retryAfterMs);
	} else if (isTimeoutError(error)) {
		console.log("timed out");
	} else if (isGraphQLRequestError(error)) {
		console.log(error.graphqlErrors);
	} else if (isApiError(error)) {
		console.log(error.status, error.responseBody);
	}
}
```

| Error | Meaning |
| --- | --- |
| `ApiError` | Any failed response. Base class of the next five. |
| `AuthError` | HTTP 401 or 403. |
| `NotFoundError` | HTTP 404. |
| `RateLimitError` | HTTP 429. Includes `retryAfterMs` when available. |
| `ParseError` | Successful response that is not valid JSON. |
| `GraphQLRequestError` | GraphQL response contained an `errors` array. |
| `TimeoutError` | `timeoutMs` or `deadlineMs` ran out. |
| `ValidationError` | Response did not match its `schema`. |

## Testing

```ts
import { createClient } from "@api-wrappers/api-core";
import { createMockTransport, jsonResponse } from "@api-wrappers/api-core/testing";

const transport = createMockTransport([jsonResponse({ id: 1 })]);
const client = createClient({ baseUrl: "https://api.example.com", transport });

await client.get("/users/1");
console.log(transport.requests[0]?.url);
```

Plugins, retries, and error handling still run. See
[Testing](docs/guides/testing.md).

## Package Exports

| Import | Contents |
| --- | --- |
| `@api-wrappers/api-core` | Everything except the testing helpers. |
| `@api-wrappers/api-core/graphql` | Only the GraphQL helpers and `gql`. |
| `@api-wrappers/api-core/testing` | `createMockTransport` and `jsonResponse`. |

All three ship as ESM and CommonJS with type declarations. See the
[full export list](docs/reference/exports.md).

## More Documentation

- [Documentation home](docs/README.md): recommended reading order and full docs
  map.
- [Getting started](docs/getting-started.md): install, create a client, and make
  the first request.
- [Examples](docs/examples.md): copy-pasteable REST, plugin, GraphQL,
  transport, and error-handling examples.
- [Migrating to 2.0](docs/guides/migrating-to-v2.md): every breaking change.
- [REST requests](docs/guides/rest-requests.md): methods, query params, request
  bodies, abort signals, and response metadata.
- [Built-in plugins](docs/guides/built-in-plugins.md): auth, retry, timeout,
  rate-limit, cache, and logger usage.
- [Client API reference](docs/reference/client.md): client methods and response
  shapes.
- [Roadmap](ROADMAP.md): runtime direction, priorities, and non-goals.
- [Contributing](CONTRIBUTING.md): local setup, review expectations, and
  validation commands.
- [Contributing ideas](docs/contributing-ideas.md): starter issue ideas for new
  contributors.

## Development

```bash
bun install
bun run verify
bun run check
bun run typecheck
bun test
bun run build
bun run pack:dry-run
bun run smoke:package
```

`dist` is generated by `tsdown`. The published package includes `dist`, `docs`,
`README.md`, `LICENSE`, `CHANGELOG.md`, `CONTRIBUTING.md`, `ROADMAP.md`, and
`package.json`. `bun run smoke:package` packs the project into a temporary
consumer and verifies ESM import and CommonJS require for every entry point.
`bun run check:runtime` runs the build on your Node version against a local
server, and `bun run size` checks bundle sizes.

## Release process

Maintainers release from `main` with Changesets. Add a changeset with
`bun run changeset`, merge the generated version PR, and the release workflow
will run validation, publish to npm with provenance, and create GitHub release
notes. See [.github/RELEASE.md](.github/RELEASE.md) for npm trusted publishing
settings and safe dry-run guidance.
