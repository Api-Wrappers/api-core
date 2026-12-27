import { defineConfig } from "tsdown";

export default defineConfig({
	// One file per package.json export. Shared code lands in common chunks.
	entry: {
		index: "src/index.ts",
		graphql: "src/graphql/index.ts",
		testing: "src/testing/index.ts",
	},

	// Ship both ESM (for bundlers / modern Node / Bun) and CJS (for older
	// Node consumers that still require() packages).
	format: ["esm", "cjs"],

	// Generate .d.ts + .d.cts declaration files so TypeScript consumers
	// get types for whichever module format they load.
	dts: true,

	// Wipe dist/ before each build so stale artefacts never ship.
	clean: true,

	// Inline sourcemaps for debuggability; consumers can strip them later.
	sourcemap: true,

	// Drop dead code on the ESM output — keeps the bundle small for
	// wrappers that only use a subset of plugins.
	treeshake: true,

	// Every supported runtime (Node 22+, Bun, current browsers) handles this.
	target: "es2022",
});
