#!/usr/bin/env python3
"""Run the script-checkable expectations for every run in an iteration.

Usage: evals/scripts/grade-programmatic.py evals/workspace/iteration-N

For each <skill>/<case>/<config>/ run dir it finds expectations of the form
  "evals/scripts/typecheck.sh on the run app dir prints TYPECHECK: PASS"
  "evals/scripts/validate-query.sh <file> prints VALIDATE: PASS"
runs them against <run>/app, and writes <run>/programmatic.json:
  {"expectations": [{"text", "passed", "evidence"}]}
A grader agent then merges these with its judgement of the remaining
expectations into <run>/grading.json (skill-creator format).
"""
import json
import re
import subprocess
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent


def run(cmd, cwd):
    p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=300)
    out = (p.stdout + p.stderr).strip()
    return p.returncode == 0, out


def tail(text, n=1500):
    return text if len(text) <= n else "…" + text[-n:]


def grade_run(run_dir: Path, expectations):
    app = run_dir / "app"
    results = []
    for text in expectations:
        if "typecheck.sh" in text:
            ok, out = run([str(SCRIPTS / "typecheck.sh"), str(app)], app)
            results.append({"text": text, "passed": ok, "evidence": tail(out)})
            continue
        m = re.search(r"validate-query\.sh\s+(\S+)", text)
        if m:
            target = app / m.group(1)
            if not target.exists():
                results.append({"text": text, "passed": False, "evidence": f"{m.group(1)} was not written"})
                continue
            ok, out = run([str(SCRIPTS / "validate-query.sh"), str(target)], app)
            results.append({"text": text, "passed": ok, "evidence": tail(out)})
    return results


def main():
    iteration = Path(sys.argv[1]).resolve()
    for meta in sorted(iteration.glob("*/*/eval_metadata.json")):
        case_dir = meta.parent
        expectations = json.loads(meta.read_text())["assertions"]
        for run_dir in sorted(p for p in case_dir.iterdir() if (p / "app").is_dir()):
            results = grade_run(run_dir, expectations)
            (run_dir / "programmatic.json").write_text(json.dumps({"expectations": results}, indent=2))
            summary = " ".join("PASS" if r["passed"] else "FAIL" for r in results) or "(none)"
            print(f"{case_dir.parent.name}/{case_dir.name}/{run_dir.name}: {summary}")


if __name__ == "__main__":
    main()
