# Retries

Requests are not retried unless you set `retry` or add `createRetryPlugin`.

```ts
import { createClient } from "@api-wrappers/api-core";

const client = createClient({
	baseUrl: "https://api.example.com",
	retry: { maxAttempts: 3, delayMs: 300 },
});
```

Network failures, timeouts, and the statuses in `retriableStatusCodes` are
retried with exponential backoff. A `Retry-After` header replaces the backoff.
If it asks for more than `maxRetryAfterMs` (60 seconds), the request fails at
once and the error carries `retryAfterMs`.

## Which requests are retried

A write whose response was lost may still have happened, so only requests that
are safe to repeat are retried:

| Request | Retried |
| --- | --- |
| GET, HEAD, OPTIONS, PUT, DELETE | Yes |
| POST, PATCH | Only with `idempotent: true` |
| GraphQL query | Yes |
| GraphQL mutation | Only with `idempotent: true` |
| Any request with a `ReadableStream` body | Never |

Set `idempotent: false` on a request that should not be repeated even though its
method allows it, such as a DELETE that toggles something.

## Limits

`timeoutMs` limits each attempt. `deadlineMs` limits the whole call, including
queueing and waits between attempts:

```ts
await client.get("/report", { timeoutMs: 5_000, deadlineMs: 20_000 });
```

When the next wait would not fit in the deadline, the last error is thrown
instead of waiting for a timeout.

## Different policies per request

`createRetryPlugin` changes the policy for requests that match `when`:

```ts
import { createRetryPlugin } from "@api-wrappers/api-core";

createRetryPlugin({
	maxAttempts: 5,
	when: (ctx) => ctx.tags?.includes("background") === true,
});
```

Options you leave out come from `ClientConfig.retry`.
