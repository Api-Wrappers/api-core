import type { RequestContext } from "../context/RequestContext";
import { requestErrorDetails } from "../errors/createResponseError";
import { ParseError } from "../errors/ParseError";
import { isJsonContentType } from "../utils/isJsonContentType";

export interface ReadBodyResult {
	body: unknown;
	/** Set when a successful response is not valid JSON. */
	error?: ParseError;
}

/** Reads and parses a body. Rejects only when the connection fails. */
export async function readBody(
	response: Response,
	ctx: RequestContext,
): Promise<ReadBodyResult> {
	const type =
		(response.ok ? ctx.responseType : ctx.errorResponseType) ?? "auto";
	if (type === "stream") return { body: response.body };
	if (type === "arrayBuffer") return { body: await response.arrayBuffer() };
	if (type === "blob") return { body: await response.blob() };

	const text = await response.text();
	if (type === "text") return { body: text };
	if (!text) return { body: undefined };
	if (
		type === "auto" &&
		!isJsonContentType(response.headers.get("content-type"))
	) {
		return { body: text };
	}

	try {
		return { body: JSON.parse(text) };
	} catch (err) {
		// Proxies often send HTML error pages labelled as JSON. The status
		// matters more than the body there.
		if (!response.ok) return { body: text };
		return {
			body: text,
			error: new ParseError(
				response.status,
				text,
				err,
				requestErrorDetails(response, ctx),
			),
		};
	}
}

/**
 * Keeps a streamed body cancellable by the caller after the request itself has
 * finished.
 */
export function followSignal(
	response: Response,
	signal: AbortSignal | undefined,
): Response {
	if (!signal || !response.body) return response;
	const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
	// The reader of `readable` receives the same error.
	response.body.pipeTo(writable, { signal }).catch(() => {});
	return new Response(readable, response);
}
