# Plugins

Plugins add behaviour around every request without repeating HTTP code in each
endpoint.

## Phases

`phase` decides where a plugin sits. `beforeRequest` runs from the top of this
table down, and `afterResponse` runs back up. Plugins in the same phase run in
the order they were registered.

| Phase | Purpose |
| --- | --- |
| `observe` | Logging, metrics, tracing |
| `request` (default) | Change the request or the parsed result |
| `auth` | Add credentials |
| `cache` | Answer without the network |
| `limit` | Wait for permission to use the network |

## Hooks

| Hook | When it runs |
| --- | --- |
| `setup(host)` | Once per client, before its first request |
| `beforeRequest(ctx)` | Before each attempt |
| `afterResponse(ctx)` | After each attempt that got a response, including errors |
| `onRetry(event, ctx)` | When an attempt failed and another will follow |
| `onError(error, ctx)` | Once, with the error the caller will get |
| `onFinish(ctx)` | Once, however the request ended |
| `dispose()` | When `client.dispose()` is called |

`beforeRequest` and `afterResponse` may return a new context. Returning nothing
keeps the current one. Errors thrown in `onRetry`, `onError`, and `onFinish` are
logged and do not affect the request.

Add plugins through `ClientConfig.plugins`, or later with `client.use(plugin)`.

## Example

```ts
import type { ApiPlugin } from "@api-wrappers/api-core";

export function createClientIdPlugin(clientId: string): ApiPlugin {
	return {
		name: "client-id",
		beforeRequest(ctx) {
			return { ...ctx, headers: { ...ctx.headers, "client-id": clientId } };
		},
	};
}
```

## Keeping State

`ctx` is copied as it passes through plugins, but `ctx.scope` is the same object
for the whole request, retries included. Use it as a `WeakMap` key. State stays
private to the plugin instance, and one instance can serve several clients.

```ts
import type { ApiPlugin } from "@api-wrappers/api-core";

interface Span {
	traceparent: string;
	addEvent(name: string, data: object): void;
	recordException(error: unknown): void;
	end(): void;
}

export function createTracingPlugin(tracer: {
	startSpan(name: string): Span;
}): ApiPlugin {
	const spans = new WeakMap<object, Span>();

	return {
		name: "tracing",
		phase: "observe",
		beforeRequest(ctx) {
			const span = spans.get(ctx.scope) ?? tracer.startSpan(ctx.method);
			spans.set(ctx.scope, span);
			return {
				...ctx,
				headers: { ...ctx.headers, traceparent: span.traceparent },
			};
		},
		onRetry({ attempt, delayMs }, ctx) {
			spans.get(ctx.scope)?.addEvent("retry", { attempt, delayMs });
		},
		onError(error, ctx) {
			spans.get(ctx.scope)?.recordException(error);
		},
		onFinish(ctx) {
			spans.get(ctx.scope)?.end();
		},
	};
}
```

`ctx.meta` is for values that other plugins should see. `meta` on the response
context is returned to the caller by `requestWithResponse`.

## Changing The Outcome

In `afterResponse`, `ctx.error` is the error the response will be thrown as, or
`undefined` for a success. Clear it to recover, or set it to fail:

```ts
import type { ApiPlugin } from "@api-wrappers/api-core";

const missingAsNull: ApiPlugin = {
	name: "missing-as-null",
	afterResponse(ctx) {
		if (ctx.response.status !== 404) return;
		return { ...ctx, error: undefined, parsedBody: null };
	},
};
```

For APIs that report errors inside a 200 response, `detectError` in the request
options is simpler.

Return `resend: true` to send the request once more without using up a retry.
That is how the auth plugin recovers from a 401.

## Answering Without The Network

Set `syntheticResponse` in `beforeRequest`. Plugins further in are skipped.

```ts
import type { ApiPlugin } from "@api-wrappers/api-core";

const snapshots = new Map<string, object>();

const offline: ApiPlugin = {
	name: "offline",
	phase: "cache",
	beforeRequest(ctx) {
		const saved = snapshots.get(ctx.url);
		if (!saved) return;
		return { ...ctx, syntheticResponse: Response.json(saved) };
	},
};
```
