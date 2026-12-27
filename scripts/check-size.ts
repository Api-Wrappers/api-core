/**
 * Bundles typical imports for the browser. Fails when one grows past its limit,
 * or when the package starts to need a Node built-in.
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const limits: { name: string; code: string; maxGzipBytes: number }[] = [
	{
		name: "gql",
		code: 'export { gql } from "../dist/graphql.mjs";',
		maxGzipBytes: 1_000,
	},
	{
		name: "createClient",
		code: 'export { createClient } from "../dist/index.mjs";',
		maxGzipBytes: 7_000,
	},
	{
		name: "everything",
		code: 'export * from "../dist/index.mjs";',
		maxGzipBytes: 13_000,
	},
];

const dir = await mkdtemp(join(import.meta.dir, "../.size-"));
let failed = false;
try {
	for (const { name, code, maxGzipBytes } of limits) {
		const entry = join(dir, `${name}.mjs`);
		await writeFile(entry, code);
		const result = await Bun.build({
			entrypoints: [entry],
			target: "browser",
			minify: true,
		});
		const [output] = result.outputs;
		if (!output) throw new Error(`No output for ${name}`);
		const source = await output.text();
		const size = Bun.gzipSync(source).byteLength;
		const usesNode = /\b(?:from|require\()\s*["']node:/.test(source);
		if (size > maxGzipBytes || usesNode) failed = true;
		console.log(
			`${name}: ${size} B gzip (limit ${maxGzipBytes})${usesNode ? " - imports a Node built-in" : ""}`,
		);
	}
} finally {
	await rm(dir, { recursive: true, force: true });
}
if (failed) process.exit(1);
