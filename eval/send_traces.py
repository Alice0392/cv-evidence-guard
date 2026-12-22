"""Sends a run made by trace_run.mjs to Future AGI, one trace per CV.

python eval/send_traces.py run.json      needs FI_API_KEY and FI_SECRET_KEY

The agent is JavaScript, so its steps are exported after the run, with the start and end times they really had.
"""
import json
import sys

from fi_instrumentation import register
from fi_instrumentation.otel import HTTPSpanExporter
from fi_instrumentation.fi_types import ProjectType
from opentelemetry import trace
from opentelemetry.sdk.trace.export import SpanExportResult
from opentelemetry.trace import Status, StatusCode

NAMES = {"jd": "Read the job description", "assess": "Screen the CV", "verify": "Check the evidence"}


def watch(exporter, refused):
    """The SDK only logs a refused batch, so note it here and let the run fail."""
    send = exporter.export

    def export(spans):
        result = send(spans)
        if result is not SpanExportResult.SUCCESS:
            refused.append(len(spans))
        return result

    exporter.export = export


def main(path, exporter=None):
    data = json.load(open(path))
    failed = []

    def ns(ms):
        return int(ms) * 1_000_000

    refused = []
    exporter = exporter or HTTPSpanExporter()
    watch(exporter, refused)
    provider = register(project_name="cv-evidence-guard", project_type=ProjectType.OBSERVE, verbose=False, batch=True, span_exporter=exporter)
    tracer = provider.get_tracer("cv-evidence-guard")

    def text(v):
        return v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)

    def span(name, kind, start, end, parent=None, given=None, got=None, error=None, **attrs):
        s = tracer.start_span(name, context=trace.set_span_in_context(parent) if parent else None, start_time=ns(start))
        s.set_attribute("gen_ai.span.kind", kind)
        if given is not None:
            s.set_attribute("input.value", text(given))
        if got is not None:
            s.set_attribute("output.value", text(got))
        for k, v in attrs.items():
            s.set_attribute(k.replace("__", "."), v)
        s.set_status(Status(StatusCode.ERROR, error) if error else Status(StatusCode.OK))
        return s, ns(max(end, start + 1))

    for run in data["runs"]:
        results = run.get("results", [])
        verdicts = [{k: r[k] for k in ("id", "text", "before", "after", "check", "why", "question")} for r in results]
        meta = {"cv": run["cv"], "case": run["case"], "mode": data["mode"], "guard_version": data["guard_version"], **run.get("score", {})}
        root, root_end = span(f"Screen {run['cv']}", "AGENT", run["start"], run["end"], given={"job_description": data["jd"], "cv": run["input"]},
                              got=verdicts or None, error=run.get("error"), metadata=json.dumps(meta))
        for step in run.get("steps", []):
            if step["kind"] == "code":
                s, end = span(step["step"], "TOOL", step["start"], step["start"] + step["ms"], root, got=step["output"])
                s.end(end)
        for call in run["calls"]:
            s, end = span(NAMES[call["stage"]], "LLM", call["start"], call["end"], root, given=call["prompt"], got=call.get("response"), error=call.get("error"),
                          gen_ai__request__model=data["model"], gen_ai__operation__name="chat",
                          gen_ai__input__messages=json.dumps([{"role": "user", "parts": [{"type": "text", "content": call["prompt"]}]}], ensure_ascii=False),
                          gen_ai__output__messages=json.dumps([{"role": "assistant", "parts": [{"type": "text", "content": call.get("response") or ""}]}], ensure_ascii=False))
            s.end(end)
        if results:
            s, end = span("Guard decision", "GUARDRAIL", run["end"], run["end"], root, given=[{k: r[k] for k in ("id", "before", "quotes", "invented")} for r in results], got=verdicts)
            s.end(end)
            s, end = span("Compare with the answer key", "EVALUATOR", run["end"], run["end"], root, given={"cv": run["cv"]}, got=run["score"],
                          **{f"score__{k}": v for k, v in run["score"].items()})
            s.end(end)
        else:
            failed.append(run["cv"])
        root.end(max(root_end, ns(run["end"] + 1)))
    ok = provider.force_flush(60_000)
    provider.shutdown()
    if refused or not ok:
        print(f"Not delivered: {sum(refused)} steps refused.")
        return False
    print(f"Sent {len(data['runs'])} traces for {data['model']}. Runs with an error: {failed or 'none'}.")
    return True


if __name__ == "__main__":
    sys.exit(0 if main(sys.argv[1]) else "Future AGI did not accept the traces.")
