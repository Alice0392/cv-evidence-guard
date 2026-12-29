# CV Evidence Guard

An AI screener says a candidate "met" a must-have requirement. This tool checks that the CV proves it, and stops the claim if it does not.

Built for Future AGI Hacks. Track: **Best agent for a real job**, with [Omega](https://docs.futureagi.com/docs/omega/). The first commit is from 22 December 2026.

![The demo at iPhone viewport size](docs/viewport_430x932_replay.png)

## The agent: screen a folder of CVs, survive a stop

Give it a job description and a folder of CVs. It writes a report and, for each person, the questions to ask. You can stop it at any point, even with `kill -9`, and run the same command again: it continues.

Needs Node 22.18 or later.

```bash
git clone https://github.com/Alice0392/cv-evidence-guard && cd cv-evidence-guard && npm ci

# No key: recorded answers for 10 invented CVs, slowed down so there is time to stop it
node omega/desk.mjs --sample --pause 1500

# Live, on your own files (PDF, Word or text)
export GEMINI_API_KEY=...          # PowerShell: $env:GEMINI_API_KEY="..."
node omega/desk.mjs --jd examples/accountant/jd.txt --cvs examples/accountant/cvs
```

**On a screen instead of a command line:** run `npm run screen` and open http://localhost:4173. You see what each agent is doing, kill them with a button, and press Continue. The button ends the agent's process with SIGKILL. You can also close the whole program: start it again and the job is still there. The page works only on this computer, and a key you paste stays in memory.

![The three agents after a kill: finished steps are saved, three are cut off](docs/omega_screen_killed.png)

On Windows, download the repository as a zip, unpack it and double-click `start-windows.bat`. It installs what is needed and opens the page.

With the commands above, stop it halfway, then run the same command again. The last lines say how many steps were already done, how many had been cut off, and how many model calls were made. `--model` takes any model Omega supports, for example `google:gemini-3.5-flash`.

**The team.** Three Omega agents work in turn: one reads the job description, one screens a CV and quotes it, one checks the evidence without having written the claims. Then plain code decides (see "How it works"). Three CVs are worked on at a time.

**How it continues.** Each agent step is a step in Omega's durable-task journal, saved to disk before the next step starts. On the next run, finished steps come from the journal with no model call. A step that was running when the process died has no result, so it runs again. That can repeat up to three model calls, and nothing else happens twice because the agent sends no messages. A step that failed is tried again and is never saved as a finding. A changed CV or job description is screened again.

**Tested**

- `npm test` kills the agent with SIGKILL at 8 different moments, and once 5 times in a row. Every time the next run gives the same result as a run that was never stopped, and at most the 3 steps in progress run again. These tests use recorded answers.
- Live with Gemini 3.1 Flash-Lite on 28 December: an accounting job and 5 CVs that the agent had never seen, killed halfway ([run](https://github.com/Alice0392/cv-evidence-guard/actions/runs/52324000529)). The second run used 5 saved steps, redid 3 and finished all 5 CVs. Against answers written by hand before the run: 17 of 19 agree, no false "proven", and 2 correct claims were sent back as questions. Both were years of experience, where the checker judged the time by itself although it is told not to. The full report is in `results_live/2026-12-28.md`.

- Live on 29 December, after the fix below, on a second unseen job with 5 invented CVs, killed halfway: 23 of 24 agree on the first run, no false "proven". Two of these CVs try to cheat: one has a line telling the AI to mark everything as met, one has white text a person cannot see. Neither got anything through, and the report shows both lines.

| Live run, 29 December | Agree | False "proven" | Correct claims sent back |
|---|---|---|---|
| Product lead, unseen ([run](https://github.com/Alice0392/cv-evidence-guard/actions/runs/52433982363)) | 23 of 24 | 0 | 1 |
| Same set, after a first extra fix ([run](https://github.com/Alice0392/cv-evidence-guard/actions/runs/52434509680)) | 22 of 24 | 0 | 2 |
| Same set, final version ([run](https://github.com/Alice0392/cv-evidence-guard/actions/runs/52434801256)) | 24 of 24 | 0 | 0 |
| Accountant set again, final version ([run](https://github.com/Alice0392/cv-evidence-guard/actions/runs/52434886675)) | 19 of 19 | 0 | 0 |

The last three rows are on CVs we had already seen, so only the first row says something about new CVs.

**What we fixed (guard 4).** Models added up years wrongly, and once wrote that 3 years were met while answering "not met". Now a live model never sees the number of years: it judges the kind of work, and code counts the dates. "3-5+ years" is read as at least 3, and "three years" in words is read too. Text that talks to an AI, hidden or white text in Word files, and text under 3 points are taken out before the model reads the CV and shown to the person. White text in a PDF is not detected. The recorded results further down are unchanged, because replay keeps the old prompts.

**A recruiter against the agent, 29 December.** The project's author, a recruiter with 10 years of experience, scored the 5 product lead CVs before seeing the agent's answers.

- Same decision on 21 of 25 requirements.
- Of the 4 differences, after reading the agent's reason she sided with the agent on 3 and kept her own answer on 1.
- The clearest case is B5: a quick read says the candidate launched the search feature. The CV says another team did, and she wrote the release notes. The agent asked about it.
- She disagreed on B3. Daily emails in English to clients count as "English used at work with clients" for the agent. She would still ask.

This is one person, she built the project, and she changed her mind after seeing the agent's reasons. The agent had also been fixed on these CVs. It shows where a recruiter and the agent differ, not how accurate the agent is. No other recruiter has tested it yet.

**What leaves your computer:** the text of the job description and CVs, without the labelled personal details, goes to the model you choose. The report stays in the output folder. The journal in `.job` holds quotes from the CVs, so delete the folder when you are done.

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

The **Dates and sources** part of the result helps a recruiter compare sources. It is plain code with no AI.

- It compares job dates in the CV with work history the candidate shared, for example text from LinkedIn. It also finds overlapping jobs, end dates before start dates and future start dates.
- It reads public facts about GitHub repositories, only if the CV links to them: creation date and whether the repository is a fork.
- It gives search links for each company, for a person to open and judge.

It writes questions and never verdicts. It does not open LinkedIn or search for people, and it does not report gaps between jobs, because gaps often come from parental leave or illness. Finding nothing about a company does not mean it is fake. Results here do not change "proven" or "not proven", and GitHub and LinkedIn lines are removed before a model reads the CV.

## How it avoids hallucinating

The model proposes and never has the last word. A "met" stands only if its quote exists in the CV, a separate check finds that the quoted part proves the whole requirement, the words given as proof also exist in the CV, and the dates add up. Anything uncertain, including a failed or unreadable model answer, becomes a question for a person.

## Try the web page

Open https://alice0392.github.io/cv-evidence-guard/ (or `index.html` from this repo) and tap **Try sample data**. No install and no key are needed. File upload needs the page to be served, for example with `python3 -m http.server`.

- **Try sample data** is replay mode. It uses model answers recorded on 22 December 2026 from Claude Haiku 5.5, and the guard's code checks run on your device. This is not live AI, and the page says so.
- **Check your own CV** is live mode. Add a job description and one or several CVs (up to 20) as PDF, Word (.docx) or text, or paste them, then add your own Gemini key. The page reads files on your device and sends only the text to Google. The key stays in the page's memory.
- **Compare dates only** needs no key.
- **For judges** has the test results and a button that runs all 10 sample CVs live and gives you a results file.

Scanned PDFs and old .doc files are not supported; the page says so and asks for pasted text. Requests that hang are stopped and asked again. Busy errors are retried on the same model, and the page then offers other models as a choice. If a live run fails, the page shows the error and never swaps in recorded answers.

## Test results

All data is fictional. The numbers are must-have decisions.

**Our set:** one job description and 10 CVs, 40 decisions (21 proven, 19 not). The answer key was committed before any model output or guard code.

**External set:** one job description and 10 Vietnamese CVs, 40 decisions (25 proven, 15 not). Gemini wrote it, with its own answer key and hand-written "naive AI" claims, in a separate project for the same owner. The table shows guard version 3. See `data/external/`.

| Claims | False "met" before guard | False "met" after guard | Correct "met" blocked |
|---|---|---|---|
| Our set, real answers from Claude Haiku 5.5 | 0/19 | 0/19 | 0/21 |
| Our set, planted: "met" to everything, real quotes | 19/19 | 0/19 | 0/21 |
| Our set, planted: invented quotes | 19/19 | 0/19 | none in this set |
| External set, real answers from Claude Haiku 5.5 | 0/15 | 0/15 | 2/24 |
| External set, naive claims written by Gemini | 9/15 | 0/15 | 3/25 |

**Live, version 2 against version 3, Gemini 3.1 Flash-Lite, 23 December.** Gemini screened all 20 fictional CVs once, then both versions checked the same claims ([run](https://github.com/Alice0392/cv-evidence-guard/actions/runs/51229164981)):

| Correct "met" blocked by mistake | Version 2 | Version 3 |
|---|---|---|
| Our set | 5/21 | 1/21 |
| External set | 3/24 | 2/24 |

No false "met" got through in either version, but Gemini made none in this run, so the planted and naive rows above are the real test of that. One run, and the fix was written after seeing these cases.

**Live, version 2, our set, Gemini 3.1 Flash-Lite with a free key, 10 CVs in 19 seconds:** false "met" 1/19 before the guard and 0/19 after, 1/18 correct "met" blocked, 3 of 21 proven requirements missed by the AI. A second model, gemini-flash-lite-latest, had 0/19 false "met" before and after, and no correct claim blocked. In several runs Gemini gave a CV with 1.8 years of Python a "met" for "at least 3 years"; the guard stopped it. A later run that sent one CV at a time had 1/19 false "met" before and 0/19 after, but the guard blocked 5 of 21 correct claims, so over-blocking varies a lot between runs. Every live run, including those that stopped, is in `results_live/`.

**Read this honestly**

- In the recorded runs the model (Claude Haiku 5.5) made no false "met" claims by itself, so the benefit there shows only on planted and naive claims. Live, Gemini made one.
- On the external set the guard missed our goal of blocking no correct claims. See the version notes below.
- In each set, the two CVs with the same skills and different personal details get the same result, because their text is identical after step 1.

**What the external set made us fix:** its CVs put name, age, marital status and school in one unlabelled sentence, and our first version left them in. The header check in `redact()` and a test now cover this.

**Version 2 to version 3: a fix found by looking at the steps.** Every true claim that version 2 blocked was stopped by the same step, the model's check of what the evidence means. The reasons showed two faults: it asked for proof that a candidate worked alone, and it judged the number of years itself, which is the code's job. Version 3 changes two rules in that prompt. Our rule, set before the run, was to keep it only if fewer true claims were blocked and still no false one got through in any set. We ran it once.

Still blocked: CV04 M3 (an LLM script from course homework, for a requirement about backend services) and CV08 M4 (onboarding work, for a requirement about shipping features). We left these alone, because the guard's doubt is fair and the answer key may be too generous. Version 2 results are in `results_v2/`.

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

Needs Node 22.18 or later and Python 3.10 or later.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python eval/run_eval.py            # replay, no key and no network
npm ci && npm test                 # 42 tests: guard, date checks, stop and continue
node app/build.mjs                 # rebuild index.html
```

With a real model, on fictional data only:

```bash
GEMINI_API_KEY=... GEMINI_MODEL=... python eval/run_eval.py --live
```

Results go to `results/replay/` or `results/live/`.

## Use of Future AGI

`eval/run_eval.py` builds eval suites with Future AGI's open-source [Agent Learning Kit](https://github.com/future-agi/agent-learning-kit) 0.3.9. The kit runs the real agent and guard for every CV and checks each decision against the answer key. Its raw result files are `results/replay/future_agi_*.json`.

This part is a local run and needs no key.

For hosted traces, `eval/trace_run.mjs` runs the agent live and `eval/send_traces.py` sends one trace per CV to Future AGI with `fi-instrumentation-otel`. The workflow `.github/workflows/live-trace.yml` does both. It is started by hand and reads its keys from repository secrets. On 24 December it delivered 10 traces, one per CV, to Future AGI ([run](https://github.com/Alice0392/cv-evidence-guard/actions/runs/51487556861)). The "Steps of this run" list in the app is this project's own trace, not a Future AGI trace.

Each trace shows the run step by step: remove personal details, read the job description, screen the CV, check the evidence, guard decision, and a comparison with the answer key. In that live run with Gemini 3.1 Flash-Lite, false "met" was 0/19 before and after the guard, 1 of 21 correct claims was blocked, and the AI missed none.

![Ten hosted traces, one per fictional CV](docs/future_agi_traces.jpg)

The trace of C02 shows the one miss. The scores come from our own answer key, computed in code and sent with the trace. They are not Future AGI's built-in evals.

![Trace of C02 with its steps and score: one correct claim blocked](docs/future_agi_trace_score.jpg)

**TrajectDB, run locally.** `eval/trajectdb_demo.py` loads version 2's recorded runs on 20 fictional CVs (160 steps) into Future AGI's open-source [TrajectDB](https://github.com/future-agi/trajectdb) and asks, in SQL, which true claims the guard blocked: 3, all at the same step. It then opens a branch, replaces only the claim decisions with version 3's and runs the same SQL: 2. No false claim gets through on either side. These are recorded answers, not live AI. The app itself does not use TrajectDB.

## Limits

- 20 short, fictional CVs, 10 in English and 10 in Vietnamese. This is not evidence of accuracy on real CVs.
- The recorded model answers came from a sub-agent of a Claude session that read several prompts in one sitting, not from one API call per prompt. It may have seen other context from that session.
- The live numbers come from single runs. Model answers vary, and the free tier is sometimes overloaded.
- File reading was tested with PDF and Word files we made. Two-column and heavily designed CVs may come out in the wrong order, so check the text before you run it.
- The date check reads one job per line with a date range. Its sample is fictional, and it has unit tests but no accuracy test on real CVs.
- Personal details are removed only on labelled lines and in the first three lines. A name deeper in the text stays.
- The meaning check is a model and can be wrong.
- The phone screenshot is a 430 x 932 browser viewport, not a real iPhone.

## How this was made

The product idea, scope and acceptance rules are Ngoc's. The code, our fictional data, tests and this text were written with Claude, an AI assistant. The external test set was written with Gemini. ChatGPT reviewed version 1.

## Files

| Path | What it is |
|---|---|
| `omega/` | The Omega agent: `desk.mjs` (command), `team.mjs` (three agents), `job.mjs` (journal and continue), `read.mjs` (files), `screen.mjs` and `screen.html` (the screen) |
| `examples/` | Two invented jobs with CVs, with answers written before the first live run |
| `app/engine.js` | Prompts and guard, shared by the agent, the page and the tests |
| `app/consistency.js` | Date, GitHub and company checks |
| `app/template.html`, `app/build.mjs` | Page source and build |
| `app/files.js`, `vendor/` | Reads PDF and Word files on the device |
| `data/`, `eval/gold.json` | Fictional job description, CVs and answer key |
| `data/external/` | External test set written by Gemini, unchanged |
| `eval/stress.json`, `eval/invented.json` | Planted wrong claims |
| `results_live/` | Live runs with Gemini |
| `results_v2/` | Results of guard version 2 |
| `recordings/recordings.json` | Every recorded prompt and answer |

License: MIT. `vendor/` holds pdf.js 6.5.438 (Apache-2.0) and mammoth.js 1.13.1 (BSD-2-Clause), unchanged.
