// node app/build.mjs: puts engine, sample data and recordings into one index.html
import { readFileSync, writeFileSync } from "node:fs";
const t = (p) => readFileSync(p, "utf8"), j = (p) => JSON.parse(t(p));
const gold = j("eval/gold.json"), rec = j("recordings/recordings.json");
const ids = Object.keys(gold.cvs), pick = (f) => Object.fromEntries(ids.map((id) => [id, f(id)]));
const data = { jd: t("data/jd.txt"), asOf: gold.as_of, cvs: pick((id) => t(`data/cvs/${id}.txt`)), cases: pick((id) => gold.cvs[id].case), gap: 6500, gold: pick((id) => Object.fromEntries(["M1", "M2", "M3", "M4"].map((m) => [m, gold.cvs[id][m]]))), stress: j("eval/stress.json").claims,
  recordings: Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, { response: v.response }])), dates: j("data/dates_sample.json"), summary: j("results/replay/summary.json") };
const html = t("app/template.html").replace("/*DATA*/", () => JSON.stringify(data).replace(/</g, "\\u003c")).replace("/*ENGINE*/", () => (t("app/engine.js") + t("app/consistency.js").replace(/^import .*$/m, "") + t("app/files.js")).replace(/^export /gm, ""));
writeFileSync("index.html", html); console.log("index.html", Math.round(html.length / 1024), "KB");
