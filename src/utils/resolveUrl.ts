/**
 * Joins a client base URL and request path without requiring callers to keep
 * slashes perfectly aligned. Absolute request URLs are returned unchanged.
 */
export function resolveUrl(baseUrl: string, path: string): string {
	if (isAbsoluteUrl(path)) return path;

	const base = baseUrl.replace(/\/+$/, "");
	const next = path.replace(/^\/+/, "");

	return next ? `${base}/${next}` : base;
}

export function isAbsoluteUrl(value: string): boolean {
	return /^[a-z][a-z\d+\-.]*:\/\//i.test(value);
}
