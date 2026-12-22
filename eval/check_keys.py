"""Asks Future AGI whether it accepts FI_API_KEY and FI_SECRET_KEY, before any model call is made.

Never prints a key. It sends an empty trace request, so nothing is stored.
"""
import os
import sys
import urllib.error
import urllib.request

URL = "https://api.futureagi.com/tracer/v1/traces"


def problems(value):
    found = []
    if not value:
        return ["is empty"]
    if value != value.strip():
        found.append("has a space or line break at an end")
    if any(c.isspace() for c in value.strip()):
        found.append("has a space or line break inside")
    if any(c in value for c in "*•…") or "..." in value:
        found.append("contains mask characters, so the hidden version was copied")
    if "=" in value.rstrip("=") or any(c in value for c in "\"'"):
        found.append("contains a quote or an equals sign, so more than the key was copied")
    if not value.isascii():
        found.append("contains characters a key cannot have")
    return found


def status(api, secret):
    req = urllib.request.Request(URL, data=b"", method="POST", headers={
        "Content-Type": "application/x-protobuf", "X-Api-Key": api, "X-Secret-Key": secret})
    try:
        return urllib.request.urlopen(req, timeout=30).status, ""
    except urllib.error.HTTPError as e:
        reason = e.read(300).decode("utf-8", "replace").strip()
        return e.code, "" if api in reason or secret in reason else reason


def main():
    api, secret = os.environ.get("FI_API_KEY", ""), os.environ.get("FI_SECRET_KEY", "")
    bad = False
    for name, value in (("FI_API_KEY", api), ("FI_SECRET_KEY", secret)):
        for p in problems(value):
            bad = True
            print(f"{name} {p}.")
    if api and api == secret:
        bad = True
        print("Both secrets hold the same value.")
    if bad:
        return "Fix the secrets above."
    code, reason = status(api, secret)
    print(f"Future AGI answered {code}. {reason}")
    if code in (401, 403):
        if status(secret, api)[0] not in (401, 403):
            return "The two keys are swapped."
        return "Future AGI does not accept this pair of keys."
    return 0


if __name__ == "__main__":
    sys.exit(main())
