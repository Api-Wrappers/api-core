# Requests

```ts
const user = await client.get<User>("/users/1");
await client.post("/users", { name: "Ada" });
await client.put("/users/1", { name: "Ada" });
await client.patch("/users/1", { name: "Ada" });
await client.delete("/users/1");
```

`head()`, `options()`, and `request()`, which takes a `method`, are in the
[client reference](../reference/client.md).

`path` may start with `/` or omit it. Both are joined safely with `baseUrl`.
Absolute URLs work when they point to the `baseUrl` origin or one listed in
`allowedOrigins`. Others throw, so credentials are not sent to another host.

## Options

```ts
const controller = new AbortController();

await client.get("/movies", {
	query: {
		page: 1,
		language: "en-US",
		with_genres: [28, 12],
		ignored: undefined,
	},
	headers: {
		accept: "application/json",
	},
	timeoutMs: 10_000,
	signal: controller.signal,
	cacheKey: "movies:page:1",
	tags: ["movies"],
});
```

Arrays become repeated query parameters, and nullish values are skipped:
`?page=1&language=en-US&with_genres=28&with_genres=12`.

| Option | Description |
| --- | --- |
| `method` | HTTP method for `request`. Convenience methods set this for you. |
| `headers` | Per-request headers. These override `defaultHeaders`. |
| `body` | Request body. Objects/arrays are JSON encoded; strings and `BodyInit` values are sent as-is. |
| `query` | Query string values. Arrays become repeated query parameters. |
| `timeoutMs` | Limit for each attempt, response body included. |
| `deadlineMs` | Limit for the whole call, retries and queueing included. |
| `idempotent` | Whether the request is safe to repeat. Defaults to `false` for POST and PATCH. |
| `signal` | Cancels the request at any stage, including queueing and retry waits. |
| `cacheKey` | Exact cache key. Opts any method into caching. |
| `cache` | `false`, or `{ reload, ttlMs, staleWhileRevalidateMs }`. |
| `detectError` | Turns a response into an error, for APIs that report errors in a 200. |
| `schema` | Validates the result with a Standard Schema library and infers its type. |
| `tags` | Labels plugins can use for cache invalidation or metrics. |
| `responseType` | Override response parsing with `json`, `text`, `arrayBuffer`, `blob`, or `stream`. Defaults to `auto`. |
| `errorResponseType` | Override non-2xx body parsing. Defaults to `auto`. |

### `responseType` quick reference

| `responseType` | Returns | Common use case |
| --- | --- | --- |
| `auto` (default) | Parsed JSON for JSON content types, otherwise text | Most API calls where response format is standard and predictable. |
| `json` | Parsed JSON value | REST/GraphQL responses that always return structured JSON. |
| `text` | UTF-8 string | Plain text endpoints, HTML fragments, or server messages. |
| `arrayBuffer` | `ArrayBuffer` | File downloads, protobuf payloads, or any binary processing pipeline. |
| `blob` | `Blob` (when available) | Browser-first file handling, previews, and upload/download flows. |
| `stream` | `ReadableStream`, or `null` without a body | Large downloads and server-sent events. |

`timeoutMs` and `deadlineMs` stop applying to a streamed response once its
headers arrive. `signal` still cancels it.

## Validating Responses

Pass a schema from Zod, Valibot, ArkType, or any other Standard Schema library:

```ts
import { z } from "zod";

const UserSchema = z.object({ id: z.number(), name: z.string() });

const user = await client.get("/users/1", { schema: UserSchema });
user.name; // string
```

A response that does not match throws `ValidationError` with its `issues`.

## Headers

`headers` and `defaultHeaders` accept any `HeadersInit` shape: plain objects,
native `Headers`, or `[name, value]` tuples. Header names are normalized
case-insensitively before the request reaches plugins or transports.
`content-type: application/json` is applied as the lowest-priority default for
JSON-serialisable bodies; multipart and binary bodies (`FormData`,
`URLSearchParams`, `Blob`, buffers, streams) are left without a default so the
runtime can set the correct value.

## Multipart And Form Bodies

`FormData` and `URLSearchParams` bodies are passed straight to `fetch`, which
supplies the matching `content-type` — including the generated multipart
boundary:

```ts
const form = new FormData();
form.append("avatar", new Blob(["..."], { type: "image/png" }));

await client.post("/users/1/avatar", form);

await client.post(
	"/oauth/token",
	new URLSearchParams({ grant_type: "client_credentials" }),
);
```

## Response Metadata

Use `requestWithResponse` when the wrapper needs headers, status, request data,
or plugin metadata.

```ts
const result = await client.requestWithResponse<MoviePage>("/movie/popular");

result.data;
result.response.status;
result.response.headers.get("x-ratelimit-remaining");
result.request.url;
result.meta["cache.served"];
```

`requestWithResponse` has the same retry, timeout, parsing, plugin, and error
behavior as `request`.

## Text Body APIs

Some APIs expect a custom text query language rather than JSON. Pass a string
body and override `content-type`.

```ts
const games = await client.post<{ name: string }[]>(
	"/games",
	"fields name,rating; sort rating desc; limit 10;",
	{
		headers: {
			"content-type": "text/plain",
			accept: "application/json",
		},
	},
);
```

## Binary Responses

Use `responseType: "arrayBuffer"` for endpoints that return binary payloads
while still going through retries, plugins, timeouts, and the configured
transport.

```ts
const bytes = await client.post<ArrayBuffer>("/games.pb", "fields id;", {
	headers: { accept: "application/octet-stream" },
	responseType: "arrayBuffer",
});
```

## Custom Fetch Or Transport

Use `fetch` when you only need to swap the fetch implementation:

```ts
import { createClient } from "@api-wrappers/api-core";

const client = createClient({
	baseUrl: "https://api.example.com",
	fetch: (input, init) => {
		console.log("sending", input);
		return fetch(input, init);
	},
});
```

Use `transport` when you want full control over execution:

```ts
import { createClient } from "@api-wrappers/api-core";

const client = createClient({
	baseUrl: "https://api.example.com",
	transport: {
		execute: async (ctx) => Response.json({ url: ctx.url }),
	},
});
```

Pass `ctx.signal` on if the transport does real work. For tests, use
[`createMockTransport`](testing.md).
