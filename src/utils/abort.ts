import { TimeoutError } from "../errors/TimeoutError";

export interface AbortScope {
	readonly signal: AbortSignal;
	/** Clears the timer and stops following the parent signal. */
	release(): void;
}

/** A signal that aborts with its parent, or with a TimeoutError after `timeoutMs`. */
export function createAbortScope(
	parent: AbortSignal | undefined,
	timeoutMs: number | undefined,
	timeoutMessage: string,
): AbortScope {
	const controller = new AbortController();
	const follow = () => controller.abort(parent?.reason);
	if (parent?.aborted) follow();
	else parent?.addEventListener("abort", follow, { once: true });

	const timer =
		timeoutMs === undefined
			? undefined
			: setTimeout(
					() => controller.abort(new TimeoutError(timeoutMessage)),
					timeoutMs,
				);

	return {
		signal: controller.signal,
		release() {
			clearTimeout(timer);
			parent?.removeEventListener("abort", follow);
		},
	};
}

/**
 * Runs `start`, rejecting with the signal's reason as soon as it aborts even if
 * the underlying work ignores the signal. `start` is not called when the signal
 * has already aborted.
 */
export function raceAbort<T>(
	start: () => Promise<T>,
	signal: AbortSignal | undefined,
): Promise<T> {
	if (!signal) return start();
	return new Promise((resolve, reject) => {
		if (signal.aborted) {
			reject(signal.reason);
			return;
		}
		const onAbort = () => reject(signal.reason);
		signal.addEventListener("abort", onAbort, { once: true });
		start()
			.then(resolve, reject)
			.finally(() => signal.removeEventListener("abort", onAbort));
	});
}
