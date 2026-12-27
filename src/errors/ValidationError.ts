import type { ValidationIssue } from "../types/standardSchema";
import { brandError } from "./brand";

/** Input or response data did not match what was expected. */
export class ValidationError extends Error {
	readonly issues: readonly ValidationIssue[];
	override readonly cause: unknown;

	constructor(
		message: string,
		issues: readonly ValidationIssue[] = [],
		cause?: unknown,
	) {
		super(message);
		this.name = "ValidationError";
		this.issues = issues;
		this.cause = cause;
		brandError(this, "ValidationError");
	}
}
