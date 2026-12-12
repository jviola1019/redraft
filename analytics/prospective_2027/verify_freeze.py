"""Refuse to generate 2027 forecasts unless every manifest file matches its registered hash.

Usage (from a checkout of the registration commit): python3 analytics/prospective_2027/verify_freeze.py
"""
import hashlib
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = Path(__file__).with_name("MANIFEST.sha256")


def mismatches():
    bad = []
    for line in MANIFEST.read_text().splitlines():
        expected, path = line.split("  ", 1)
        file = ROOT / path
        actual = hashlib.sha256(file.read_bytes()).hexdigest() if file.exists() else "missing"
        if actual != expected:
            bad.append((path, expected, actual))
    return bad


if __name__ == "__main__":
    bad = mismatches()
    for path, expected, actual in bad:
        print(f"CHANGED {path}: registered {expected[:12]}…, found {actual[:12]}…")
    print("freeze verified" if not bad else f"{len(bad)} frozen file(s) differ; generate from the registration commit")
    sys.exit(1 if bad else 0)
