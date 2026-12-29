// One screening job that survives being stopped.
// Every agent step is journaled by Omega (runOmegaDurableTaskEpoch) before the next one starts. After a stop, finished steps are
// replayed from the journal without calling the model, and only the steps that were running are done again.
import { mkdir, readFile, writeFile, rename, rm, chmod } from "node:fs/promises"; import { createHash } from "node:crypto"; import { join } from "node:path";
import { FileOmegaDurableTaskJournalStore, omegaDurableTaskStepIdempotencyKey, runOmegaDurableTaskEpoch } from "@future-agi/omega-core";
import { GUARD_VERSION, assess, guard, readJD, redact } from "../app/engine.js";
const sha = (...x) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);
export async function save(path, text) { await writeFile(path + ".tmp", text, { mode: 0o600 }); await rename(path + ".tmp", path); } // never leaves half a file
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

async function lock(dir) { // one process per job folder; a lock left by a stopped process is taken over at once
  const path = join(dir, "running.json"), look = () => readFile(path, "utf8").then(JSON.parse).catch(() => null), old = await look();
  // A stopped process can keep its number for a while, so what counts is whether it still writes its heartbeat.
  if (old && old.pid !== process.pid) for (let i = 0; i < 12 && alive(old.pid); i++) {
    await new Promise((r) => setTimeout(r, 250)); const now = await look();
    if (now && now.beat !== old.beat) throw new Error(`This job is already running (process ${old.pid}). Wait for it, or stop that process first.`);
  }
  const beat = () => save(path, JSON.stringify({ pid: process.pid, beat: Date.now() })); await beat();
  const timer = setInterval(() => beat().catch(() => {}), 1000); timer.unref();
  return async () => { clearInterval(timer); await rm(path, { force: true }); };
}

/** cvs: [{ name, text, hidden? }]. Returns { requirements, people, stats }. Run it again with the same dir to continue. */
export async function runJob({ dir, jd, cvs, modelName, model, today = new Date().toISOString().slice(0, 10), tellDate = true, parallel = 3, say = () => {}, on = () => {} }) { // on: progress events for the screen
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const unlock = await lock(dir);
  try {
    const task = sha(jd, modelName, GUARD_VERSION), metaPath = join(dir, "job.json");
    const saved = await readFile(metaPath, "utf8").then(JSON.parse).catch(() => null);
    const asOf = saved?.task === task ? saved.as_of : today; // "present" in a CV means the day the job started, also after a stop
    await save(metaPath, JSON.stringify({ task, as_of: asOf, model: modelName, guard_version: GUARD_VERSION }, null, 1));
    const file = join(dir, "journal.jsonl"), journal = new FileOmegaDurableTaskJournalStore(file), stats = { ran: 0, replayed: 0, redone: 0 };
    const epoch = async (epochId, steps, tell) => {
      const past = await journal.list({ taskId: task, epochId }), started = [], made = [], flush = () => { for (const [id, result] of made.splice(0)) tell(id, "done", result); }; // "done" is told only after Omega has saved the step
      const ready = await Promise.all(steps.map(async (s) => {
        const mine = past.filter((r) => r.stepId === s.stepId), failed = mine.filter((r) => r.status === "failed").length;
        if (mine.some((r) => r.status === "started")) started.push(s.stepId); // was running when the process stopped; the lock says that process is gone
        if (mine.some((r) => r.status === "succeeded")) tell(s.stepId, "saved", mine.find((r) => r.status === "succeeded").result);
        const work = s.handler, handler = async (x) => { flush(); tell(s.stepId, "run"); const out = await work(x); made.push([s.stepId, out.result]); return out; };
        const key = await omegaDurableTaskStepIdempotencyKey({ taskId: task, epochId, stepId: s.stepId });
        return { stepKind: "activity", ...s, handler, idempotencyKey: failed ? `${key}:try${failed + 1}` : key }; // Omega never re-runs a failed record, so a new try gets a new key
      }));
      const receipt = await runOmegaDurableTaskEpoch({ taskId: task, epochId, steps: ready, journal, takeOverStepIds: started }); flush();
      for (const s of receipt.steps) if (s.replayed) stats.replayed++; else { stats.ran++; if (started.includes(s.stepId)) stats.redone++; }
      const bad = receipt.steps.find((s) => s.status === "failed"); if (bad) throw new Error(bad.error || "The step failed");
      return Object.fromEntries(receipt.steps.map((s) => [s.stepId, s.result]));
    };

    const { requirements } = await epoch("job-description", [{ stepId: "requirements", handler: async () => { say("Reading the job description"); return { result: (await readJD(jd, model)).requirements }; } }], (_, state, result) => on({ t: "jd", s: state, requirements: result }));
    const people = new Array(cvs.length), queue = cvs.map((c, i) => [c, i]);
    await Promise.all(Array.from({ length: Math.min(parallel, cvs.length) }, async () => {
      for (let next; (next = queue.shift());) {
        const [c, i] = next, { text, removed, toAI } = redact(c.text, { keepToAI: !tellDate }), flags = [...(c.hidden || []).map((x) => `Hidden text in the file, not used: "${x}"`), ...toAI.map((x) => `Text addressed to an AI${tellDate ? ", not used" : ""}: "${x}"`)];
        try {
          const done = await epoch(`cv-${sha(text)}-${sha(c.name)}`, [
            { stepId: "screen", handler: async () => { say(`${c.name}: screening`); return { result: await assess(requirements, text, model, tellDate ? asOf : undefined) }; } },
            { stepId: "check", handler: async ({ priorResults }) => {
              say(`${c.name}: checking the evidence`);
              const results = await guard(requirements, priorResults.screen, text, model, { asOf, hideYears: tellDate }), broken = results.find((r) => r.check === "verifier");
              if (broken) throw new Error(broken.why); // the check did not run, so do not save it as a finding
              return { result: results };
            } },
          ], (step, state) => on({ t: "cv", name: c.name, step, s: state }));
          people[i] = { name: c.name, removed, flags, results: done.check }; say(`${c.name}: done`); on({ t: "person", person: people[i] });
        } catch (e) { people[i] = { name: c.name, removed, flags, error: e.message }; say(`${c.name}: stopped. ${e.message}`); on({ t: "person", person: people[i] }); }
      }
    }));
    await chmod(file, 0o600).catch(() => {});
    return { as_of: asOf, model: modelName, requirements, people, stats };
  } finally { await unlock(); }
}
