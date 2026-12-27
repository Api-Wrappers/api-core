import type { RequestContext } from "../context/RequestContext";
import type { ResponseContext } from "../context/ResponseContext";
import { isApiCoreError } from "../errors/guards";
import { PluginError } from "../errors/PluginError";
import type { LoggerInterface } from "../types/logger";
import type { ApiPlugin, PluginHost, PluginPhase, RetryEvent } from "./types";

const PHASE_ORDER: Record<PluginPhase, number> = {
	observe: 0,
	request: 1,
	auth: 2,
	cache: 3,
	limit: 4,
};

export class PluginManager {
	private readonly plugins: ApiPlugin[] = [];
	private readonly ready = new Set<ApiPlugin>();
	/** Plugins whose `beforeRequest` stage was reached, per request. */
	private readonly entered = new WeakMap<object, ApiPlugin[]>();

	/** @param logger - Receives errors thrown by notification hooks. */
	constructor(private readonly logger: LoggerInterface = console) {}

	register(plugin: ApiPlugin): void {
		if (plugin.enabled === false) return;
		this.plugins.push(plugin);
		this.plugins.sort((a, b) => phaseOrder(a) - phaseOrder(b));
	}

	getAll(): readonly ApiPlugin[] {
		return this.plugins;
	}

	/** True while a registered plugin has not been set up. */
	get needsSetup(): boolean {
		return this.plugins.some((plugin) => !this.ready.has(plugin));
	}

	/** Sets up plugins that are not ready yet, so a failed setup can be retried. */
	async setup(host: PluginHost): Promise<void> {
		for (const plugin of [...this.plugins]) {
			if (this.ready.has(plugin)) continue;
			await plugin.setup?.(host);
			this.ready.add(plugin);
		}
	}

	/** Runs `beforeRequest` from the outermost phase in, stopping at a synthetic response. */
	async beforeRequest(ctx: RequestContext): Promise<RequestContext> {
		const entered: ApiPlugin[] = [];
		this.entered.set(ctx.scope, entered);
		let current = ctx;
		for (const plugin of [...this.plugins]) {
			entered.push(plugin);
			try {
				current = (await plugin.beforeRequest?.(current)) ?? current;
			} catch (err) {
				throw toPluginError(plugin, "beforeRequest", err, current);
			}
			if (current.syntheticResponse) break;
		}
		return current;
	}

	/** Runs `afterResponse` from the innermost plugin that saw the request out. */
	async afterResponse(ctx: ResponseContext): Promise<ResponseContext> {
		const entered = this.entered.get(ctx.request.scope) ?? [];
		let current = ctx;
		for (const plugin of [...entered].reverse()) {
			try {
				current = (await plugin.afterResponse?.(current)) ?? current;
			} catch (err) {
				throw toPluginError(plugin, "afterResponse", err, current.request);
			}
		}
		return current;
	}

	onRetry(event: RetryEvent, ctx: RequestContext): Promise<void> {
		return this.notify("onRetry", (plugin) => plugin.onRetry?.(event, ctx));
	}

	onError(error: unknown, ctx: RequestContext): Promise<void> {
		return this.notify("onError", (plugin) => plugin.onError?.(error, ctx));
	}

	onFinish(ctx: RequestContext): Promise<void> {
		return this.notify("onFinish", (plugin) => plugin.onFinish?.(ctx));
	}

	/** Disposes every plugin, then throws an AggregateError if any failed. */
	async dispose(): Promise<void> {
		const errors: unknown[] = [];
		for (const plugin of [...this.plugins].reverse()) {
			try {
				await plugin.dispose?.();
			} catch (err) {
				errors.push(new PluginError(plugin.name, "dispose", err));
			}
		}
		this.ready.clear();
		if (errors.length > 0) {
			throw new AggregateError(errors, "Some plugins failed to dispose");
		}
	}

	/** One plugin failing here must not affect the request or other plugins. */
	private async notify(
		hook: string,
		call: (plugin: ApiPlugin) => unknown,
	): Promise<void> {
		for (const plugin of [...this.plugins]) {
			try {
				await call(plugin);
			} catch (err) {
				this.logger.error(
					`[api-core] Plugin "${plugin.name}" threw inside ${hook}:`,
					err,
				);
			}
		}
	}
}

function phaseOrder(plugin: ApiPlugin): number {
	return PHASE_ORDER[plugin.phase ?? "request"];
}

/** Aborts and api-core's own errors reach the caller as they are. */
function toPluginError(
	plugin: ApiPlugin,
	hook: string,
	err: unknown,
	ctx: RequestContext,
): unknown {
	const isAbort = ctx.signal?.aborted === true && err === ctx.signal.reason;
	return isAbort || isApiCoreError(err)
		? err
		: new PluginError(plugin.name, hook, err);
}
