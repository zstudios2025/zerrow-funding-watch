"""Builds the review page: page/template.html with TRACKER.md embedded, written to page/dist/index.html.

The funding scan runs this after each push and publishes the result as the review artifact.
"""
import json
import pathlib
import subprocess

ROOT = pathlib.Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "page" / "template.html"
OUT = ROOT / "page" / "dist" / "index.html"


def as_script_literal(value):
    # JSON inside <script> must not contain "<", or "</script>" in the data would end the block.
    return json.dumps(value).replace("<", "\\u003c")


def main():
    tracker = (ROOT / "TRACKER.md").read_text(encoding="utf-8")
    commit = subprocess.run(
        ["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True
    ).stdout.strip() or None

    html = TEMPLATE.read_text(encoding="utf-8")
    for marker, value in (("/*TRACKER_MD*/null", tracker), ("/*BUILT_FROM*/null", commit)):
        if html.count(marker) != 1:
            raise SystemExit(f"Template must contain {marker} exactly once")
        html = html.replace(marker, as_script_literal(value))

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    print(f"Wrote {OUT.relative_to(ROOT)} from commit {commit}")


if __name__ == "__main__":
    main()
