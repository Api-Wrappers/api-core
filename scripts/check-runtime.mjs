/**
 * Exercises the built package on the current Node version against a real
 * server. The test suite runs on Bun, whose fetch differs in streaming uploads
 * and in how it reports aborted and dropped connections.
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import {
	createCachePlugin,
	createClient,
	isTimeoutError,
} from "../dist/index.mjs";

let drops = 0;
const server = createServer((req, res) => {
	const json = { "content-type": "application/json" };
	if (req.url === "/stall") {
		res.writeHead(200, json);
		res.write('{"a":');
		return;
	}
	if (req.url === "/drop" && drops++ === 0) {
		res.writeHead(200, { ...json, "content-length": "100" });
		res.write('{"a":');
		setTimeout(() => res.destroy(), 20);
		return;
	}
	let body = "";
	req.on("data", (chunk) => {
		body += chunk;
	});
	req.on("end", () => {
		res.writeHead(200, json);
		res.end(
			JSON.stringify({
				body,
				contentType: req.headers["content-type"] ?? null,
			}),
		);
	});
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const retry = { maxAttempts: 2, delayMs: 1 };
const client = createClient({ baseUrl, retry });
const encoder = new TextEncoder();

const checks = {
	"a GET has no content-type": async () => {
		assert.equal((await client.get("/")).contentType, null);
	},
	"a stalled body times out": async () => {
		await assert.rejects(client.get("/stall", { timeoutMs: 50 }), (err) =>
			isTimeoutError(err),
		);
	},
	"a stalled body can be aborted": async () => {
		const signal = AbortSignal.timeout(50);
		await assert.rejects(client.get("/stall", { signal }), {
			name: "TimeoutError",
		});
	},
	"a dropped connection is retried": async () => {
		assert.equal((await client.get("/drop")).body, "");
		assert.equal(drops, 2);
	},
	"a stream can be uploaded": async () => {
		const body = new ReadableStream({
			start(stream) {
				stream.enqueue(encoder.encode("hello"));
				stream.close();
			},
		});
		assert.equal((await client.post("/", body)).body, "hello");
	},
	"a streamed response can be aborted": async () => {
		const controller = new AbortController();
		const stream = await client.get("/stall", {
			responseType: "stream",
			signal: controller.signal,
		});
		const reader = stream.getReader();
		assert.equal(
			new TextDecoder().decode((await reader.read()).value),
			'{"a":',
		);
		const next = reader.read();
		controller.abort(new Error("stop"));
		await assert.rejects(next, /stop/);
	},
	"URLSearchParams bodies are cached separately": async () => {
		const cached = createClient({
			baseUrl,
			plugins: [createCachePlugin({ methods: ["POST"] })],
		});
		await cached.post("/", new URLSearchParams("q=a"));
		const second = await cached.post("/", new URLSearchParams("q=b"));
		assert.equal(second.body, "q=b");
	},
};

const timer = setTimeout(() => {
	console.error("Runtime checks hung");
	process.exit(1);
}, 10_000);
for (const [name, check] of Object.entries(checks)) {
	await check();
	console.log(`ok - ${name}`);
}
clearTimeout(timer);
server.closeAllConnections();
server.close();
console.log(
	`${Object.keys(checks).length} checks passed on Node ${process.version}`,
);
