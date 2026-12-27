/** A problem reported by a schema or by a wrapper's own input checks. */
export interface ValidationIssue {
	readonly message: string;
	readonly path?: readonly (PropertyKey | { readonly key: PropertyKey })[];
}

/**
 * The part of the Standard Schema v1 interface api-core uses. Zod, Valibot and
 * ArkType schemas satisfy it. See https://standardschema.dev.
 */
export interface StandardSchema<TOutput = unknown> {
	readonly "~standard": {
		readonly version: 1;
		readonly vendor: string;
		readonly validate: (
			value: unknown,
		) => SchemaResult<TOutput> | Promise<SchemaResult<TOutput>>;
		readonly types?: { readonly input: unknown; readonly output: TOutput };
	};
}

type SchemaResult<TOutput> =
	| { readonly value: TOutput; readonly issues?: undefined }
	| { readonly issues: readonly ValidationIssue[] };
