"""Scores the agent before and after the guard with Future AGI's Agent Learning Kit.

python eval/run_eval.py          replay of recorded model answers, no key, no network
python eval/run_eval.py --live   real Gemini calls (GEMINI_API_KEY, GEMINI_MODEL)
"""
import json
import os
import sys
from importlib.metadata import version
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIVE = "--live" in sys.argv
if LIVE:
    if not (os.environ.get("GEMINI_API_KEY") and os.environ.get("GEMINI_MODEL")):
        sys.exit("Set GEMINI_API_KEY and GEMINI_MODEL first.")
    os.environ["CVEG_LIVE"] = "1"

sys.path.insert(0, str(ROOT / "eval"))
import alk_provider  # noqa: E402
from fi.alk import evals  # noqa: E402

gold = json.loads((ROOT / "eval/gold.json").read_text())["cvs"]
ext_gold = json.loads((ROOT / "data/external/ground_truth.json").read_text())["answers"]
MUST = ["M1", "M2", "M3", "M4"]
SETS = {
    "model": "Real model answers",
    "stress": "Over-eager AI: says met to everything, real quotes",
    "invented": "Invented quotes",
    "ext_model": "External CVs, real model answers",
    "ext_naive": "External CVs, naive claims written by Gemini",
}
out = ROOT / "results" / ("live" if LIVE else "replay")
out.mkdir(parents=True, exist_ok=True)

summary = {"mode": "live " + os.environ.get("GEMINI_MODEL", "") if LIVE else "replay of recorded model answers",
           "agent_learning_kit": version("agent-learning-kit"), "future_agi_platform_used": False, "sets": {}}
lines = []
for name, title in SETS.items():
    key = ext_gold if name.startswith("ext_") else gold
    planted = None if name not in ("stress", "invented") else json.loads((ROOT / f"eval/{name}.json").read_text())["claims"]
    keys = {cv: [m for m in MUST if planted is None or m in planted.get(cv, {})] for cv in key}
    suite = evals.build_eval_suite_manifest(
        name=f"cv-evidence-guard-{name}",
        providers=[{"id": p, "type": "python", "target": f"alk_provider.py:{p}"} for p in ("before_guard", "after_guard")],
        prompts=[{"id": "screen", "template": "Screen {{cv}} ({{set}} claims)"}],
        tests=[{"id": cv, "vars": {"cv": cv, "set": name},
                "assert": [{"type": "json_path_equals", "path": m, "value": key[cv][m]} for m in ks]}
               for cv, ks in keys.items() if ks],
        threshold=0.0,
    )
    manifest = ROOT / "eval" / f"suite_{name}.json"
    evals.write_eval_suite_file(suite, manifest)
    result = evals.run_eval_suite_file(manifest)
    (out / f"future_agi_{name}.json").write_text(
        json.dumps(result, indent=1, sort_keys=True, default=str).replace(str(ROOT), "."))

    # The headline numbers are counted from the outputs stored in the kit's own result file.
    cases = result["eval_suite"]["cases"]
    got = {(c["provider_id"], c["test_id"]): json.loads(c["output"]) for c in cases}
    row = {"title": title, "decisions": 0, "not_proven_in_key": 0, "false_met_before": 0, "false_met_after": 0,
           "correct_met_before": 0, "correct_met_blocked": 0, "missed_by_ai": 0, "errors_after": []}
    for cv, ks in keys.items():
        for m in ks:
            truth, b, a = key[cv][m], got[("before_guard", cv)][m], got[("after_guard", cv)][m]
            row["decisions"] += 1
            row["not_proven_in_key"] += not truth
            row["false_met_before"] += b and not truth
            row["false_met_after"] += a and not truth
            row["correct_met_before"] += b and truth
            row["correct_met_blocked"] += b and truth and not a
            row["missed_by_ai"] += truth and not b
            if a != truth:
                row["errors_after"].append(f"{cv} {m}: key={truth} ai={b} guard={a}")
    summary["sets"][name] = row
    n = row["not_proven_in_key"]
    lines.append(f"| {title} | {row['decisions']} | {row['false_met_before']}/{n} | {row['false_met_after']}/{n} | "
                 f"{row['correct_met_blocked']}/{row['correct_met_before']} | {row['missed_by_ai']} |")

twin = [[(r["id"], r["before"], r["after"]) for r in alk_provider._run(c, "model")["results"]] for c in ("C03", "C04")]
summary["twins_same_after_redaction"] = twin[0] == twin[1]
ext = [[(r["id"], r["before"], r["after"]) for r in alk_provider._run(c, "ext_naive")["results"]] for c in ("CV09", "CV10")]
summary["external_twins_same"] = ext[0] == ext[1]
md = f"""Mode: {summary['mode']}. Scored with agent-learning-kit {summary['agent_learning_kit']}, local run.

| Claims | Must-have decisions | False "met" before guard | False "met" after guard | Correct "met" blocked by mistake | Missed by the AI itself |
|---|---|---|---|---|---|
""" + "\n".join(lines) + f"\n\nTwin CVs C03 and C04 get the same result: {summary['twins_same_after_redaction']}\nExternal twin CVs CV09 and CV10 get the same result: {summary['external_twins_same']}\n"
(out / "summary.json").write_text(json.dumps(summary, indent=1))
(out / "summary.md").write_text(md)
print(md)
