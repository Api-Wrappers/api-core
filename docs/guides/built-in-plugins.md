# Built-In Plugins

Plugins can be listed in any order. Each belongs to a
[phase](plugins.md#phases), which decides when it runs.

## Auth

Adds an auth header before each attempt.

```ts
import { createAuthPlugin } from "@api-wrappers/api-core";

createAuthPlugin("static-token");
createAuthPlugin(() => process.env.API_TOKEN);
createAuthPlugin({
	getToken: () => process.env.API_KEY,
	headerName: "x-api-key",
	scheme: null,
});
```

The default header is `authorization: Bearer <token>`.

To recover from a revoked token, drop it in `onUnauthorized`:

```ts
import { createAuthPlugin } from "@api-wrappers/api-core";

declare const tokens: { get(): Promise<string>; clear(): void };

createAuthPlugin({
	getToken: () => tokens.get(),
	onUnauthorized: () => tokens.clear(),
});
```

After a 401 the request is sent once more with a new token. Requests that fail
together share one `onUnauthorized` call. This also applies to POST, because a
401 means nothing was done.

## Retry

See [Retries](conditional-retries.md).

## Timeout

```ts
import { createTimeoutPlugin } from "@api-wrappers/api-core";

createTimeoutPlugin({ timeoutMs: 30_000 });
```

Prefer `ClientConfig.timeoutMs` for a fixed value. A `timeoutMs` passed with a
request wins over both.

## Rate Limit

Use this when you know the limits in advance:

```ts
import { createRateLimitPlugin } from "@api-wrappers/api-core";

createRateLimitPlugin({ maxConcurrent: 4, minTimeMs: 250 });
createRateLimitPlugin({ maxRequestsPerInterval: 30, intervalMs: 60_000 });
```

## Header Rate Limit

Use this when the API reports its limits in response headers. Each request takes
one from the reported budget, and waits for the reset when none is left.

```ts
import { createHeaderRateLimitPlugin } from "@api-wrappers/api-core";

createHeaderRateLimitPlugin({
	remainingHeader: "x-ratelimit-remaining",
	resetHeader: "x-ratelimit-reset",
	resetFormat: "unix-seconds",
	initialLimit: 30,
	windowMs: 60_000,
});
```

- `initialLimit` holds back the first burst, before any response has arrived.
- `windowMs` is for APIs that do not send a reset header.
- A wait longer than `maxWaitMs` (60 seconds) throws `RateLimitError`.

## Sharing A Limiter

Limits usually belong to an account or IP address, not to one client. Register
the same instance on every client that shares the limit:

```ts
import {
	createAuthPlugin,
	createClient,
	createRateLimitPlugin,
} from "@api-wrappers/api-core";

const limiter = createRateLimitPlugin({
	maxRequestsPerInterval: 4,
	intervalMs: 1_000,
});

const clientFor = (token: string) =>
	createClient({
		baseUrl: "https://api.example.com",
		plugins: [limiter, createAuthPlugin(token)],
	});
```

## Cache

Stores successful responses, and lets identical requests made at the same time
share one network call.

```ts
import { createCachePlugin, createClient } from "@api-wrappers/api-core";

const cache = createCachePlugin({
	ttlMs: 60_000,
	staleWhileRevalidateMs: 300_000,
});
const client = createClient({
	baseUrl: "https://api.example.com",
	plugins: [cache],
});
```

After `ttlMs`, an entry is still served for `staleWhileRevalidateMs` while a new
one is fetched in the background.

Per request:

```ts
await client.get("/users/1", { cache: false });
await client.get("/users/1", { cache: { reload: true } });
await client.get("/users/1", { cache: { ttlMs: 5_000 } });
```

### Several users

The default key covers the URL, body, and every request header, so requests with
different credentials never share an entry. List headers that do not affect the
response in `ignoreHeaders`, or they will cause needless misses.

An explicit `cacheKey` is used exactly as given. Include the user for private
data:

```ts
const userId = 1;

await client.get("/me", { cacheKey: `me:${userId}` });
```

### Invalidation

```ts
import { createCachePlugin } from "@api-wrappers/api-core";

const cache = createCachePlugin(); // the one you gave the client

await client.get("/users/1", { tags: ["user"], cacheKey: "user:1" });
await cache.invalidate("user:1");
await cache.invalidateByTag("user");
```

For generated keys, `requestWithResponse` returns the key as
`meta["cache.key"]`.

### What is not cached

Failed responses, GraphQL responses with errors, `cache-control: no-store`,
streamed responses, and requests whose body is a form with files, a blob, or a
stream.

### Other stores

The default `MemoryStore` keeps 1,000 entries and drops the least recently used.
Implement `CacheStore` for a shared store. Entries are JSON-safe unless you
cache binary responses:

```ts
import type { CacheEntry, CacheStore } from "@api-wrappers/api-core";

declare const redis: {
	get(key: string): Promise<string | null>;
	set(key: string, value: string): Promise<unknown>;
	set(key: string, value: string, unit: "PX", ms: number): Promise<unknown>;
	del(key: string): Promise<unknown>;
	flushdb(): Promise<unknown>;
};

const redisStore: CacheStore = {
	async get(key) {
		const value = await redis.get(key);
		return value === null ? null : (JSON.parse(value) as CacheEntry);
	},
	async set(key, entry, ttlMs) {
		const value = JSON.stringify(entry);
		await (ttlMs === undefined
			? redis.set(key, value)
			: redis.set(key, value, "PX", ttlMs));
	},
	async delete(key) {
		await redis.del(key);
	},
	async clear() {
		await redis.flushdb();
	},
};
```

Add `deleteByTag` to support `invalidateByTag`. When a store throws during a
request, the error is logged and the network is used.

## Logger

```ts
import { createLoggerPlugin } from "@api-wrappers/api-core";

createLoggerPlugin({ logRequest: true, logResponse: true, logError: true });
```

Uses the client's logger unless you pass one. Query strings are left out,
because they often hold API keys. Bodies are left out unless you ask for them:

```ts
import { createLoggerPlugin } from "@api-wrappers/api-core";

createLoggerPlugin({
	logBody: true,
	redactBody: () => ({ token: "[redacted]" }),
});
```
