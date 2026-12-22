// Runs the same code as the app. Usage:
//   node eval/pipeline.mjs                      all CVs, replay of recorded model answers
//   node eval/pipeline.mjs --cv C02 --set stress
//   GEMINI_API_KEY=... GEMINI_MODEL=... node eval/pipeline.mjs --live
//   node eval/pipeline.mjs --pending DIR        write prompts that have no recording yet
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
import { screen, replayModel, geminiModel, hash, readJD, redact } from "../app/engine.js";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? null : (process.argv[i + 1] ?? true); };
const json = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
const live = process.argv.includes("--live"), pendingDir = arg("--pending");
const gold = json("eval/gold.json"), planted = { stress: json("eval/stress.json").claims, invented: json("eval/invented.json").claims };
const jd = readFileSync(join(root, "data/jd.txt"), "utf8");
const rec = existsSync(join(root, "recordings/recordings.json")) ? json("recordings/recordings.json") : {};
let model = live ? geminiModel(process.env.GEMINI_API_KEY, process.env.GEMINI_MODEL) : replayModel(rec);
if (live) { // stay inside free-tier request limits
  const inner = model, gap = +(process.env.GEMINI_GAP_MS || 7000); let last = 0;
  model = async (...a) => { const w = last + gap - Date.now(); if (w > 0) await new Promise((r) => setTimeout(r, w)); last = Date.now(); return inner(...a); };
}
if (pendingDir) {
  mkdirSync(pendingDir, { recursive: true });
  const inner = model; const seen = new Set();
  model = async (p, stage) => { try { return await inner(p); } catch (e) { const h = hash(p); if (!seen.has(h)) { seen.add(h); writeFileSync(join(pendingDir, `${stage}_${h}.txt`), p); } throw e; } };
}
// External set written by another AI: requirements and claims come from its own files.
const X = json("data/external/jd.json"), xCvs = Object.fromEntries(json("data/external/cvs.json").map((c) => [c.cv_id, c.text]));
const xReqs = X.must_have.map((r) => ({ id: r.id, type: "must", text: r.description, skill: "", min_years: null })), xBase = json("data/external/baseline_outputs.json").outputs;
const asOf = live ? new Date().toISOString().slice(0, 10) : gold.as_of;
const sets = arg("--set") ? [arg("--set")] : ["model", "stress", "invented", "ext_model", "ext_naive"];
const idsOf = (set) => arg("--cv") ? [arg("--cv")] : Object.keys(set.startsWith("ext_") ? xCvs : gold.cvs);
const out = { mode: live ? `live: ${process.env.GEMINI_MODEL}` : "replay of recorded model answers", as_of: asOf, runs: [] };
try {
  const reqs = sets.every((x) => x.startsWith("ext_")) ? [] : (await readJD(jd, model)).requirements;
  for (const set of sets) for (const id of idsOf(set)) {
    const ext = set.startsWith("ext_");
    if (planted[set] && !planted[set][id]) continue;
    const cv = ext ? xCvs[id] : readFileSync(join(root, `data/cvs/${id}.txt`), "utf8");
    const R = ext ? xReqs : planted[set] ? reqs.filter((r) => planted[set][id][r.id]) : reqs;
    const claims = set === "ext_naive" ? R.map((r) => ({ id: r.id, verdict: xBase[id][r.id].verdict, quotes: [xBase[id][r.id].quote], reason: xBase[id][r.id].note || "" })) : planted[set] ? R.map((r) => ({ id: r.id, verdict: "met", quotes: planted[set][id][r.id], reason: "planted claim" })) : null;
    try {
      const s = await screen({ jd, cv, model, asOf, tellDate: live, reqs: R, claims });
      const err = s.results.find((r) => r.check === "verifier"); if (err) throw new Error(err.why);
      out.runs.push({ set, cv: id, input_hash: hash(redact(cv).text), removed: s.removed, results: s.results, trace: s.trace });
    } catch (e) { out.runs.push({ set, cv: id, error: e.message }); }
  }
} catch (e) { out.error = e.message; }
if (!pendingDir) { console.log(JSON.stringify(out, null, 1)); if (out.error || out.runs.some((r) => r.error)) process.exitCode = 1; }
else console.log(readdirSync(pendingDir).filter((f) => f.endsWith(".txt")).length, "prompts in", pendingDir);
