// Runs the full agent on every sample CV and prints each step and model call with its real start and end time.
//   GEMINI_API_KEY=... GEMINI_MODEL=... node eval/trace_run.mjs --live
//   node eval/trace_run.mjs            replay of recorded answers
import { readFileSync } from "node:fs"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
import { screen, replayModel, geminiModel, redact, GUARD_VERSION } from "../app/engine.js";
const root = join(dirname(fileURLToPath(import.meta.url)), ".."), read = (p) => readFileSync(join(root, p), "utf8"), live = process.argv.includes("--live");
const gold = JSON.parse(read("eval/gold.json")), jd = read("data/jd.txt"), name = live ? process.env.GEMINI_MODEL : "recorded answers (Claude Haiku 5.5)";
const base = live ? geminiModel(process.env.GEMINI_API_KEY, name, fetch, { timeout: 30000, waits: [5000, 15000, 30000, 60000] }) : replayModel(JSON.parse(read("recordings/recordings.json")));
const asOf = live ? new Date().toISOString().slice(0, 10) : gold.as_of, gap = live ? 5000 : 0, runs = []; let last = 0;
for (const [id, key] of Object.entries(gold.cvs)) {
  const calls = [], cv = read(`data/cvs/${id}.txt`);
  const model = async (prompt, stage) => {
    const w = last + gap - Date.now(); if (w > 0) await new Promise((r) => setTimeout(r, w)); last = Date.now();
    const c = { stage, prompt, start: Date.now() }; calls.push(c);
    try { return c.response = await base(prompt); } catch (e) { c.error = e.message; throw e; } finally { c.end = Date.now(); }
  };
  const run = { cv: id, case: key.case, start: Date.now(), input: redact(cv).text, calls };
  try {
    const s = await screen({ jd, cv, model, asOf, tellDate: live });
    const bad = s.results.find((r) => r.check === "verifier"); if (bad) throw new Error(bad.why);
    run.steps = s.trace; run.results = s.results; const t = { false_met_before: 0, false_met_after: 0, correct_met_blocked: 0, missed_by_ai: 0 };
    for (const r of s.results.filter((x) => x.type === "must" && x.id in key)) {
      const truth = key[r.id], b = r.before === "met", a = r.after === "proven";
      t.false_met_before += b && !truth; t.false_met_after += a && !truth; t.correct_met_blocked += b && truth && !a; t.missed_by_ai += truth && !b;
    }
    run.score = t;
  } catch (e) { run.error = e.message; }
  run.end = Date.now(); runs.push(run); console.error(id, run.error || JSON.stringify(run.score));
}
console.log(JSON.stringify({ mode: live ? "live" : "replay", model: name, guard_version: GUARD_VERSION, as_of: asOf, jd, runs }));
