// A page to watch the three agents, kill them halfway and continue: npm run screen, then open http://localhost:4173
// The agent runs in its own process. "Kill" really sends SIGKILL to it. Everything stays on this computer, apart from the calls to the model.
import { createServer } from "node:http"; import { spawn } from "node:child_process"; import { appendFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path"; import { fileURLToPath } from "node:url"; import { createInterface } from "node:readline"; import { parseArgs } from "node:util";
import { TYPES } from "./read.mjs"; import { save } from "./job.mjs";
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..");
const { values: o } = parseArgs({ options: { port: { type: "string", default: "4173" }, out: { type: "string", default: "desk-screen" } } });
const port = +o.port, home = resolve(o.out), hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
let job = null, child = null, events = [], key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || ""; const watchers = new Set(); // the key stays in memory
const put = async (e) => { e.at = Date.now(); events.push(e); for (const w of watchers) w.write(`data: ${JSON.stringify(e)}\n\n`); if (job) await appendFile(join(job.dir, "events.jsonl"), JSON.stringify(e) + "\n", { mode: 0o600 }); };
const examples = async () => Promise.all((await readdir(join(root, "examples"))).map(async (id) => ({ id, name: (await readFile(join(root, "examples", id, "jd.txt"), "utf8")).split("\n")[0], cvs: (await readdir(join(root, "examples", id, "cvs"))).length })));

async function open() { // after the program itself was stopped, the last job is still there
  const last = (await readdir(home).catch(() => [])).filter((x) => /^job-/.test(x)).sort().at(-1); if (!last) return;
  job = JSON.parse(await readFile(join(home, last, "screen.json"), "utf8").catch(() => "null")); if (!job) return;
  events = (await readFile(join(job.dir, "events.jsonl"), "utf8").catch(() => "")).split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  if (events.length && !["killed", "exit"].includes(events.at(-1).t)) await put({ t: "killed", why: "The program was closed while the agents were working." });
}
async function run() {
  if (child) throw new Error("The agents are already running.");
  const live = job.kind !== "sample"; if (live && !key) throw new Error("Add a Gemini key first.");
  const args = [join(here, "desk.mjs"), "--events", "--out", job.dir, "--pause", String(job.pause)].concat(live ? ["--jd", job.jd, "--cvs", job.cvs, "--model", job.model] : ["--sample"]);
  const me = child = spawn(process.execPath, args, { env: { ...process.env, ...(live ? { GEMINI_API_KEY: key } : {}) }, stdio: ["ignore", "pipe", "pipe"] });
  let err = "", queue = put({ t: "start", pid: me.pid }); const next = (e) => { queue = queue.then(() => put(e)); };
  createInterface({ input: me.stdout }).on("line", (l) => { try { next(JSON.parse(l)); } catch { /* not an event */ } });
  me.stderr.on("data", (d) => { err = (err + d).slice(-4000); });
  me.on("close", (code, signal) => { child = null; next(signal || me.stopped ? { t: "killed", pid: me.pid } : { t: "exit", code, error: code ? (err.match(/^Error: (.*)$/m) || [])[1] || "" : "" }); });
}
const clean = (n) => basename(String(n)).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "").slice(0, 120) || "file";
async function create(b) {
  if (child) throw new Error("Stop the current job first.");
  const dir = join(home, `job-${new Date().toISOString().replace(/\D/g, "").slice(0, 17)}`), model = String(b.model || "google:gemini-3.1-flash-lite"); if (!/^[\w.:/-]{3,80}$/.test(model)) throw new Error("This model name is not valid.");
  const j = { dir, kind: b.kind, model, pause: Math.min(5000, Math.max(0, +b.pause || 0)) };
  if (b.key) key = String(b.key).trim();
  if (b.kind === "example") { if (!(await examples()).some((e) => e.id === b.example)) throw new Error("Choose an example."); j.jd = join(root, "examples", b.example, "jd.txt"); j.cvs = join(root, "examples", b.example, "cvs"); }
  else if (b.kind === "own") {
    const files = Array.isArray(b.cvs) ? b.cvs.slice(0, 50) : [], ok = (f) => f && TYPES.includes(extname(clean(f.name)).toLowerCase());
    if (!b.jd || !ok(b.jd)) throw new Error("Add a job description as PDF, Word (.docx) or text."); if (!files.length || !files.every(ok)) throw new Error("Add at least one CV as PDF, Word (.docx) or text.");
    if (!key) throw new Error("Add a Gemini key first.");
    j.cvs = join(dir, "cvs"); await mkdir(j.cvs, { recursive: true, mode: 0o700 }); j.jd = join(dir, `jd${extname(clean(b.jd.name)).toLowerCase()}`);
    await writeFile(j.jd, Buffer.from(b.jd.data, "base64"), { mode: 0o600 }); const used = new Set();
    for (const f of files) { let n = clean(f.name); for (let i = 2; used.has(n.toLowerCase()); i++) n = `${i}_${clean(f.name)}`; used.add(n.toLowerCase()); await writeFile(join(j.cvs, n), Buffer.from(f.data, "base64"), { mode: 0o600 }); }
  } else if (b.kind !== "sample") throw new Error("Choose what to run.");
  if (b.kind !== "sample" && !key) throw new Error("Add a Gemini key first.");
  await mkdir(dir, { recursive: true, mode: 0o700 }); await save(join(dir, "screen.json"), JSON.stringify(j)); // never holds the key
  job = j; events = []; for (const w of watchers) w.write("data: {\"t\":\"clear\"}\n\n");
}
const body = (q) => new Promise((ok, no) => { let n = 0; const parts = []; q.on("data", (d) => { n += d.length; if (n > 80e6) { no(new Error("These files are too large. Use fewer at a time.")); q.destroy(); } else parts.push(d); }).on("end", () => { try { ok(JSON.parse(Buffer.concat(parts).toString() || "{}")); } catch { no(new Error("The request could not be read.")); } }).on("error", no); });

