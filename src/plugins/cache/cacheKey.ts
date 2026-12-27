import type { RequestContext } from "../../context/RequestContext";
import { buildUrl } from "../../utils/buildUrl";
import { isPlainObject } from "../../utils/isPlainObject";
import { redactUrl } from "../../utils/redactUrl";

/** Different on every request without affecting the response. */
const PER_REQUEST_HEADERS = [
	"baggage",
	"idempotency-key",
	"traceparent",
	"tracestate",
	"x-correlation-id",
	"x-request-id",
];

/**
 * Builds a key covering everything that can change the response. Headers, query
 * and body are hashed, so credentials never reach the store. Returns
 * `undefined` for bodies that cannot be compared, such as streams and forms.
 */
export function createKeyGenerator(
	ignoreHeaders: readonly string[] = [],
): (ctx: RequestContext) => Promise<string | undefined> {
	const ignored = new Set([
		...PER_REQUEST_HEADERS,
		...ignoreHeaders.map((name) => name.toLowerCase()),
	]);

	return async (ctx) => {
		const body = await describeBody(ctx.body);
		if (body === undefined) return undefined;
		const headers = Object.entries(ctx.headers)
			.filter(([name]) => !ignored.has(name))
			.sort(([a], [b]) => (a < b ? -1 : 1));
		const identity = JSON.stringify([
			buildUrl(ctx.url, ctx.query),
			headers,
			body,
			ctx.responseType ?? "auto",
		]);
		const hash = await sha256(new TextEncoder().encode(identity));
		return `${ctx.method}:${redactUrl(ctx.url)}:${hash}`;
	};
}

async function describeBody(
	body: unknown,
): Promise<readonly [type: string, value?: string] | undefined> {
	if (body === undefined) return ["none"];
	if (typeof body === "string") return ["text", body];
	if (body instanceof URLSearchParams) return ["form", body.toString()];
	if (body instanceof ArrayBuffer) {
		return ["bytes", await sha256(new Uint8Array(body))];
	}
	if (ArrayBuffer.isView(body)) {
		const { buffer, byteOffset, byteLength } = body;
		return [
			"bytes",
			await sha256(new Uint8Array(buffer, byteOffset, byteLength).slice()),
		];
	}
	if (isPlainObject(body) || Array.isArray(body)) {
		return ["json", JSON.stringify(body)];
	}
	return undefined;
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}
