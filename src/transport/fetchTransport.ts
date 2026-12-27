import type { RequestContext } from "../context/RequestContext";
import { buildUrl } from "../utils/buildUrl";
import { isJsonContentType } from "../utils/isJsonContentType";
import { isPlainObject } from "../utils/isPlainObject";
import type { FetchLike, Transport } from "./types";

const defaultFetch: FetchLike = (input, init) => {
	return globalThis.fetch(input, init);
};

/**
 * Creates a {@link Transport} backed by the provided `fetch` function.
 * Use this when you need a polyfill or a custom fetch interceptor:
 *
 * ```ts
 * import nodeFetch from "node-fetch";
 * createClient({ fetch: nodeFetch as FetchLike });
 * // — or set it directly on the transport:
 * const transport = createFetchTransport(nodeFetch as FetchLike);
 * ```
 */
export function createFetchTransport(
	fetchFn: FetchLike = defaultFetch,
): Transport {
	return {
		async execute(ctx: RequestContext): Promise<Response> {
			const url = buildUrl(ctx.url, ctx.query);
			const init: RequestInit & { duplex?: "half" } = {
				method: ctx.method,
				headers: ctx.headers,
				signal: ctx.signal,
			};

			const hasBody =
				ctx.body !== undefined && ctx.method !== "GET" && ctx.method !== "HEAD";

			if (hasBody) {
				init.body = serializeRequestBody(ctx.body, ctx.headers);
				// Node's fetch refuses a stream body without this.
				if (ctx.body instanceof ReadableStream) init.duplex = "half";

				// Multipart and binary bodies must not advertise a JSON content
				// type. Strip a defaulted one so `fetch` can supply the correct
				// value, including the multipart boundary.
				if (
					bodyHasOwnContentType(ctx.body) &&
					isJsonContentType(ctx.headers["content-type"])
				) {
					const headers = { ...ctx.headers };
					delete headers["content-type"];
					init.headers = headers;
				}
			}

			return fetchFn(url, init);
		},
	};
}

/**
 * Default {@link Transport} backed by the global `fetch` API.
 *
 * Serialises the query and body, then calls `fetch` with `ctx.signal`. The
 * client owns timeouts and aborts that signal when one runs out.
 *
 * Replace this with a custom {@link Transport} in tests, or provide a custom
 * `fetch` function via {@link ClientConfig.fetch}.
 */
export const fetchTransport: Transport = createFetchTransport();

function serializeRequestBody(
	body: unknown,
	headers: Record<string, string>,
): BodyInit {
	if (isBodyInit(body)) return body;

	if (
		isPlainObject(body) ||
		Array.isArray(body) ||
		isJsonContentType(headers["content-type"])
	) {
		return JSON.stringify(body);
	}

	return String(body);
}

function isBodyInit(body: unknown): body is BodyInit {
	if (typeof body === "string") return true;
	return bodyHasOwnContentType(body);
}

/**
 * Body types whose content type is defined by the body itself — multipart
 * boundaries, URL-encoded forms, blobs, and binary buffers. Callers (or
 * `fetch`) must supply the matching `content-type`; api-core should not
 * default these bodies to `application/json`.
 */
export function bodyHasOwnContentType(body: unknown): boolean {
	if (body instanceof ArrayBuffer) return true;
	if (ArrayBuffer.isView(body)) return true;
	return (
		body instanceof Blob ||
		body instanceof FormData ||
		body instanceof URLSearchParams ||
		body instanceof ReadableStream
	);
}
