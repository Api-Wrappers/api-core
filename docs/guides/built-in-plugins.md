# Built-In Plugins

Plugins can be listed in any order. Each belongs to a
[phase](plugins.md#phases), which decides when it runs.

## Auth

Adds an auth header before each attempt.

```ts
createAuthPlugin("static-token");
createAuthPlugin(() => tokens.getAccessToken());
createAuthPlugin({
	getToken: () => apiKey,
	headerName: "x-api-key",
	scheme: null,
});
```

The default header is `authorization: Bearer <token>`.

To recover from a revoked token, drop it in `onUnauthorized`:

```ts
createAuthPlugin({
	getToken: () => tokens.getAccessToken(),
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
createTimeoutPlugin({ timeoutMs: 30_000 });
```

Prefer `ClientConfig.timeoutMs` for a fixed value. A `timeoutMs` passed with a
request wins over both.

## Rate Limit

Use this when you know the limits in advance:

```ts
createRateLimitPlugin({ maxConcurrent: 4, minTimeMs: 250 });
createRateLimitPlugin({ maxRequestsPerInterval: 30, intervalMs: 60_000 });
```

## Header Rate Limit

Use this when the API reports its limits in response headers. Each request takes
one from the reported budget, and waits for the reset when none is left.

```ts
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
const limiter = createRateLimitPlugin({ maxRequestsPerInterval: 4, intervalMs: 1_000 });

const clientFor = (token: string) =>
	createClient({ baseUrl, plugins: [limiter, createAuthPlugin(token)] });
```

## Cache

Stores successful responses, and lets identical requests made at the same time
share one network call.

```ts
const cache = createCachePlugin({
	ttlMs: 60_000,
	staleWhileRevalidateMs: 300_000,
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
await client.get("/me", { cacheKey: `me:${userId}` });
```

### Invalidation

```ts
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
createLoggerPlugin({ logRequest: true, logResponse: true, logError: true });
```

Uses the client's logger unless you pass one. Query strings are left out,
because they often hold API keys. Bodies are left out unless you ask for them:

```ts
createLoggerPlugin({
	logBody: true,
	redactBody: () => ({ token: "[redacted]" }),
});
```
