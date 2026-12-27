# Migrating From 1.x To 2.0

Most code that only calls `createClient` and the request methods keeps working.
Check the first four sections; the rest matters if you write plugins, use the
cache, or match on error messages.

## Runtime

- Node 22 or newer. Bun, browsers, and edge runtimes are still supported.
- TypeScript is no longer a peer dependency.

## Writes are not retried

POST and PATCH are sent once, whatever goes wrong. In 1.x a retry policy could
create the same record several times. Mark the ones that are safe to repeat:

```ts
await client.post("/games", "fields name;", { idempotent: true });
```

`graphql()` retries queries but not mutations. Pass `idempotent: true` for a
mutation that is safe to repeat.

## Requests stay on your origin

An absolute URL on another origin throws, because the request would carry your
default headers and credentials. List the origins you trust:

```ts
import { createClient } from "@api-wrappers/api-core";

const client = createClient({
	baseUrl: "https://api.example.com",
	allowedOrigins: ["https://uploads.example.com"],
});
```

`baseUrl` can no longer contain a query string or fragment.

## Timeouts and waits

- `timeoutMs` now covers the response body, not only the headers. Raise it if
  you download large bodies, or use `responseType: "stream"`.
- `deadlineMs` is new and limits the whole call, retries and queueing included.
- `Retry-After` is followed exactly, on any retried status. One longer than 60
  seconds fails straight away; change that with `retry.maxRetryAfterMs`.
- Invalid timeouts, delays, and status codes throw when the client is created.
- `createFetchTransport` no longer handles `timeoutMs` itself. A custom
  transport only has to pass on `ctx.signal`.

## Errors

| 1.x | 2.0 |
| --- | --- |
| `Request failed with status 404` | `GET /users/1 failed with status 404` |
| `ApiError` for 401 and 403 | `AuthError`, still an `ApiError` |
| `ApiError` for 404 | `NotFoundError`, still an `ApiError` |
| `SyntaxError` for invalid JSON | `ParseError`, still an `ApiError` |
| `ApiError` for GraphQL errors on a 4xx or 5xx | `GraphQLRequestError` with the real `status` |
| `error.url` included the query | Query, fragment, and user info are removed |
| `JSON.stringify(error)` included headers and body | It has the name, message, status, method, and URL |

An error response with a broken JSON body now gives an `ApiError` with the raw
text, instead of hiding the status.

The guards (`isApiError` and friends) also work when two copies of `api-core`
are installed, where `instanceof` does not. Prefer them.

A GraphQL response without `data` or `errors` is rejected as an invalid
envelope.

## Requests

- `content-type: application/json` is only sent with a body.
- `head()` returns the response `Headers`. It always returned `undefined`.

## Plugins

`priority` is replaced by named phases. Pick the one that matches what the
plugin does:

| Phase | Purpose | 1.x built-ins |
| --- | --- | --- |
| `observe` | Logging, metrics | logger (10) |
| `request` (default) | Change the request or result | retry (5), timeout (1) |
| `auth` | Add credentials | auth (2) |
| `cache` | Answer without the network | cache (20) |
| `limit` | Wait for permission to send | rate limit (1), header rate limit (0) |

Other changes:

- `afterResponse` also sees `ctx.error`, which you can set or clear.
- `onError` runs once, with the error the caller gets. Use `onRetry` for failed
  attempts, and `onFinish` to release resources.
- After a plugin sets `syntheticResponse`, plugins further in are skipped.
- `setup` receives `{ logger, requestWithResponse }` instead of the client.
- Keep private state in a `WeakMap` keyed by `ctx.scope`. The built-in plugins
  no longer use `ctx.meta`. In place of `meta["retry.*"]`, set `ctx.retry`.
- `dispose()` runs for every plugin, then throws an `AggregateError` if any
  failed.
- Failures in a hook are `PluginError`s. `unwrapPluginError` returns the cause.
- `ApiPlugin.id` and `client.notifyError()` are removed. To turn a successful
  response into an error, use `detectError`.

## Cache

- Keys cover all request headers, the body, and `responseType`, so users no
  longer share entries. Keys are hashed: read yours from
  `meta["cache.key"]`, or set `cacheKey`.
- An explicit `cacheKey` caches any method, GraphQL included. It is used
  exactly as given, so include the user for private data.
- `CacheStore` holds `CacheEntry` objects, and `null` means a miss. Stores that
  serialise need no other change. Clear old entries when upgrading a shared
  store.
- `invalidateByTag` needs `CacheStore.deleteByTag`, which `MemoryStore` has.
- `MemoryStore` keeps at most 1,000 entries. Change it with `maxEntries`.

## Logging

- `LoggerInterface` requires `warn`.
- The logger plugin uses the client's logger by default, and leaves query
  strings out of URLs.
