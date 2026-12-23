// Live: the model screens every fictional CV once, then guard versions 2 and 3 check the same claims, so only the check differs.
//   GEMINI_API_KEY=... GEMINI_MODEL=... node eval/compare_live.mjs > compare.json
import { readFileSync } from "node:fs"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
import { redact, assess, guard, readJD, geminiModel } from "../app/engine.js";
const root = join(dirname(fileURLToPath(import.meta.url)), ".."), read = (p) => readFileSync(join(root, p), "utf8"), json = (p) => JSON.parse(read(p));
const V3 = { shared: /^- Shared work counts\..*\n/m, years: /^- If the item says "duration is checked by code".*$/m };
const V2_YEARS = '- If the item says "duration is checked by code", ignore the number of years and judge only whether the activity is the right one.';
export function toV2(prompt) {
  if (!V3.shared.test(prompt) || !V3.years.test(prompt)) throw new Error("the version 3 rules were not found in the prompt");
  return prompt.replace(V3.shared, "").replace(V3.years, V2_YEARS);
}
async function main() {
  const name = process.env.GEMINI_MODEL, base = geminiModel(process.env.GEMINI_API_KEY, name, fetch, { timeout: 30000, waits: [5000, 15000, 30000, 60000] });
  let last = 0; const model = async (p) => { const w = last + 5000 - Date.now(); if (w > 0) await new Promise((r) => setTimeout(r, w)); last = Date.now(); return base(p); };
  const asOf = new Date().toISOString().slice(0, 10), gold = json("eval/gold.json").cvs, ext = json("data/external/ground_truth.json").answers;
  const own = (await readJD(read("data/jd.txt"), model)).requirements, extReqs = json("data/external/jd.json").must_have.map((r) => ({ id: r.id, type: "must", text: r.description, skill: "", min_years: null }));
  const jobs = [...Object.keys(gold).map((id) => ({ set: "own", id, reqs: own, key: gold[id], cv: read(`data/cvs/${id}.txt`) })),
    ...json("data/external/cvs.json").map((c) => ({ set: "external", id: c.cv_id, reqs: extReqs, key: ext[c.cv_id], cv: c.text }))];
  const total = {}, runs = [];
  for (const j of jobs) {
    try {
      const cv = redact(j.cv).text, claims = await assess(j.reqs, cv, model, asOf), row = { set: j.set, cv: j.id }, score = {};
      for (const v of [2, 3]) {
        const results = await guard(j.reqs, claims, cv, v === 2 ? (p) => model(toV2(p)) : model, { asOf }), t = score[v] = { proven_in_key: 0, not_in_key: 0, false_before: 0, false_after: 0, correct_met: 0, correct_blocked: 0 };
        const bad = results.find((r) => r.check === "verifier"); if (bad) throw new Error(bad.why);
        for (const r of results.filter((x) => x.type === "must" && x.id in j.key)) {
          const truth = j.key[r.id], met = r.before === "met", ok = r.after === "proven";
          t.proven_in_key += truth; t.not_in_key += !truth; t.false_before += met && !truth; t.false_after += ok && !truth; t.correct_met += met && truth; t.correct_blocked += met && truth && !ok;
        }
        row[`v${v}`] = results;
      }
      for (const v of [2, 3]) { const sum = (total[`${j.set} v${v}`] ??= { cvs: 0 }); sum.cvs++; for (const k in score[v]) sum[k] = (sum[k] || 0) + score[v][k]; } // a CV counts only if both versions finished
      runs.push(row);
      const off = (v) => row[v].filter((r) => r.type === "must" && r.id in j.key && r.before === "met" && (r.after === "proven") !== j.key[r.id]).map((r) => `${r.id}:${r.check}${j.key[r.id] ? " (true claim blocked)" : " (false claim passed)"} ${r.why}`).join(" | ") || "ok";
      console.error(`${j.set} ${j.id}  v2: ${off("v2")}  v3: ${off("v3")}`);
    } catch (e) { runs.push({ set: j.set, cv: j.id, error: e.message }); console.error(j.set, j.id, "ERROR", e.message); }
  }
  console.error(JSON.stringify(total, null, 1)); console.log(JSON.stringify({ model: name, as_of: asOf, total, runs }, null, 1));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
