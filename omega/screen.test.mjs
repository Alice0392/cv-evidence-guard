// The screen: start, kill, close the program, open it again, continue. And no other website may use it.
import test from "node:test"; import assert from "node:assert/strict"; import { spawn } from "node:child_process"; import { mkdtemp, readFile, readdir } from "node:fs/promises"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { fileURLToPath } from "node:url"; import { request } from "node:http";
const port = 4300 + Math.floor(Math.random() * 600), url = `http://localhost:${port}`, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const env = { ...process.env }; delete env.GEMINI_API_KEY; delete env.GOOGLE_API_KEY;
const up = (out) => new Promise((ok) => { const p = spawn(process.execPath, [fileURLToPath(new URL("screen.mjs", import.meta.url)), "--port", String(port), "--out", out], { env }); p.stdout.once("data", () => ok(p)); });
const down = (p) => new Promise((ok) => { p.once("close", ok); p.kill("SIGKILL"); });
const post = (path, data = {}, headers = {}) => fetch(url + path, { method: "POST", headers: { "content-type": "application/json", origin: url, ...headers }, body: JSON.stringify(data) });
const log = async (out) => (await readFile(join(out, (await readdir(out)).sort().at(-1), "events.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l));
const until = async (out, f) => { for (let i = 0; i < 200; i++) { const e = await log(out).catch(() => []); if (f(e)) return e; await wait(100); } throw new Error("too slow"); };
test("start, kill, close the program, continue", async () => {
  const out = await mkdtemp(join(tmpdir(), "screen-")); let p = await up(out);
  try {
    assert.equal((await post("/start", { kind: "sample", pause: 300 })).status, 200); await until(out, (e) => e.some((x) => x.t === "person"));
    assert.equal((await post("/kill")).status, 200); await until(out, (e) => e.at(-1).t === "killed");
    assert.equal((await post("/continue")).status, 200); const n = (await log(out)).length; await until(out, (e) => e.length > n + 14);
    await down(p); p = await up(out); assert.equal((await log(out)).at(-1).t, "killed");
    assert.equal((await post("/continue")).status, 200); const all = await until(out, (e) => e.at(-1).t === "exit"), end = all.findLast((x) => x.t === "end");
    assert.equal(all.at(-1).code, 0); assert.equal(end.bad, 0); assert.ok(end.replayed > 0); assert.equal(end.replayed + end.ran, 21);
  } finally { await down(p); }
});
test("other websites and other host names are refused, and a live job needs a key", async () => {
  const out = await mkdtemp(join(tmpdir(), "screen-")), p = await up(out);
  try {
    assert.equal((await post("/start", { kind: "sample" }, { origin: "http://evil.test" })).status, 403);
    assert.equal((await post("/start", { kind: "sample" }, { "content-type": "text/plain" })).status, 403);
    assert.equal(await new Promise((ok) => request({ port, host: "127.0.0.1", path: "/", headers: { host: "evil.test" } }, (r) => { r.resume(); ok(r.statusCode); }).end()), 403);
    assert.match((await (await post("/start", { kind: "example", example: "accountant" })).json()).error, /key/); assert.match((await (await post("/start", { kind: "example", example: "../.." })).json()).error, /Choose/);
  } finally { await down(p); }
});
