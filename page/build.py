"""Builds a review page: a template with a tracker markdown file embedded, written to a dist folder.

The funding scan runs it with no arguments (TRACKER.md into page/). The RFP scan runs
`python3 page/build.py rfp/RFPS.md rfp/template.html rfp/dist/index.html`.
"""
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEFAULTS = ("TRACKER.md", "page/template.html", "page/dist/index.html")


def as_script_literal(value):
    # JSON inside <script> must not contain "<", or "</script>" in the data would end the block.
    return json.dumps(value).replace("<", "\\u003c")


def main():
    tracker_path, template_path, out_path = (ROOT / a for a in (sys.argv[1:4] if len(sys.argv) == 4 else DEFAULTS))
    tracker = tracker_path.read_text(encoding="utf-8")
    commit = subprocess.run(
        ["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True
    ).stdout.strip() or None

    html = template_path.read_text(encoding="utf-8")
    for marker, value in (("/*TRACKER_MD*/null", tracker), ("/*BUILT_FROM*/null", commit)):
        if html.count(marker) != 1:
            raise SystemExit(f"Template must contain {marker} exactly once")
        html = html.replace(marker, as_script_literal(value))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(html, encoding="utf-8")
    print(f"Wrote {out_path.relative_to(ROOT)} from commit {commit}")


if __name__ == "__main__":
    main()
