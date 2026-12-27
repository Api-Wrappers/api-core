# Recipes

For whole scripts, see [`examples/`](../examples/README.md).

## Log in with client credentials

Fetch a token when it is first needed, share it between requests, and replace it when the server rejects it:

```ts
import { createAuthPlugin, createClient } from "@api-wrappers/api-core";

const login = createClient({ baseUrl: "https://auth.example.com" });
let token: Promise<string> | undefined;

async function requestToken(): Promise<string> {
	const { access_token } = await login.post<{ access_token: string }>(
		"/oauth/token",
		new URLSearchParams({
			grant_type: "client_credentials",
			client_id: process.env.CLIENT_ID ?? "",
			client_secret: process.env.CLIENT_SECRET ?? "",
		}),
	);
	return access_token;
}

function getToken(): Promise<string> {
	token ??= requestToken().catch((error) => {
		token = undefined; // try again on the next request
		throw error;
	});
	return token;
}

const client = createClient({
	baseUrl: "https://api.example.com",
	plugins: [
		createAuthPlugin({
			getToken,
			onUnauthorized: () => {
				token = undefined;
			},
		}),
	],
});
```

## One client per user

Limits usually belong to an app or an IP address. Create those plugins once, and give each user a client of their own:

```ts
import {
	createAuthPlugin,
	createCachePlugin,
	createClient,
	createRateLimitPlugin,
} from "@api-wrappers/api-core";

const limiter = createRateLimitPlugin({
	maxRequestsPerInterval: 10,
	intervalMs: 1_000,
});
const cache = createCachePlugin({ ttlMs: 60_000 });

const clientFor = (token: string) =>
	createClient({
		baseUrl: "https://api.example.com",
		plugins: [limiter, cache, createAuthPlugin(token)],
	});
```

Users never share cache entries, because the token is part of the key.

## Page with a cursor

```ts
import { paginate } from "@api-wrappers/api-core";

interface EventPage {
	events: { id: string }[];
	next_cursor: string | null;
}

const events = paginate({
	start: "",
	fetchPage: (cursor) =>
		client.get<EventPage>("/events", {
			query: { cursor: cursor || undefined },
		}),
	getItems: (page) => page.events,
	getNext: (page) => page.next_cursor ?? undefined,
});

const all = await events.all();
```

## Create something exactly once

A POST is not retried, because the first one may have worked. If the API takes an idempotency key, it is safe to repeat:

```ts
await client.post(
	"/payments",
	{ amount: 500 },
	{
		idempotent: true,
		headers: { "idempotency-key": crypto.randomUUID() },
	},
);
```

Every attempt of the call sends the same key.

## Upload a file

```ts
const form = new FormData();
form.append("avatar", new Blob(["..."], { type: "image/png" }), "avatar.png");

await client.post("/users/1/avatar", form);
```

Leave out `content-type`: the runtime sets it, with the form's boundary.

## Stream a response

```ts
const body = await client.get<ReadableStream<Uint8Array> | null>("/export", {
	responseType: "stream",
});

if (body) {
	const decoder = new TextDecoder();
	for await (const chunk of body) {
		console.log(decoder.decode(chunk, { stream: true }));
	}
}
```

`timeoutMs` and `deadlineMs` end when the headers arrive. Pass a `signal` to stop the stream later.

## Cancel an outdated search

```ts
let current: AbortController | undefined;

async function search(term: string) {
	current?.abort();
	current = new AbortController();
	return client.get<User[]>("/users", {
		query: { name: term },
		signal: current.signal,
	});
}
```

## Measure requests

```ts
import type { ApiPlugin } from "@api-wrappers/api-core";

function timing(report: (route: string, ms: number) => void): ApiPlugin {
	const started = new WeakMap<object, number>();
	return {
		name: "timing",
		phase: "observe",
		beforeRequest(ctx) {
			if (ctx.attempt === 0) started.set(ctx.scope, performance.now());
		},
		onFinish(ctx) {
			const start = started.get(ctx.scope);
			if (start !== undefined) {
				report(`${ctx.method} ${ctx.path}`, performance.now() - start);
			}
		},
	};
}
```

The time includes retries and waiting for a rate limiter. See [Writing plugins](guides/plugins.md) for the hooks.

To see single network calls instead, wrap `fetch`. It runs after every plugin, and not at all for a cached response:

```ts
import { createClient, type FetchLike } from "@api-wrappers/api-core";

const tracedFetch: FetchLike = async (input, init) => {
	const start = performance.now();
	const response = await fetch(input, init);
	console.log(init?.method, response.status, performance.now() - start);
	return response;
};

const client = createClient({
	baseUrl: "https://api.example.com",
	fetch: tracedFetch,
});
```

Take care with what you log: headers and URLs can hold credentials, and bodies can hold personal data. `ctx.path` has no query string.
