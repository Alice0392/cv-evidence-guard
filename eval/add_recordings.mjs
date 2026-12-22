// node eval/add_recordings.mjs DIR "who answered": stores DIR/<stage>_<hash>.json next to its prompt hash
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { hash, parseJSON } from "../app/engine.js";
const [dir, source] = process.argv.slice(2); const f = "recordings/recordings.json";
const rec = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {}; let n = 0;
for (const name of readdirSync(dir).filter((x) => x.endsWith(".txt"))) {
  const prompt = readFileSync(`${dir}/${name}`, "utf8"), ans = `${dir}/${name.replace(".txt", ".json")}`;
  if (!existsSync(ans)) { console.log("no answer:", name); continue; }
  const response = readFileSync(ans, "utf8"); parseJSON(response);
  rec[hash(prompt)] = { stage: name.split("_")[0], source, recorded: new Date().toISOString().slice(0, 10), prompt, response }; n++;
}
writeFileSync(f, JSON.stringify(rec, null, 1)); console.log("stored", n);
