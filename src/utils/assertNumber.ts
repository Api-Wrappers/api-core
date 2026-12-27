import { MAX_TIMER_MS } from "./sleep";

/** Throws unless `value` is unset or a positive number `setTimeout` can handle. */
export function assertPositive(name: string, value: number | undefined): void {
	if (value === undefined) return;
	if (!(value > 0 && value <= MAX_TIMER_MS)) {
		throw new RangeError(
			`${name} must be greater than 0 and at most ${MAX_TIMER_MS}, got ${value}`,
		);
	}
}

/** Throws unless `value` is unset or a finite number of at least 0. */
export function assertNonNegative(
	name: string,
	value: number | undefined,
): void {
	if (value === undefined) return;
	if (!(Number.isFinite(value) && value >= 0)) {
		throw new RangeError(`${name} must be a finite number >= 0, got ${value}`);
	}
}
