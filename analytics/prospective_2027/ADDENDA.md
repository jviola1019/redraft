# Addenda (append-only)

Each entry: UTC timestamp, commit, what was added, SHA-256. Entries may add the generator and the frozen prediction file. They may never change the protocol, the manifest or the endpoints.

| UTC | Commit | Item | SHA-256 |
|---|---|---|---|
| 2026-12-12 | (registration) | PROTOCOL.md, MANIFEST.sha256, verify_freeze.py | see MANIFEST.sha256 and test_protocol.py |
