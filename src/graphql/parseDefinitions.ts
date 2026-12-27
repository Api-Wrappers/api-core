/** One top-level definition in a GraphQL document. */
export interface GraphQLDefinition {
	/** First word: `query`, `mutation`, `fragment`, ... Shorthand queries are `query`. */
	kind: string;
	name: string | undefined;
	start: number;
	/** Index just past the closing brace. */
	end: number;
	/** The definition without comments, commas, or meaningful whitespace. */
	normalized: string;
}

/** Comments, block strings, strings, names and numbers, then any other character. */
const TOKEN =
	/#[^\n\r]*|"""(?:\\"""|[\s\S])*?"""|"(?:\\.|[^"\\\n\r])*"|[_0-9A-Za-z]+|[^\s,\uFEFF]/g;

/**
 * Splits a document into its definitions. Only token boundaries and nesting are
 * looked at, so invalid documents are left for the server to reject.
 */
export function parseDefinitions(source: string): GraphQLDefinition[] {
	const definitions: GraphQLDefinition[] = [];
	let tokens: string[] = [];
	let start = 0;
	let depth = 0;

	for (const match of source.matchAll(TOKEN)) {
		const token = match[0];
		if (token.startsWith("#")) continue;
		if (tokens.length === 0) start = match.index;
		tokens.push(token);

		if (token === "{" || token === "(") depth++;
		if (token !== "}" && token !== ")") continue;
		depth--;
		// A brace inside parentheses closes a default value, not the definition.
		if (token !== "}" || depth > 0) continue;

		const [kind = "", name] = tokens;
		definitions.push({
			kind: kind === "{" ? "query" : kind,
			name: kind !== "{" && /^\w/.test(name ?? "") ? name : undefined,
			start,
			end: match.index + token.length,
			normalized: tokens.join(" "),
		});
		tokens = [];
		depth = 0;
	}
	return definitions;
}

/** Whether the operation that will run is a query, which is safe to repeat. */
export function isQueryOperation(
	source: string,
	operationName?: string,
): boolean {
	const operations = parseDefinitions(source).filter(
		({ kind }) => kind !== "fragment",
	);
	const selected =
		operationName === undefined
			? operations
			: operations.filter(({ name }) => name === operationName);
	return selected.length > 0 && selected.every(({ kind }) => kind === "query");
}
