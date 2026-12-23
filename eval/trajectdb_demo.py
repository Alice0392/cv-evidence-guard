"""Loads the recorded runs on 20 fictional CVs into a local TrajectDB and asks which true claims the guard blocked.

trajectdb serve --data ./trajectdb_data --bind 127.0.0.1:4318
python eval/trajectdb_demo.py            standard library only

These are recorded model answers (replay), not live AI.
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
BLOCKED = """SELECT attributes->>'cv' AS cv, attributes->>'req' AS req, attributes->>'check' AS stopped_by, attributes->>'why' AS why, trace_id
FROM spans WHERE kind='GUARDRAIL' AND attributes->>'before'='met' AND attributes->>'after'<>'proven' AND attributes->>'truth'='true'"""
WRONG = "SELECT COUNT(*) AS n FROM spans WHERE kind='GUARDRAIL' AND attributes->>'after'='proven' AND attributes->>'truth'='false'"


def post(path, body):
    req = urllib.request.Request(URL + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req, timeout=30) as r:
        return json.load(r)


def main():
    spans, now = [], time.time_ns()
    this_load = f" AND attributes->>'load'='{now}'"  # earlier loads stay in the database and are not counted

    def add(trace, name, kind, parent="", **attributes):
        n = len(spans)
        span_id = hashlib.sha256(f"{trace}{n}".encode()).hexdigest()[:16]
        spans.append({"trace_id": trace, "span_id": span_id, "parent_span_id": parent, "name": name, "kind": kind, "status": "OK",
                      "start_ns": now + n * 1000, "end_ns": now + n * 1000 + 500, "attributes": attributes})
        return span_id

    for name, key in KEYS.items():
        out = subprocess.run(["node", "eval/pipeline.mjs", "--set", name], cwd=ROOT, capture_output=True, text=True, check=True)
        for run in json.loads(out.stdout)["runs"]:
            tag = {"cv": run["cv"], "set": name, "load": str(now)}
            trace = hashlib.sha256(f"{name}{run['cv']}{now}".encode()).hexdigest()[:32]
            root = add(trace, f"Screen {run['cv']}", "AGENT", **tag)
            for step in run["trace"]:
                add(trace, step["step"], "TOOL" if step["kind"] == "code" else "LLM", root, **tag)
            for r in run["results"]:
                if r["type"] == "must" and r["id"] in key[run["cv"]]:
                    add(trace, f"Claim {r['id']}", "GUARDRAIL", root, req=r["id"], before=r["before"], after=r["after"], check=r["check"],
                        why=r["why"], truth=str(key[run["cv"]][r["id"]]).lower(), **tag)
    post("/api/v1/spans/batch", {"spans": spans})
    print(f"Loaded {len(spans)} steps from {len({s['trace_id'] for s in spans})} runs.")
    rows = post("/api/v1/query", {"query": BLOCKED + this_load})["rows"]
    print(f"True claims the guard blocked: {len(rows)}")
    for r in rows:
        print(f"  {r['cv']} {r['req']} stopped by '{r['stopped_by']}': {r['why']}")
    print("False claims it let through:", post("/api/v1/query", {"query": WRONG + this_load})["rows"][0]["n"])


if __name__ == "__main__":
    main()