const server = createServer(async (q, a) => {
  const send = (code, type, text) => a.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'" }).end(text);
  const json = (code, x) => send(code, "application/json", JSON.stringify(x));
  if (!hosts.includes(q.headers.host)) return send(403, "text/plain", "Open this page as http://localhost:" + port); // no other site may use it
  try {
    if (q.method === "GET" && q.url === "/") return send(200, "text/html; charset=utf-8", await readFile(join(here, "screen.html"), "utf8"));
    if (q.method === "GET" && q.url === "/setup") return json(200, { examples: await examples(), hasKey: !!key });
    if (q.method === "GET" && q.url === "/report") return job ? send(200, "text/markdown; charset=utf-8", await readFile(join(job.dir, "report.md"), "utf8")) : send(404, "text/plain", "No report yet");
    if (q.method === "GET" && q.url === "/events") { a.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" }); a.write(`data: {"t":"clear"}\n\n${events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("")}data: {"t":"ready"}\n\n`); watchers.add(a); q.on("close", () => watchers.delete(a)); return; }
    if (q.method !== "POST") return send(404, "text/plain", "Not found");
    if (!hosts.some((h) => q.headers.origin === `http://${h}`) || !/^application\/json/.test(q.headers["content-type"] || "")) return send(403, "text/plain", "Not allowed");
    const b = await body(q);
    if (q.url === "/start") { await create(b); await run(); return json(200, {}); }
    if (q.url === "/continue") { if (!job) throw new Error("There is no job to continue."); if (b.key) key = String(b.key).trim(); await run(); return json(200, {}); }
    if (q.url === "/kill") { if (!child) throw new Error("The agents are not running."); child.stopped = true; child.kill("SIGKILL"); return json(200, {}); }
    return send(404, "text/plain", "Not found");
  } catch (e) { json(400, { error: e.code === "ENOENT" ? "There is no report yet." : e.message }); }
});
server.on("error", (e) => { console.error(e.code === "EADDRINUSE" ? `Port ${port} is in use. Close the other window or add --port 4180.` : e.message); process.exit(1); });
await mkdir(home, { recursive: true, mode: 0o700 }); await open();
server.listen(port, "127.0.0.1", () => console.log(`Open http://localhost:${port}\nClose this window or press Ctrl+C to end. The last job is kept in ${home}`));
