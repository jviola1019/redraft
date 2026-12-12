"""Restore the frozen research inputs from a private ZIP into a clean checkout."""
import argparse
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import os

ROOT = Path(__file__).resolve().parents[1]


def restore(archive, root, manifest):
    with ZipFile(archive) as src, TemporaryDirectory(dir=root) as tmp:
        staged = []
        # Only paths from the trusted repository manifest can become destinations.
        for entry in manifest:
            path = Path(entry["file"])
            if path.parent != Path("data/raw") or path.is_absolute():
                raise ValueError(f"Unexpected manifest path {path}")
            info = src.getinfo(path.as_posix())
            if info.file_size != entry["bytes"]:
                raise ValueError(f"Unexpected length for {path}")
            existing = root / path
            same = lambda data: hashlib.sha256(data).hexdigest() == entry["sha256"]
            data = src.read(info)
            if not same(data):
                raise ValueError(f"Digest mismatch for {path}")
            if existing.exists():
                if not same(existing.read_bytes()):
                    raise ValueError(f"Different file already present at {existing}. Use a fresh checkout.")
                continue
            new = Path(tmp) / path.name
            new.write_bytes(data)
            staged.append((new, existing))
        for new, existing in staged:
            existing.parent.mkdir(parents=True, exist_ok=True)
            os.link(new, existing)
    return len(staged)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--root", type=Path, default=ROOT, help="existing destination checkout")
    args = parser.parse_args()
    manifest = json.loads((ROOT / "data/clean/source_manifest.json").read_text())
    count = restore(args.archive, args.root, manifest)
    print(f"Verified {len(manifest)} frozen sources. Restored {count}.")
