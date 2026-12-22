# CV Evidence Guard

An AI screener says a candidate "met" a must-have requirement. This tool checks that the CV proves it, and stops the claim if it does not.

Built for Future AGI Hacks, track 3: Hiring and people.

![The demo at iPhone viewport size](docs/viewport_430x932_replay.png)

## The problem

AI screeners match words. "Made an experimental chatbot in Python" can come back as "has deployed an AI agent to production". The recruiter sees "met", trusts it, and finds out in the interview.

## How it works

1. **Remove personal details (code).** Labelled lines such as name, gender, date of birth, address, school and photo, and the same facts written in the first lines of the CV, are removed before any model sees the CV.
2. **Read the job description (model).** The agent splits it into must-have and nice-to-have requirements. Code drops any requirement whose words are not in the job description.
3. **Screen the CV (model).** The agent says "met" or "not met" for each requirement and quotes the CV.
4. **Guard every "met" (code and model):**
   - Code checks that the quote is really in the CV.
   - A second model call sees only the requirement and that part of the CV. It decides whether the text proves the requirement and must point to the exact words. Code checks those words too.
   - Code adds up job dates when a requirement asks for years. Overlapping jobs count once.
5. **Show the result.** Each requirement is "proven", with the evidence, or "not proven", with a question to ask the candidate.

The guard can only take a "met" away. It never adds one, never rejects a candidate and never sends a message. If the second model call fails, the claim stays "not proven".

## Dates, GitHub and companies

A separate section of the page, **Check dates, GitHub and companies**, helps a recruiter compare sources. It is plain code with no AI.

- It compares job dates in the CV with work history the candidate shared, for example text from LinkedIn. It also finds overlapping jobs, end dates before start dates and future start dates.
- It reads public facts about GitHub repositories, only if the CV links to them: creation date and whether the repository is a fork.
- It gives search links for each company, for a person to open and judge.

It writes questions and never verdicts. It does not open LinkedIn or search for people, and it does not report gaps between jobs, because gaps often come from parental leave or illness. Finding nothing about a company does not mean it is fake. Results here do not change "proven" or "not proven", and GitHub and LinkedIn lines are removed before a model reads the CV.

## How it avoids hallucinating

The model proposes and never has the last word. A "met" stands only if its quote exists in the CV, a separate check finds that the quoted part proves the whole requirement, the words given as proof also exist in the CV, and the dates add up. Anything uncertain, including a failed or unreadable model answer, becomes a question for a person.

## Try it

Open https://alice0392.github.io/cv-evidence-guard/ (or `index.html` from this repo) and tap **Try sample data**. No install and no key are needed.

- **Replay mode** uses model answers recorded on 22 December 2026 from Claude Haiku 5.5. The guard's code checks run on your device. This is not live AI, and the page says so.
- **Live mode** calls Gemini with your own key. Open "Run it live with your own Gemini key". The key stays in the page's memory. Busy errors are retried on the same model. "Run all 10 sample CVs live" scores the whole sample set and gives you a results file. If a live run fails, the page shows the error and never swaps in recorded answers.

## Test results

All data is fictional. The numbers are must-have decisions.

**Our set:** one job description and 10 CVs, 40 decisions (21 proven, 19 not). The answer key was committed before any model output or guard code.

**External set:** one job description and 10 Vietnamese CVs, 40 decisions (25 proven, 15 not). Gemini wrote it, with its own answer key and hand-written "naive AI" claims, in a separate project for the same owner. The table shows guard version 2. See `data/external/`.

| Claims | False "met" before guard | False "met" after guard | Correct "met" blocked |
|---|---|---|---|
| Our set, real answers from Claude Haiku 5.5 | 0/19 | 0/19 | 0/21 |
| Our set, planted: "met" to everything, real quotes | 19/19 | 0/19 | 0/21 |
| Our set, planted: invented quotes | 19/19 | 0/19 | none in this set |
| External set, real answers from Claude Haiku 5.5 | 0/15 | 0/15 | 3/24 |
| External set, naive claims written by Gemini | 9/15 | 0/15 | 4/25 |

**Read this honestly**

- The recorded model made no false "met" claims by itself. The guard's benefit shows only on the planted and naive claims.
- On the external set the guard missed our goal of blocking no correct claims. See the version notes below.
- In each set, the two CVs with the same skills and different personal details get the same result, because their text is identical after step 1.

**What the external set made us fix:** its CVs put name, age, marital status and school in one unlabelled sentence, and our first version left them in. The header check in `redact()` and a test now cover this.

**Version 1 to version 2.** Both versions held back 4 of 25 claims on the external set, but not the same four.

| Case | What the CV shows | Version 1 | Version 2 |
|---|---|---|---|
| CV03 M3 | A Flask API that calls an LLM, in a personal project | held back | accepted |
| CV04 M3 | A script that calls an LLM, as course homework | held back | held back |
| CV04 M4 | Explaining sales reports to the sales team | held back | held back |
| CV06 M3 | "Took part in" writing a Python module that calls an LLM | accepted | held back |
| CV08 M4 | Improving onboarding with engineers and customers | held back | held back |

An outside review (ChatGPT) of version 1 pointed out that the guard demanded company work even when the job description did not. Version 2 removes that hidden condition: personal and student projects now count for what they show, unless the requirement says "professional" or "in production". CV03 M3 was fixed. CV06 M3 is a new miss, and it shows that the model check can change its mind on borderline wording. We did not change the answer key or re-run to get a better number. Version 1 results are in `results_v1/`.

The external set led to this change, so for version 2 it is no longer unseen data.

### Reproduce

Needs Node 22 or later and Python 3.10 or later.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python eval/run_eval.py            # replay, no key and no network
node --test eval/*.test.mjs        # 22 tests of the guard and the date checks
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

- 20 short, fictional CVs, 10 in English and 10 in Vietnamese. This is not evidence of accuracy on real CVs.
- The recorded model answers came from a sub-agent of a Claude session that read several prompts in one sitting, not from one API call per prompt. It may have seen other context from that session.
- Live mode has been tested against a stub server. A first try with a real key reached Gemini, which was overloaded, so no live result exists yet.
- The date check reads one job per line with a date range. Its sample is fictional, and it has unit tests but no accuracy test on real CVs.
- Personal details are removed only on labelled lines and in the first three lines. A name deeper in the text stays.
- The meaning check is a model and can be wrong.
- The phone screenshot is a 430 x 932 browser viewport, not a real iPhone.

## How this was made

The product idea, scope and acceptance rules are Ngoc's. The code, our fictional data, tests and this text were written with Claude, an AI assistant. The external test set was written with Gemini. ChatGPT reviewed version 1.

## Files

| Path | What it is |
|---|---|
| `app/engine.js` | Agent, prompts and guard, shared by the page and the tests |
| `app/consistency.js` | Date, GitHub and company checks |
| `app/template.html`, `app/build.mjs` | Page source and build |
| `data/`, `eval/gold.json` | Fictional job description, CVs and answer key |
| `data/external/` | External test set written by Gemini, unchanged |
| `eval/stress.json`, `eval/invented.json` | Planted wrong claims |
| `recordings/recordings.json` | Every recorded prompt and answer |
| `demo/` | Draft video and script |

License: MIT.
