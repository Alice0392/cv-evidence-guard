// Compares a finished job with answers written by hand: node omega/compare.mjs <results.json> <expected.json>
import { readFile } from "node:fs/promises";
const [job, want] = await Promise.all(process.argv.slice(2, 4).map(async (f) => JSON.parse(await readFile(f, "utf8"))));
let right = 0, falseProven = 0, blocked = 0, open = 0; const lines = [];
for (const [cv, answers] of Object.entries(want)) { if (cv === "note") continue;
  const p = job.people.find((x) => x.name === cv);
  for (const [id, a] of Object.entries(answers)) { const r = p?.results?.find((x) => x.id === id), got = !r ? "missing" : r.after === "proven" ? "proven" : "ask";
    if (a === "either") { open++; lines.push(`${cv} ${id}: ${got} (can be read both ways)`); } else if (got === a) right++;
    else { if (got === "proven") falseProven++; else blocked++; lines.push(`${cv} ${id}: expected ${a}, got ${got}. ${r?.why ?? ""}`); } } }
console.log(`Agrees with the hand-written answers: ${right} of ${right + falseProven + blocked}. False "proven": ${falseProven}. Correct claims sent back as questions: ${blocked}. Open to reading: ${open}.`);
if (lines.length) console.log(lines.join("\n"));
