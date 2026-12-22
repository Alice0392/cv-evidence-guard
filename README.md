# CV Evidence Guard

An AI screener says a candidate "met" a must-have requirement. This tool checks that the CV proves it, and stops the claim if it does not.

Built for Future AGI Hacks, track 3: Hiring and people.

![The demo at iPhone viewport size](docs/viewport_430x932_replay.png)

## The problem

AI screeners match words. "Made an experimental chatbot in Python" can come back as "has deployed an AI agent to production". The recruiter sees "met", trusts it, and finds out in the interview.

## How it works

1. **Remove personal details (code).** Labelled lines such as name, gender, date of birth, address, school and photo are removed before any model sees the CV.
2. **Read the job description (model).** The agent splits it into must-have and nice-to-have requirements. Code drops any requirement whose words are not in the job description.
3. **Screen the CV (model).** The agent says "met" or "not met" for each requirement and quotes the CV.
4. **Guard every "met" (code and model):**
   - Code checks that the quote is really in the CV.
   - A second model call sees only the requirement and that part of the CV. It decides whether the text proves the requirement and must point to the exact words. Code checks those words too.
   - Code adds up job dates when a requirement asks for years. Overlapping jobs count once.
5. **Show the result.** Each requirement is "proven", with the evidence, or "not proven", with a question to ask the candidate.

The guard can only take a "met" away. It never adds one, never rejects a candidate and never sends a message. If the second model call fails, the claim stays "not proven".

## How it avoids hallucinating

The model proposes and never has the last word. A "met" stands only if its quote exists in the CV, a separate check finds that the quoted part proves the whole requirement, the words given as proof also exist in the CV, and the dates add up. Anything uncertain, including a failed or unreadable model answer, becomes a question for a person.

## Try it

Open https://alice0392.github.io/cv-evidence-guard/ (or `index.html` from this repo) and tap **Try sample data**. No install and no key are needed.

- **Replay mode** uses model answers recorded on 22 December 2026 from Claude Haiku 5.5. The guard's code checks run on your device. This is not live AI, and the page says so.
- **Live mode** calls Gemini with your own key. Open "Run it live with your own Gemini key". The key stays in the page's memory. If a live run fails, the page shows the error and never swaps in recorded answers.

## Test results

The test set is one fictional job description and 10 fictional CVs, with 40 must-have decisions. The answer key was committed before any model output or guard code (see the first commits). In the key, 21 decisions are proven and 19 are not.

| Claims | False "met" before guard | False "met" after guard | Correct "met" blocked by mistake |
|---|---|---|---|
| Real answers from Claude Haiku 5.5 | 0/19 | 0/19 | 0/21 |
| Planted: an AI that says "met" to everything, with real quotes | 19/19 | 0/19 | 0/21 |
| Planted: invented quotes | 19/19 | 0/19 | none in this set |

**Read this honestly:** the recorded model made no false "met" claims by itself on these CVs. The guard's benefit shows only on the planted claims. The two CVs with the same skills and different personal details get the same result, because after step 1 their text is identical.

### Reproduce

Needs Node 22 or later and Python 3.10 or later.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python eval/run_eval.py            # replay, no key and no network
node --test eval/guard.test.mjs    # 11 tests of the guard
node app/build.mjs                 # rebuild index.html
```

With a real model, on fictional data only:

```bash
GEMINI_API_KEY=... GEMINI_MODEL=... python eval/run_eval.py --live
```

Results go to `results/replay/` or `results/live/`.

## Use of Future AGI

`eval/run_eval.py` builds eval suites with Future AGI's open-source [Agent Learning Kit](https://github.com/future-agi/agent-learning-kit) 0.3.9. The kit runs the real agent and guard for every CV and checks each decision against the answer key. Its raw result files are `results/replay/future_agi_*.json`.

This is a local run. No Future AGI account, hosted trace or hosted eval has been used yet. The "Steps of this run" list in the app is this project's own trace, not a Future AGI trace.

## Limits

- 10 short, fictional, English CVs written for this project. This is not evidence of accuracy on real CVs.
- The recorded model answers came from a sub-agent of a Claude session that read several prompts in one sitting, not from one API call per prompt.
- Live mode has been tested only against a stub server, not yet against Gemini.
- Personal details are removed only when they sit on a labelled line. A name inside a sentence stays.
- The meaning check is a model and can be wrong.
- The phone screenshot is a 430 x 932 browser viewport, not a real iPhone.

## How this was made

The product idea, scope and acceptance rules are Ngoc's. The code, fictional data, tests and this text were written with Claude, an AI assistant.

## Files

| Path | What it is |
|---|---|
| `app/engine.js` | Agent, prompts and guard, shared by the page and the tests |
| `app/template.html`, `app/build.mjs` | Page source and build |
| `data/`, `eval/gold.json` | Fictional job description, CVs and answer key |
| `eval/stress.json`, `eval/invented.json` | Planted wrong claims |
| `recordings/recordings.json` | Every recorded prompt and answer |
| `demo/` | Draft video and script |

License: MIT.
