/**
 * Typechecks every TypeScript code block in README.md, llms.txt and docs/, and
 * examples/, against the package source, so documented examples keep compiling.
 *
 * Blocks may use `client` and the sample types in GLOBALS without declaring them.
 */
import {
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dir, "..");
const OUT_DIR = join(ROOT, ".doc-snippets");
const CODE_BLOCK = /```ts\n([\s\S]*?)```/g;
const GLOBALS = `import type { BaseHttpClient } from "@api-wrappers/api-core";
declare global {
	const client: BaseHttpClient;
	interface User { id: number; name: string }
	interface MoviePage { results: { title: string }[]; total_pages: number }
}
`;

const markdownFiles = readdirSync(join(ROOT, "docs"), { recursive: true })
	.map(String)
	.filter((name) => name.endsWith(".md"))
	.map((name) => join(ROOT, "docs", name));

rmSync(OUT_DIR, { recursive: true, force: true });
mkdirSync(OUT_DIR);
writeFileSync(join(OUT_DIR, "globals.d.ts"), GLOBALS);

const sources = new Map<string, string>();
for (const file of [
	join(ROOT, "README.md"),
	join(ROOT, "llms.txt"),
	...markdownFiles,
]) {
	const markdown = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
	for (const match of markdown.matchAll(CODE_BLOCK)) {
		const line = markdown.slice(0, match.index).split("\n").length;
		const name = `${String(sources.size + 1).padStart(3, "0")}.ts`;
		writeFileSync(join(OUT_DIR, name), `${match[1]}\nexport {};\n`);
		sources.set(name, `${relative(ROOT, file)}:${line}`);
	}
}

writeFileSync(
	join(OUT_DIR, "tsconfig.json"),
	JSON.stringify({
		extends: "../tsconfig.json",
		compilerOptions: {
			rootDir: "..",
			lib: ["ESNext", "DOM", "DOM.Iterable", "DOM.AsyncIterable"],
			paths: {
				"@api-wrappers/api-core": ["../src/index.ts"],
				"@api-wrappers/api-core/graphql": ["../src/graphql/index.ts"],
				"@api-wrappers/api-core/testing": ["../src/testing/index.ts"],
			},
		},
		include: ["./*.ts", "../examples/*.ts"],
		exclude: [],
	}),
);

const tsc = Bun.spawnSync(
	["bunx", "tsc", "-p", OUT_DIR, "--noEmit", "--pretty", "false"],
	{ cwd: ROOT },
);
rmSync(OUT_DIR, { recursive: true, force: true });

if (tsc.exitCode !== 0) {
	console.error(
		tsc.stdout
			.toString()
			.replace(
				/\.doc-snippets\/(\d{3}\.ts)\((\d+),\d+\)/g,
				(_, name: string, row: string) =>
					`${sources.get(name)} (snippet line ${row})`,
			),
	);
	process.exit(1);
}
console.log(`Typechecked ${sources.size} documentation snippets.`);
