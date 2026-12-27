# Configuration

## Client

Passed to `createClient` or `BaseHttpClient`. Only `baseUrl` is required.

| Option | |
| --- | --- |
| `baseUrl` | Put in front of every path. No query string or fragment. |
| `allowedOrigins` | Other origins that absolute URLs may point to |
| `defaultHeaders` | Sent with every request |
| `plugins` | See [Built-in plugins](../guides/built-in-plugins.md) |
| `timeoutMs` | Limit for each attempt, response body included |
| `deadlineMs` | Limit for a whole call, retries and queueing included |
| `retry` | See [below](#retry). Without it, nothing is retried. |
| `logger` | For diagnostics and the logger plugin. Defaults to `console`. |
| `fetch` | Replaces the global `fetch` |
| `transport` | Replaces the network layer, and wins over `fetch` |

## Requests

`RequestOptions` are in [Requests](../guides/rest-requests.md#options).

GraphQL calls take `query`, `variables`, `operationName`, `headers`, `signal`,
`timeoutMs`, `deadlineMs`, `idempotent`, `cacheKey`, `cache`, and `tags`.

## Retry

| Option | Default | |
| --- | --- | --- |
| `maxAttempts` | required | Includes the first attempt, so `1` turns retries off |
| `delayMs` | `500` | First wait. It doubles after each attempt. |
| `jitter` | `true` | Shortens each wait by a random amount |
| `retriableStatusCodes` | `[429, 500, 502, 503, 504]` | |
| `maxRetryAfterMs` | `60_000` | Fails at once when `Retry-After` is longer |

See [Retries](../guides/conditional-retries.md) for which requests qualify.

## Headers and queries

Headers can be a plain object, a `Headers`, or `[name, value]` pairs. Names are
lowercased, and a request's headers win over the client's.

Query values are strings, numbers, booleans, or arrays of them. Nullish values
are skipped, and arrays become repeated parameters.

## Transport

A transport sends the request and returns a `Response`. Build on the default one
to change what happens around it:

```ts
import { fetchTransport, type Transport } from "@api-wrappers/api-core";

const transport: Transport = {
	async execute(ctx) {
		const response = await fetchTransport.execute(ctx);
		console.log(ctx.method, ctx.path, response.status);
		return response;
	},
};
```

One written from scratch has to add `ctx.query` to `ctx.url`, encode `ctx.body`,
and pass on `ctx.signal`, which the client aborts on timeouts and when the caller
cancels.
