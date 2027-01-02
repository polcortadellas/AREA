#!/usr/bin/env python3
"""Runs the tests that docs/TRACEABILITY.md names and prints a result per criterion.

Usage: scripts/check-features.py [FEATURE]   (for example ENG-RETRY, or BASE for the common base)
PASS: every test named in the row passes. FAIL: one fails, is skipped or does not exist.
MANUAL: the row names no test. Exits with 1 if anything fails.
Needs Docker, Go, and `make install` for the web and mobile tests.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GO_TEST = r"\bTest[A-Z]\w*"
JS_TEST = r"\]\(\.\./((?:web|mobile)/[^)]+\.test\.tsx?)\)"
MAKE_TEST = r"`make (test-[\w-]+)`"


def read_matrix():
    """Returns [(feature, title, [(number, criterion, tests)])] in the order of the document."""
    features = []
    rows = None
    for line in (ROOT / "docs/TRACEABILITY.md").read_text().splitlines():
        if line.startswith("#"):
            rows = None
            feature = re.match(r"### ([A-Z]+-[A-Z]+): (.+)", line)
            if feature or line.startswith("## Common base"):
                rows = []
                features.append((*(feature.groups() if feature else ("BASE", "common base")), rows))
        elif rows is not None and line.startswith("|"):
            cells = [c.strip() for c in re.split(r"(?<!\\)\|", line)[1:-1]]
            if cells[0] in ("#", "Feature") or set(cells[0]) <= set("-: "):
                continue
            if cells[0].isdigit():
                number, criterion = cells[:2]
            else:
                number, criterion = str(len(rows) + 1), cells[0]
            tests = re.findall(f"{JS_TEST}|{MAKE_TEST}|({GO_TEST})", line)
            rows.append((number, criterion, list(dict.fromkeys("".join(t) for t in tests))))
    return features


def run(*args, **kwargs):
    return subprocess.run(args, text=True, capture_output=True, **kwargs)


def start(*args):
    done = run("docker", "run", "--rm", "-d", *args)
    if done.returncode:
        sys.exit(f"Cannot start a throwaway container: {done.stderr.strip()}")
    return done.stdout.strip()


def wait_for(container, *check):
    for _ in range(60):
        if run("docker", "exec", container, *check).returncode == 0:
            return
        time.sleep(0.5)
    sys.exit(f"{check[0]} did not answer in 30 s")


def go_tests(names):
    """Same services and command as the Server job of ci.yml, always on a new PostgreSQL and Redis."""
    containers = []
    try:
        containers.append(start("-p", "127.0.0.1::5432", "-e", "POSTGRES_USER=area", "-e", "POSTGRES_DB=area_test",
                                "-e", "POSTGRES_HOST_AUTH_METHOD=trust", "postgres:17-alpine"))
        containers.append(start("-p", "127.0.0.1::6379", "redis:7.4-alpine"))
        postgres, redis = containers
        # -h, because while it initialises PostgreSQL only answers on its socket
        wait_for(postgres, "pg_isready", "-h", "127.0.0.1", "-U", "area", "-d", "area_test")
        wait_for(redis, "redis-cli", "ping")
        pg_address = run("docker", "port", postgres, "5432").stdout.strip()
        redis_address = run("docker", "port", redis, "6379").stdout.strip()
        env = os.environ | {"DATABASE_URL": f"postgres://area@{pg_address}/area_test?sslmode=disable",
                            "REDIS_URL": f"redis://{redis_address}/0"}
        done = run("go", "test", "-race", "-count=1", "-json", "-run", f"^({'|'.join(names)})$", "./...",
                   cwd=ROOT / "server", env=env)
    finally:
        if containers:
            run("docker", "rm", "-f", "-v", *containers)
    sys.stderr.write(done.stderr)
    seen = {}
    for line in done.stdout.splitlines():
        event = json.loads(line) if line.startswith("{") else {}
        if event.get("Action") == "build-output":
            sys.stderr.write(event["Output"])
        elif event.get("Test") and event["Action"] in ("pass", "fail", "skip"):
            # A skipped subtest counts for its test, which Go reports as passed
            seen.setdefault(event["Test"].split("/")[0], set()).add(event["Action"])
    return {name: problem(seen.get(name, set())) for name in names}


def problem(actions):
    if not actions:
        return "did not run: it does not exist or its package does not build"
    return "failed" if "fail" in actions else "skipped" if "skip" in actions else None


def js_test(path):
    app, file = path.split("/", 1)
    if not (ROOT / path).is_file():
        return "does not exist"
    if not (ROOT / app / "node_modules").is_dir():
        return "did not run: make install first"
    with tempfile.TemporaryDirectory() as tmp:
        report = Path(tmp) / "report.json"
        command = ["vitest", "run", "--reporter=json"] if app == "web" else ["jest", "--ci", "--json"]
        done = run("npx", "--no-install", *command, f"--outputFile={report}", file, cwd=ROOT / app)
        result = json.loads(report.read_text()) if report.is_file() else {}
    if done.returncode or not result.get("success"):
        return "failed"
    return None if result["numPassedTests"] == result["numTotalTests"] > 0 else "skipped"


def make_test(target):
    done = run("make", target, cwd=ROOT)
    if done.returncode == 0:
        return None
    sys.stderr.write("\n".join((done.stdout + done.stderr).splitlines()[-15:]) + "\n")
    return "failed"


def main():
    features = read_matrix()
    wanted = sys.argv[1].upper() if len(sys.argv) > 1 else ""
    if wanted:
        names = [f[0] for f in features]
        features = [f for f in features if f[0] == wanted]
        if not features:
            sys.exit(f"No feature {wanted} in docs/TRACEABILITY.md. There are: {', '.join(names)}")

    tests = list(dict.fromkeys(t for _, _, rows in features for _, _, named in rows for t in named))
    go = [t for t in tests if re.fullmatch(GO_TEST, t)]
    print(f"Running {len(tests)} tests named in docs/TRACEABILITY.md", file=sys.stderr)
    problems = go_tests(go) if go else {}
    for test in tests:
        if test not in problems:
            problems[test] = js_test(test) if "/" in test else make_test(test)

    count = {"PASS": 0, "FAIL": 0, "MANUAL": 0}
    for feature, title, rows in features:
        print(f"\n{feature}: {title}")
        for number, criterion, named in rows:
            failed = [t for t in named if problems[t]]
            status = "FAIL" if failed else "PASS" if named else "MANUAL"
            count[status] += 1
            print(f"  {number:>2}  {status:<6}  {criterion}")
            for test in failed:
                print(f"{'':14}{test}: {problems[test]}")
    print("\n" + ", ".join(f"{n} {status}" for status, n in count.items()))
    if count["MANUAL"]:
        print("MANUAL has no test: check it as the matrix says, in \"Where observed\".")
    return 1 if count["FAIL"] else 0


if __name__ == "__main__":
    sys.exit(main())
