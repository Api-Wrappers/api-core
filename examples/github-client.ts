/**
 * The client from docs/getting-started.md, used on GitHub's public API.
 * Set GITHUB_TOKEN to raise the limit of 60 requests an hour.
 */
import {
	BaseHttpClient,
	type ClientConfig,
	createAuthPlugin,
	createHeaderRateLimitPlugin,
	isNotFoundError,
	paginate,
	type RequestOptions,
} from "@api-wrappers/api-core";

interface Repository {
	full_name: string;
	description: string | null;
	stargazers_count: number;
}

interface Release {
	tag_name: string;
	published_at: string;
}

interface GitHubOptions extends Omit<ClientConfig, "baseUrl"> {
	token?: string;
}

class GitHub extends BaseHttpClient {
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

const github = new GitHub({ token: process.env.GITHUB_TOKEN });

const repo = await github.repository("Api-Wrappers/api-core");
console.log(`${repo.full_name}: ${repo.description}`);

console.log("\nLatest releases");
for await (const release of github.releases(repo.full_name, 3)) {
	console.log(`- ${release.tag_name} (${release.published_at.slice(0, 10)})`);
}

try {
	await github.repository("Api-Wrappers/does-not-exist");
} catch (error) {
	if (!isNotFoundError(error)) throw error;
	console.log(`\n${error.message}`);
}
