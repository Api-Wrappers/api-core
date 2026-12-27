/** Longest delay `setTimeout` accepts; anything larger fires immediately. */
export const MAX_TIMER_MS = 2 ** 31 - 1;

/** Resolves after `ms`, or rejects with the signal's reason when aborted. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) {
			reject(signal.reason);
			return;
		}

		let remaining = ms;
		let timer: ReturnType<typeof setTimeout>;
		const onAbort = () => {
			clearTimeout(timer);
			reject(signal?.reason);
		};
		const schedule = () => {
			const step = Math.min(remaining, MAX_TIMER_MS);
			remaining -= step;
			timer = setTimeout(() => {
				if (remaining > 0) {
					schedule();
					return;
				}
				signal?.removeEventListener("abort", onAbort);
				resolve();
			}, step);
		};

		signal?.addEventListener("abort", onAbort, { once: true });
		schedule();
	});
}
