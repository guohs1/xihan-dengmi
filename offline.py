"""Same offline gate on a maintainer's machine, CI and review branches."""
import subprocess
import sys
from pathlib import Path

commands = [
    "python -X utf8 check_holdout.py",
    "python -X utf8 build_learning.py --check",
    "python -X utf8 eval_build.py",
    "python -X utf8 eval_curation.py",
    "node build_app.mjs --check",
    "node build_worker.mjs --check",
    "node --check sw.js",
    "node eval_knowledge.mjs",
    "node eval_discovery.mjs",
    "node eval_coach.mjs",
    "node eval_v4.mjs",
    "node eval_v41.mjs",
    "node eval_learning.mjs",
    "node eval_learning.mjs --research",
    "node eval_feedback.mjs",
    "node eval_timeout.mjs",
    "node eval_bench.mjs",
]
if __name__ == "__main__":
    for cmd in commands:
        print(cmd, flush=True)
        args = cmd.split()
        if args[0] == "python":
            args[0] = sys.executable
        subprocess.run(args, cwd=Path(__file__).parent, check=True)
