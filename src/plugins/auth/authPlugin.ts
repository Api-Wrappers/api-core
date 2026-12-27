import type { ApiPlugin } from "../../plugin/types";
import type { MaybePromise } from "../../types/common";
import { raceAbort } from "../../utils/abort";
import type { AuthPluginOptions } from "./types";

type TokenInput =
	| string
	| (() => MaybePromise<string | null | undefined>)
	| AuthPluginOptions;

/**
 * Adds an auth token header before each attempt. The token can be static or
 * loaded per attempt, and replaced after a 401 with `onUnauthorized`.
 */
export function createAuthPlugin(input: TokenInput): ApiPlugin {
	const { getToken, onUnauthorized, ...options } = normalizeOptions(input);
	const headerName = (options.headerName ?? "authorization").toLowerCase();
	const scheme = options.scheme === undefined ? "Bearer" : options.scheme;

	// Counts refreshes, so a late 401 for an already replaced token is only
	// resent instead of throwing the new token away.
	let generation = 0;
	let refresh: Promise<void> | undefined;
	const sent = new WeakMap<object, { token: string; generation: number }>();
	const handled = new WeakSet<object>();

	return {
		name: "auth",
		phase: "auth",

		async beforeRequest(ctx) {
			const startedAt = generation;
			const token = await getToken();
			if (!token) return;
			sent.set(ctx.scope, { token, generation: startedAt });
			return {
				...ctx,
				headers: {
					...ctx.headers,
					[headerName]: scheme ? `${scheme} ${token}` : token,
				},
			};
		},

		async afterResponse(ctx) {
			const used = sent.get(ctx.request.scope);
			if (!onUnauthorized || !used || ctx.response.status !== 401) return;
			if (handled.has(ctx.request.scope)) return;
			handled.add(ctx.request.scope);

			if (used.generation === generation) {
				refresh ??= Promise.resolve()
					.then(() => onUnauthorized(used.token))
					.then(() => {
						generation++;
					})
					.finally(() => {
						refresh = undefined;
					});
				const pending = refresh;
				await raceAbort(() => pending, ctx.request.signal);
			}
			return { ...ctx, resend: true };
		},
	};
}

function normalizeOptions(input: TokenInput): AuthPluginOptions {
	if (typeof input === "string") return { getToken: () => input };
	if (typeof input === "function") return { getToken: input };
	return input;
}
