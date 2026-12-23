"""Finds true claims the guard blocked, then compares two versions of the guard on a branch, in a local TrajectDB.

trajectdb serve --data ./trajectdb_data --bind 127.0.0.1:4318
python eval/trajectdb_demo.py            standard library only

Main holds guard version 2 (results_v2/runs.json). The branch replaces only the claim decisions with the current guard's.
These are recorded model answers on 20 fictional CVs (replay), not live AI.
"""
import hashlib
import json
import pathlib
import subprocess
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = "http://127.0.0.1:4318"
KEYS = {"model": json.loads((ROOT / "eval/gold.json").read_text())["cvs"],
        "ext_model": json.loads((ROOT / "data/external/ground_truth.json").read_text())["answers"]}
NOW = time.time_ns()
CLAIMS = f"FROM spans WHERE kind='GUARDRAIL' AND attributes->>'load'='{NOW}'"  # earlier loads stay in the database and are not counted
BLOCKED = f"""SELECT attributes->>'cv' AS cv, attributes->>'req' AS req, attributes->>'check' AS stopped_by, attributes->>'why' AS why
{CLAIMS} AND attributes->>'before'='met' AND attributes->>'after'<>'proven' AND attributes->>'truth'='true'"""
WRONG = f"SELECT COUNT(*) AS n {CLAIMS} AND attributes->>'after'='proven' AND attributes->>'truth'='false'"


def post(path, body, branch=None):
    headers = {"Content-Type": "application/json", **({"X-TrajectDB-Branch": branch} if branch else {})}
    req = urllib.request.Request(URL + path, json.dumps(body).encode(), headers)
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req, timeout=30) as r:
        return json.load(r)


def steps(runs, claims_only=False):
    """One trace per CV. Ids depend only on the CV and the step, so a branch can replace a step."""
    out = []

    def add(key, name, kind, parent="", **attributes):
        trace, span = (hashlib.sha256(f"{NOW}{k}".encode()).hexdigest() for k in (key, key + name))
        out.append({"trace_id": trace[:32], "span_id": span[:16], "parent_span_id": parent, "name": name, "kind": kind, "status": "OK",
                    "start_ns": NOW, "end_ns": NOW + 1000, "attributes": {"load": str(NOW), **attributes}})
        return span[:16]

    for run in runs:
        tag, key = {"cv": run["cv"], "set": run["set"]}, run["set"] + run["cv"]
        root = add(key, f"Screen {run['cv']}", "AGENT", **tag)
        for step in run["trace"]:
            add(key, step["step"], "TOOL" if step["kind"] == "code" else "LLM", root, **tag)
        for r in run["results"]:
            truth = KEYS[run["set"]][run["cv"]]
            if r["type"] == "must" and r["id"] in truth:
                add(key, f"Claim {r['id']}", "GUARDRAIL", root, req=r["id"], truth=str(truth[r["id"]]).lower(),
                    **{k: r[k] for k in ("before", "after", "check", "why")}, **tag)
    return [s for s in out if s["kind"] == "GUARDRAIL"] if claims_only else out


def report(title, branch=None):
    rows = post("/api/v1/query", {"query": BLOCKED}, branch)["rows"]
    wrong = post("/api/v1/query", {"query": WRONG}, branch)["rows"][0]["n"]
    print(f"{title}: {len(rows)} true claims blocked, {wrong} false claims let through")
    for r in sorted(rows, key=lambda r: (r["cv"], r["req"])):
        print(f"  {r['cv']} {r['req']} stopped by '{r['stopped_by']}': {r['why']}")


def main():
    old = json.loads((ROOT / "results_v2/runs.json").read_text())["runs"]
    new = []
    for name in KEYS:
        out = subprocess.run(["node", "eval/pipeline.mjs", "--set", name], cwd=ROOT, capture_output=True, text=True, check=True)
        new += json.loads(out.stdout)["runs"]
    loaded = steps(old)
    post("/api/v1/spans/batch", {"spans": loaded})
    print(f"Loaded {len(loaded)} steps from {len(old)} runs.")
    branch = f"new-check-{NOW}"
    post("/api/v1/branches", {"name": branch, "description": "same runs, new evidence check"})
    post("/api/v1/spans/batch", {"spans": steps(new, claims_only=True)}, branch)
    report("Main, guard version 2")
    report("Branch, current guard", branch)


if __name__ == "__main__":
    main()
