# Error Handling

| Error | When it is thrown | Useful fields |
| --- | --- | --- |
| `ApiError` | Any failed response. Base class of the next five | `status`, `responseBody`, `headers`, `method`, `url` |
| `AuthError` | 401 or 403 | |
| `NotFoundError` | 404 | |
| `RateLimitError` | 429, or a rate limiter that would wait too long | `retryAfterMs` |
| `ParseError` | A successful response that is not valid JSON | `responseBody` is the raw text |
| `GraphQLRequestError` | A GraphQL response with `errors`, whatever its status except 429 | `graphqlErrors`, `partialData` |
| `TimeoutError` | `timeoutMs` or `deadlineMs` ran out | |
| `ValidationError` | A response did not match its `schema` | `issues` |
| `PluginError` | A plugin threw something unexpected | `plugin`, `hook`, `cause` |

An aborted request rejects with the signal's reason. A failed connection rejects
with the error from `fetch`.

## Handling Errors

Use the guards. Unlike `instanceof`, they work when two versions of `api-core`
are installed. Check specific errors before `isApiError`.

```ts
import {
	isApiError,
	isNotFoundError,
	isRateLimitError,
	isTimeoutError,
} from "@api-wrappers/api-core";

try {
	await client.get("/resource");
} catch (error) {
	if (isNotFoundError(error)) {
		console.log("missing");
	} else if (isRateLimitError(error)) {
		console.log("retry after", error.retryAfterMs);
	} else if (isTimeoutError(error)) {
		console.log("timed out");
	} else if (isApiError(error)) {
		console.log(error.status, error.responseBody);
	} else {
		throw error;
	}
}
```

## Errors In Successful Responses

Some APIs answer 200 with an error in the body. `detectError` turns that into a
thrown error, which is also kept out of the cache:

```ts
import { ApiError } from "@api-wrappers/api-core";

await client.get("/item", {
	detectError: ({ parsedBody, response }) => {
		const body = parsedBody as { success?: boolean; message?: string };
		if (body.success !== false) return undefined;
		return new ApiError(body.message ?? "Failed", response.status, body);
	},
});
```

For a failed response, `ctx.error` holds the default error. Return nothing to
keep it.

## Logging Errors

`error.url` has no query string, and `JSON.stringify(error)` leaves out headers
and body. Those are still on the error object, so take care when logging the
object itself.

## Plugin Errors

An unexpected error in `setup` is passed on as it is. In `beforeRequest`,
`afterResponse`, and `dispose` it is wrapped in a `PluginError`. Errors that
api-core defines, such as a `TimeoutError` from a token request, are not
wrapped.

```ts
import { unwrapPluginError } from "@api-wrappers/api-core";

try {
	await client.get("/users/1");
} catch (error) {
	console.error(unwrapPluginError(error));
}
```
