#!/usr/bin/env python3
"""Run one bounded server-side Puppy Live task settlement sweep."""
import argparse
import json
import os
import re
import urllib.error
import urllib.request

from urllib.parse import urlsplit

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--origin", required=True, help="Your HTTPS server origin")
    p.add_argument("--token-file", help="Private path containing the scheduler secret")
    p.add_argument("--max-batches", type=int, default=4, choices=range(1,9))
    args = p.parse_args()
    url = urlsplit(args.origin)
    if url.scheme != "https" or not url.hostname or url.username or url.password or url.path not in ("", "/") or url.query or url.fragment or url.port not in (None, 443):
        p.error("Use a trusted HTTPS origin with no path")
    endpoint = args.origin.rstrip("/") + "/api/internal/task-settle"
    if args.token_file:
        with open(args.token_file, encoding="ascii") as f:
            token = f.read(257).strip()
    else:
        token = os.environ.get("TASK_SCHEDULER_TOKEN", "")
    if not re.fullmatch(r"[a-f0-9]{64}", token):
        p.exit(2, "Scheduler credential unavailable or invalid\n")
    opener = urllib.request.build_opener(NoRedirect)
    summary = {"checked": 0, "settled": 0, "batches": 0, "more": False}
    try:
        for _ in range(args.max_batches):
            req = urllib.request.Request(endpoint, data=b"", method="POST",
                headers={"Authorization":"Bearer "+token, "Cache-Control":"no-store"})
            with opener.open(req, timeout=30) as res:
                if res.status != 200:
                    raise ValueError("unexpected status")
                result = json.loads(res.read(4096))
            if result.get("ok") is not True or not all(type(result.get(k)) is int and 0<=result[k]<=12 for k in ("checked","settled")):
                raise ValueError("unexpected result")
            summary["checked"] += result["checked"]
            summary["settled"] += result["settled"]
            summary["batches"] += 1
            summary["more"] = result.get("more") is True
            if not summary["more"]:
                break
    except urllib.error.HTTPError as exc:
        p.exit(1, "Settlement call failed: HTTP %s\n" % exc.code)
    except (urllib.error.URLError, TimeoutError, ValueError, OSError):
        p.exit(1, "Settlement call failed; retry the next scheduled run.\n")
    print(json.dumps(summary, ensure_ascii=False))

if __name__ == "__main__":
    main()
