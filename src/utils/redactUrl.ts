/**
 * Removes the parts of a URL that commonly carry secrets: query string,
 * fragment, and user info.
 */
export function redactUrl(url: string): string {
	return url
		.replace(/[?#].*$/s, "")
		.replace(/^([a-z][a-z\d+\-.]*:\/\/)[^/]*@/i, "$1");
}
