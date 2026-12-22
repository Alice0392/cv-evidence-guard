"""Provider for the Future AGI Agent Learning Kit: runs the real agent + guard for one CV."""
import json
import os
import subprocess
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


@lru_cache(maxsize=None)
def _run(cv, claim_set):
    cmd = ["node", str(ROOT / "eval/pipeline.mjs"), "--cv", cv, "--set", claim_set]
    if os.environ.get("CVEG_LIVE") == "1":
        cmd.append("--live")
    done = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
    if done.returncode:
        raise RuntimeError(done.stdout[-600:] + done.stderr[-600:])
    return json.loads(done.stdout)["runs"][0]


def _verdicts(kind, v):
    must = [r for r in _run(v["cv"], v["set"])["results"] if r["type"] == "must"]
    key, yes = ("before", "met") if kind == "before" else ("after", "proven")
    return json.dumps({r["id"]: r[key] == yes for r in must})


def before_guard(prompt, vars, test, provider):
    return _verdicts("before", vars)


def after_guard(prompt, vars, test, provider):
    return _verdicts("after", vars)
