// Screens a folder of CVs against a job description and writes a report and the questions to ask.
//   node omega/desk.mjs --sample                                              recorded answers, no key
//   GEMINI_API_KEY=... node omega/desk.mjs --jd job.pdf --cvs ./cvs            live
// Stop it at any point (Ctrl+C, kill -9, power cut) and run the same command again. It continues.
import { mkdir, readFile, readdir } from "node:fs/promises"; import { dirname, extname, join, resolve, basename } from "node:path"; import { fileURLToPath } from "node:url"; import { parseArgs } from "node:util";
import { TYPES, readDoc } from "./read.mjs"; import { runJob, save } from "./job.mjs"; import { replayProvider, team } from "./team.mjs";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const HELP = `Usage: node omega/desk.mjs --jd <file> --cvs <folder> [--out <folder>] [--model google:gemini-3.1-flash-lite] [--parallel 3]
       node omega/desk.mjs --sample [--pause 1500]      recorded answers for the 10 sample CVs, no key`;
export function report({ people, requirements, as_of, model, unread = [] }) {
  const must = requirements.filter((r) => r.type === "must"), cell = (s) => String(s).replace(/\|/g, "/").replace(/\s+/g, " ");
  const lines = [`# Screening report`, "", `Model: ${model}. "Present" in a CV means ${as_of}. People are in file order. They are not ranked, and nobody is rejected.`, "",
    `| CV | ${must.map((r) => r.id).join(" | ")} | To ask |`, `|---|${must.map(() => "---").join("|")}|---|`];
  for (const p of people) lines.push(p.error ? `| ${cell(p.name)} | ${must.map(() => "?").join(" | ")} | Not finished: ${cell(p.error)} |`
    : `| ${cell(p.name)} | ${must.map((r) => p.results.find((x) => x.id === r.id).after === "proven" ? "Proven" : "Ask").join(" | ")} | ${p.results.filter((x) => x.type === "must" && x.after !== "proven").length}${p.flags?.length ? ". Look at the file" : ""} |`);
  lines.push("", ...requirements.map((r) => `- **${r.id}** ${r.type === "must" ? "Must have" : "Nice to have"}: ${r.text}`));
  if (unread.length) lines.push("", "## Files that could not be read", "", ...unread.map((u) => `- ${u}`));
  for (const p of people.filter((x) => !x.error)) {
    lines.push("", `## ${p.name}`, "", ...(p.flags || []).map((f) => `> **Look at this file yourself.** ${f}\n`));
    for (const r of p.results) lines.push(`- **${r.id} ${r.after === "proven" ? "Proven" : r.before === "met" ? "Not proven (the AI said met)" : "Not proven"}.** ${r.why}${r.evidence.length ? ` CV: "${r.evidence.join('" / "')}"` : ""}${r.after === "proven" ? "" : ` Ask: ${r.question}`}`);
  }
  return lines.join("\n") + "\n";
}
export const letter = (p) => `Hello,\n\nThank you for your application. Your CV was helpful, and I have a few questions before we go further:\n\n${p.results.filter((r) => r.type === "must" && r.after !== "proven").map((r, i) => `${i + 1}. ${r.question}`).join("\n")}\n\nShort answers are fine.\n\nThank you\n`;

async function main() {
  const print = console.log;
  const { values: o } = parseArgs({ options: { jd: { type: "string" }, cvs: { type: "string" }, out: { type: "string" }, model: { type: "string" }, parallel: { type: "string", default: "3" }, pause: { type: "string" }, events: { type: "boolean" }, sample: { type: "boolean" }, help: { type: "boolean" } } });
  if (o.help || !(o.sample || (o.jd && o.cvs))) { console.log(HELP); process.exitCode = o.help ? 0 : 2; return; }
  const on = o.events ? (e) => print(JSON.stringify(e)) : () => {}; if (o.events) console.log = () => {}; // --events: one JSON line per step, for omega/screen.mjs
  const modelName = o.model || (o.sample ? "replay" : process.env.OMEGA_MODEL || "google:gemini-3.1-flash-lite"), replay = modelName === "replay";
  const jdPath = o.sample ? join(root, "data/jd.txt") : resolve(o.jd), folder = o.sample ? join(root, "data/cvs") : resolve(o.cvs), out = resolve(o.out || (o.sample ? "desk-sample" : "desk-report"));
  const recordings = replay && JSON.parse(await readFile(join(root, "recordings/recordings.json"), "utf8"));
  const { text: jd } = await readDoc(jdPath), cvs = [], unread = [];
  for (const f of (await readdir(folder, { withFileTypes: true })).filter((x) => x.isFile() && !x.name.startsWith(".") && resolve(folder, x.name) !== jdPath).map((x) => x.name).sort((a, b) => a.localeCompare(b, "en", { numeric: true }))) {
    if (!TYPES.includes(extname(f).toLowerCase())) { unread.push(`${f}: use a PDF, Word (.docx) or text file`); continue; }
    try { cvs.push({ name: f, ...await readDoc(join(folder, f)) }); } catch (e) { unread.push(e.message); }
  }
  if (!cvs.length) throw new Error(`No readable CV in ${folder}`);
  const pause = +o.pause || 0; let calls = 0; // --pause slows replay down, so there is time to stop it
  const ask = team({ model: modelName, provider: replay ? replayProvider(recordings) : undefined, onCall: (stage) => { calls++; on({ t: "call", stage }); }, onWait: (stage, ms, why) => on({ t: "wait", stage, ms, why }) });
  const model = pause ? async (...a) => { await new Promise((r) => setTimeout(r, pause)); return ask(...a); } : ask;
  console.log(replay ? "Replay: recorded answers, not live AI." : `Live: ${modelName}. CV text, without the personal details in the header, is sent to this model.`);
  on({ t: "job", cvs: cvs.map((c) => c.name), unread, model: modelName, replay });
  const t = Date.now(), job = await runJob({ dir: join(out, ".job"), jd, cvs, modelName, model, today: replay ? "2026-12-22" : undefined, tellDate: !replay, // the recorded prompts carry no date
    parallel: Math.max(1, +o.parallel || 3), say: (m) => console.log(m), on });
  await mkdir(join(out, "questions"), { recursive: true });
  await save(join(out, "report.md"), report({ ...job, unread })); await save(join(out, "results.json"), JSON.stringify({ as_of: job.as_of, model: job.model, requirements: job.requirements, people: job.people, unread }, null, 1));
  for (const p of job.people) if (!p.error && p.results.some((r) => r.type === "must" && r.after !== "proven")) await save(join(out, "questions", `${basename(p.name)}.txt`), letter(p));
  const s = job.stats, bad = job.people.filter((p) => p.error).length;
  console.log(`\n${cvs.length - bad} of ${cvs.length} CVs finished in ${((Date.now() - t) / 1000).toFixed(1)} s. ${s.replayed ? `Continued: ${s.replayed} steps were already done, ${s.redone} had been cut off and ran again. ` : ""}${s.ran} steps ran now, ${calls} model calls.`);
  on({ t: "end", ...s, calls, seconds: (Date.now() - t) / 1000, bad });
  if (unread.length) console.log(`Not read: ${unread.join("; ")}`);
  if (bad) { console.log(`${bad} not finished. Run the same command again to try only those.`); process.exitCode = 1; }
  console.log(`Report: ${join(out, "report.md")}\nQuestions to review and send yourself: ${join(out, "questions")}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main().catch((e) => { console.error(`Error: ${e.message}`); process.exitCode = 1; });
