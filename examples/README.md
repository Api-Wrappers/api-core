# Examples

| Example | Shows |
| --- | --- |
| [github-client.ts](./github-client.ts) | A client class with login, rate limits, paging, and errors |
| [graphql.ts](./graphql.ts) | A typed GraphQL query with variables, and its errors |
| [custom-plugin.ts](./custom-plugin.ts) | A plugin that measures requests, tried out on a mock transport |

From this repository, build the package first:

```bash
bun install
bun run build
bun examples/github-client.ts
```

They need no credentials. In your own project, install `@api-wrappers/api-core` and copy a file.

More snippets are in [Recipes](../docs/examples.md).
