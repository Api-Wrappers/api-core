# Build a client

This guide builds a small client for the GitHub API. The finished version is in [`examples/github-client.ts`](../examples/github-client.ts).

```bash
npm install @api-wrappers/api-core
```

## 1. Send a request

```ts
import { createClient } from "@api-wrappers/api-core";

interface Repository {
	full_name: string;
	stargazers_count: number;
}

const client = createClient({ baseUrl: "https://api.github.com" });

const repo = await client.get<Repository>("/repos/oven-sh/bun");
console.log(repo.stargazers_count);
```

The type parameter describes the response, but nothing checks it at runtime. Pass a [`schema`](guides/rest-requests.md#validating-responses) when you need that.

In an app, `createClient` may be all you need. Continue if you want methods instead of paths.

## 2. Give it methods

Extend `BaseHttpClient` and set up what every request needs:

```ts
import {
	BaseHttpClient,
	createAuthPlugin,
	createHeaderRateLimitPlugin,
} from "@api-wrappers/api-core";
import type { ClientConfig, RequestOptions } from "@api-wrappers/api-core";

interface Repository {
	full_name: string;
	stargazers_count: number;
}

export interface GitHubOptions extends Omit<ClientConfig, "baseUrl"> {
	token?: string;
}

export class GitHub extends BaseHttpClient {
	constructor({ token, plugins = [], ...config }: GitHubOptions = {}) {
		super({
			timeoutMs: 10_000,
			retry: { maxAttempts: 3 },
			...config,
			baseUrl: "https://api.github.com",
			plugins: [
				createAuthPlugin(() => token),
				createHeaderRateLimitPlugin({
					remainingHeader: "x-ratelimit-remaining",
					resetHeader: "x-ratelimit-reset",
					resetFormat: "unix-seconds",
				}),
				...plugins,
			],
		});
	}

	repository(name: string, options?: RequestOptions): Promise<Repository> {
		return this.get(`/repos/${name}`, options);
	}
}
```

- Without a token, the auth plugin adds nothing.
- Taking the rest of `ClientConfig` lets people add a cache, a logger, or a test transport without more code from you.
- Taking `RequestOptions` last gives every method `signal`, `timeoutMs`, and `cache`.

## 3. Add paging

GitHub says in a `link` header whether there is another page. `requestWithResponse` gives you the headers next to the data:

```ts
import { BaseHttpClient, paginate } from "@api-wrappers/api-core";

interface Release {
	tag_name: string;
	published_at: string;
}

class GitHub extends BaseHttpClient {
	releases(name: string, maxItems?: number) {
		return paginate({
			start: 1,
			fetchPage: (page) =>
				this.requestWithResponse<Release[]>(`/repos/${name}/releases`, {
					query: { page, per_page: 100 },
				}),
			getItems: (page) => page.data,
			getNext: ({ response }, page) =>
				response.headers.get("link")?.includes('rel="next"')
					? page + 1
					: undefined,
			maxItems,
		});
	}
}

const github = new GitHub({ baseUrl: "https://api.github.com" });
for await (const release of github.releases("oven-sh/bun", 5)) {
	console.log(release.tag_name);
}
```

## 4. Export the errors

A failed request throws an error with the status and the response body. Export the guards, so people can check errors without installing `api-core`:

```ts
export {
	isApiError,
	isAuthError,
	isNotFoundError,
	isRateLimitError,
	isTimeoutError,
} from "@api-wrappers/api-core";
```

If your API explains errors in the body, or reports them in a 200 response, use [`detectError`](guides/error-handling.md#errors-in-successful-responses).

## 5. Test it

```ts
import { expect, test } from "bun:test";
import { BaseHttpClient, isNotFoundError } from "@api-wrappers/api-core";
import { createMockTransport, jsonResponse } from "@api-wrappers/api-core/testing";

test("a missing repository", async () => {
	const transport = createMockTransport([
		jsonResponse({ message: "Not Found" }, { status: 404 }),
	]);
	const github = new BaseHttpClient({
		baseUrl: "https://api.github.com",
		transport,
	});

	const error = await github.get("/repos/nobody/nothing").catch((e) => e);
	expect(isNotFoundError(error)).toBe(true);
	expect(transport.requests).toHaveLength(1);
});
```

## Next

- [Requests](guides/rest-requests.md) for bodies, queries, and files
- [Built-in plugins](guides/built-in-plugins.md) for caching and rate limits
- [Recipes](examples.md) for token refresh and clients shared by many users
