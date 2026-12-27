import { brandError, hasBrand } from "./brand";

/** An unexpected error thrown inside a plugin hook. The original is `cause`. */
export class PluginError extends Error {
	readonly plugin: string;
	readonly hook: string;
	override readonly cause: unknown;

	constructor(plugin: string, hook: string, cause: unknown) {
		super(`Plugin "${plugin}" threw during "${hook}"`);
		this.name = "PluginError";
		this.plugin = plugin;
		this.hook = hook;
		this.cause = cause;
		brandError(this, "PluginError");
	}
}

/** Returns the error a plugin originally threw, or the error itself. */
export function unwrapPluginError(error: unknown): unknown {
	return hasBrand(error, "PluginError")
		? unwrapPluginError((error as PluginError).cause)
		: error;
}
