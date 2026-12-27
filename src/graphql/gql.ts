import { parseDefinitions } from "./parseDefinitions";

/**
 * Lightweight GraphQL template tag.
 *
 * This intentionally does not parse into a DocumentNode. It preserves the
 * query string while still giving GraphQL-aware tooling a familiar `gql` tag.
 */
export function gql(
	chunks: TemplateStringsArray,
	...values: unknown[]
): string {
	const source = chunks.reduce(
		(source, chunk, index) =>
			`${source}${chunk}${index in values ? String(values[index]) : ""}`,
		"",
	);

	return dedupeGraphQLFragmentDefinitions(source);
}

/**
 * Removes repeated, equivalent fragment definitions from a GraphQL document.
 * Conflicting definitions with the same fragment name throw instead of silently
 * changing the meaning of the operation.
 */
export function dedupeGraphQLFragmentDefinitions(source: string): string {
	const seen = new Map<string, string>();
	let result = "";
	let cursor = 0;

	for (const definition of parseDefinitions(source)) {
		const { kind, name, start, end, normalized } = definition;
		if (kind !== "fragment" || name === undefined) continue;

		const previous = seen.get(name);
		if (previous === undefined) {
			seen.set(name, normalized);
		} else if (previous === normalized) {
			result += source.slice(cursor, start);
			cursor = end + (/^\s*/.exec(source.slice(end))?.[0].length ?? 0);
		} else {
			throw new Error(`Conflicting GraphQL fragment definition: ${name}`);
		}
	}

	return result + source.slice(cursor);
}
