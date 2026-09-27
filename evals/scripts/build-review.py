#!/usr/bin/env python3
"""Prepare an iteration for skill-creator's benchmark + review viewer.

Usage: evals/scripts/build-review.py evals/workspace/iteration-N

1. For each run, copy the files the agent created or changed in app/ (compared
   with fixtures/app, ignoring node_modules/ and golden/) into outputs/files/,
   so the viewer shows the code next to answer.md.
2. Build <iteration>-review/eval-<skill>--<case>/<config>/run-1 symlinks plus
   eval_metadata.json - the layout scripts.aggregate_benchmark and
   eval-viewer/generate_review.py expect.
"""
import filecmp
import json
import shutil
import sys
from pathlib import Path

FIXTURE = Path(__file__).resolve().parent.parent / "fixtures" / "app"
SKIP_DIRS = {"node_modules", "golden"}


def changed_files(app: Path):
    for path in app.rglob("*"):
        rel = path.relative_to(app)
        if path.is_dir() or rel.parts[0] in SKIP_DIRS or path.is_symlink():
            continue
        original = FIXTURE / rel
        if not original.exists() or not filecmp.cmp(path, original, shallow=False):
            yield rel


def main():
    iteration = Path(sys.argv[1]).resolve()
    review = iteration.with_name(iteration.name + "-review")
    if review.exists():
        shutil.rmtree(review)
    review.mkdir()

    for index, meta in enumerate(sorted(iteration.glob("*/*/eval_metadata.json")), start=1):
        case_dir = meta.parent
        skill, case = case_dir.parent.name, case_dir.name
        eval_dir = review / f"eval-{index:02d}-{skill}--{case}"
        eval_dir.mkdir()
        # Case ids repeat across skills; give each a unique id/name for the benchmark.
        data = json.loads(meta.read_text())
        data["eval_id"] = index
        data["eval_name"] = f"{skill}/{case}"
        (eval_dir / "eval_metadata.json").write_text(json.dumps(data, indent=2))

        for run_dir in sorted(p for p in case_dir.iterdir() if p.is_dir()):
            app = run_dir / "app"
            if app.is_dir():
                dest = run_dir / "outputs" / "files"
                if dest.exists():
                    shutil.rmtree(dest)
                for rel in changed_files(app):
                    target = dest / rel
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy(app / rel, target)
            config_dir = eval_dir / run_dir.name
            config_dir.mkdir()
            (config_dir / "run-1").symlink_to(run_dir)

    print(f"review layout: {review}")


if __name__ == "__main__":
    main()
