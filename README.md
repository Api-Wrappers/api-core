<h1 align="center">@api-wrappers/api-core</h1>

<p align="center">
  The HTTP runtime for building typed API clients in TypeScript.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@api-wrappers/api-core"><img alt="npm version" src="https://img.shields.io/npm/v/@api-wrappers/api-core"></a>
  <a href="https://github.com/Api-Wrappers/api-core/blob/main/LICENSE"><img alt="license" src="https://img.shields.io/npm/l/@api-wrappers/api-core"></a>
  <a href="https://github.com/Api-Wrappers/api-core/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Api-Wrappers/api-core/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/Api-Wrappers/api-core/stargazers"><img alt="GitHub Repo stars" src="https://img.shields.io/github/stars/api-wrappers/api-core"></a>
</p>

Write the endpoints and types of your API client, and leave the rest to `api-core`: login, retries, timeouts, rate limits, caching, and errors, for REST and GraphQL.

- Retries never repeat a write unless you say it is safe.
- Follows the rate limits an API reports, and `Retry-After`.
- Caches responses, and identical requests share one call.
- Typed errors, with guards that work across package copies.
- A mock transport, so tests never touch the network.
- No dependencies.

It runs the [AniList](https://github.com/Api-Wrappers/anilist-wrapper), [TMDB](https://github.com/Api-Wrappers/tmdb-wrapper), and [IGDB](https://github.com/Api-Wrappers/igdb-wrapper) wrappers. For one or two requests, plain `fetch` is enough.

> Upgrading from 1.x? See [Migrating to 2.0](docs/guides/migrating-to-v2.md).

## Install

```bash
npm install @api-wrappers/api-core
```

Works with Node.js 22 or newer, Bun, browsers, and edge runtimes. Ships ESM and CommonJS with types.

## Quick start

```ts
import { createAuthPlugin, createClient } from "@api-wrappers/api-core";

interface User {
	id: number;
	name: string;
}

const client = createClient({
	baseUrl: "https://api.example.com/v1",
	timeoutMs: 10_000,
	retry: { maxAttempts: 3 },
	plugins: [createAuthPlugin(() => process.env.API_TOKEN)],
});

const user = await client.get<User>("/users/1");
const found = await client.get<User[]>("/users", { query: { name: "Ada" } });
await client.post("/users", { name: "Grace" });
```

To publish a client for others, extend `BaseHttpClient`. [Build a client](docs/getting-started.md) goes through it step by step.

## Plugins

| Plugin | |
| --- | --- |
| `createAuthPlugin` | Adds a token, and can replace it after a 401 |
| `createCachePlugin` | Caches responses, and joins identical requests |
| `createRateLimitPlugin` | Limits requests at once, or per interval |
| `createHeaderRateLimitPlugin` | Follows the limits an API reports in its headers |
| `createRetryPlugin` | Changes the retry policy for some requests |
| `createTimeoutPlugin` | Sets the timeout for each attempt |
| `createLoggerPlugin` | Logs requests, responses, retries, and errors |

List them in any order. See [Built-in plugins](docs/guides/built-in-plugins.md), or [write your own](docs/guides/plugins.md):

```ts
import type { ApiPlugin } from "@api-wrappers/api-core";

const clientId = (id: string): ApiPlugin => ({
	name: "client-id",
	beforeRequest: (ctx) => ({
		...ctx,
		headers: { ...ctx.headers, "client-id": id },
	}),
});
```

## Errors

```ts
import {
	isApiError,
	isNotFoundError,
	isRateLimitError,
} from "@api-wrappers/api-core";

try {
	await client.get("/users/1");
} catch (error) {
	if (isNotFoundError(error)) console.log("No such user");
	else if (isRateLimitError(error)) console.log(error.retryAfterMs);
	else if (isApiError(error)) console.log(error.status, error.responseBody);
	else throw error;
}
```

See [Error handling](docs/guides/error-handling.md) for every error.

## Paging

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
```

The cursor can be a page number, an offset, or a token.

## GraphQL

```ts
import { gql } from "@api-wrappers/api-core";

const data = await client.graphql<{ user: User }, { id: number }>("/graphql", {
	query: gql`
		query GetUser($id: Int!) {
			user(id: $id) { id name }
		}
	`,
	variables: { id: 1 },
});
```

Queries are retried and mutations are not. See [GraphQL](docs/guides/graphql.md).

## Testing

```ts
import { createClient } from "@api-wrappers/api-core";
import { createMockTransport, jsonResponse } from "@api-wrappers/api-core/testing";

const transport = createMockTransport([jsonResponse({ id: 1, name: "Ada" })]);
const client = createClient({ baseUrl: "https://api.example.com", transport });

await client.get("/users/1");
console.log(transport.requests[0]?.url);
```

Plugins, retries, and errors still run. See [Testing](docs/guides/testing.md).

## Docs

| | |
| --- | --- |
| [Build a client](docs/getting-started.md) | From the first request to a tested client class |
| [Requests](docs/guides/rest-requests.md) | Queries, bodies, validation, and response types |
| [GraphQL](docs/guides/graphql.md) | Typed operations, errors, and caching |
| [Built-in plugins](docs/guides/built-in-plugins.md) | Options of each plugin |
| [Writing plugins](docs/guides/plugins.md) | Phases, hooks, and state |
| [Retries](docs/guides/conditional-retries.md) | What is retried, and time limits |
| [Error handling](docs/guides/error-handling.md) | Every error, and how to check for it |
| [Testing](docs/guides/testing.md) | Answering without the network |
| [Recipes](docs/examples.md) | Token refresh, many users, uploads, and streaming |
| [Client](docs/reference/client.md), [configuration](docs/reference/configuration.md), and [exports](docs/reference/exports.md) | Reference |
| [Examples](examples/README.md) | Scripts you can run |
| [Migrating to 2.0](docs/guides/migrating-to-v2.md) | Every breaking change |
| [Roadmap](ROADMAP.md) and [Contributing](CONTRIBUTING.md) | |

Using an AI coding tool? Point it at [llms.txt](llms.txt).

## License

MIT. See [LICENSE](LICENSE).
