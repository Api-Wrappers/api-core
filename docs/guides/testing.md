# Testing

`@api-wrappers/api-core/testing` has a transport that answers without the
network. Plugins, retries, parsing, and errors still run.

```ts
import { expect } from "bun:test"; // or your test runner
import { createClient } from "@api-wrappers/api-core";
import { createMockTransport, jsonResponse } from "@api-wrappers/api-core/testing";

const transport = createMockTransport([
	jsonResponse({}, { status: 503 }),
	jsonResponse({ id: 1, name: "Ada" }),
]);
const client = createClient({
	baseUrl: "https://api.example.com",
	retry: { maxAttempts: 2, delayMs: 0 },
	transport,
});

const user = await client.get<User>("/users/1");
expect(user).toEqual({ id: 1, name: "Ada" });
expect(transport.requests).toHaveLength(2);
expect(transport.requests[0]?.url).toBe("https://api.example.com/users/1");
```

A list is used up in order, and an extra request fails the test. An `Error` in
the list rejects like a lost connection.

Pass a function to answer every request:

```ts
import { createMockTransport, jsonResponse } from "@api-wrappers/api-core/testing";

const transport = createMockTransport((request) =>
	request.url.endsWith("/missing")
		? jsonResponse({ message: "not found" }, { status: 404 })
		: jsonResponse({ ok: true }),
);
```

Timers use `setTimeout` and `Date.now()`, so your test runner's fake timers work
for backoff, timeouts, and cache expiry.
