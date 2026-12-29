// Three Omega agents. Each does one part of the job, and none of them has the last word: the guard in app/engine.js does.
import { createProviderFromModel, runAgent } from "@future-agi/omega-core";
import { hash } from "../app/engine.js";
const TEAM = {
  jd: { id: "jd-reader", name: "Job description reader", instructions: "You turn a job description into a list of requirements. Return only the JSON the task asks for." },
  assess: { id: "screener", name: "CV screener", instructions: "You compare one CV with the requirements and quote the CV for every claim. Return only the JSON the task asks for." },
  verify: { id: "evidence-checker", name: "Evidence checker", instructions: "You did not write the claims. You check whether the quoted text proves them. Return only the JSON the task asks for." },
};
// Recorded answers, so the agent can be tried without a key. This is replay, not live AI.
export const replayProvider = (recordings) => ({
  id: "replay", supports: ["text"], billing: "free",
  async generate({ messages }) {
    const last = messages.filter((m) => m.role === "user").at(-1), text = typeof last.content === "string" ? last.content : last.content.map((p) => p.text || "").join("");
    const hit = recordings[hash(text)];
    if (!hit) throw Object.assign(new Error("There is no recorded answer for this job. Replay only covers the sample. Use --model for your own files."), { fatal: true });
    return { content: hit.response };
  },
});
const text = (c) => typeof c === "string" ? c : (c || []).map((p) => p.text || "").join("");
const hopeless = (m) => /api key|unauthorized|permission|not found|no recorded answer|\b40[0134]\b/i.test(m);
export function team({ model, provider, onCall = () => {}, onWait = () => {}, waits = [3000, 10000, 25000], timeout = 90000 }) {
  const p = provider || createProviderFromModel(model);
  return async (prompt, stage) => {
    for (let i = 0; ; i++) {
      try {
        onCall(stage);
        const out = await runAgent({ ...TEAM[stage], model: p.id, tools: [], temperature: 0 }, prompt, { providers: [p], run: { signal: AbortSignal.timeout(timeout) } });
        if (!text(out.content).trim()) throw new Error("The model returned an empty answer");
        return text(out.content);
      } catch (e) {
        const m = [e?.message, e?.cause?.message].filter(Boolean).join(": ");
        if (hopeless(m) || i >= waits.length) throw new Error(m);
        onWait(stage, waits[i], m);
        await new Promise((r) => setTimeout(r, waits[i]));
      }
    }
  };
}
