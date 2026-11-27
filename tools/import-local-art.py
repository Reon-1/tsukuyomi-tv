#!/usr/bin/env python3
"""Restore exact local artwork from an asset-bearing checkout into this checkout."""

import argparse
import json
import os
from pathlib import Path
import re
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))

from tools.local_art import artwork_bytes, local_art_path, verified_bytes


def import_art(source_root, destination_root, inventory, *, check=False):
    pending = []
    for name, digest in inventory.items():
        if not re.fullmatch(r"[a-f0-9]{64}", digest):
            raise ValueError("Invalid artwork digest.")
        source = local_art_path(source_root, name)
        data = verified_bytes(source, digest, name)
        if check:
            continue
        destination = local_art_path(destination_root, name)
        if destination.exists():
            if artwork_bytes(destination) != data:
                raise ValueError(f"Local artwork would overwrite an existing file: {name}")
        else:
            pending.append((name, digest))

    for name, digest in pending:
        data = verified_bytes(local_art_path(source_root, name), digest, name)
        destination = local_art_path(destination_root, name)
        destination.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=destination.parent) as handle:
            handle.write(data)
            handle.flush()
            # Publish complete bytes. A concurrent file creation cannot be overwritten.
            os.link(handle.name, destination)
    return len(pending)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, nargs="?",
                        default=os.environ.get("TSUKUYOMI_ART_ROOT") or None,
                        help="Private checkout or snapshot, or set TSUKUYOMI_ART_ROOT")
    parser.add_argument("--check", action="store_true", help="Verify source artwork without copying")
    args = parser.parse_args()
    if args.source is None:
        parser.error("provide a private artwork root")
    inventory = json.loads((ROOT / "tools" / "local-art.json").read_text(encoding="utf-8"))
    try:
        count = import_art(args.source.resolve(strict=True), ROOT, inventory, check=args.check)
    except (OSError, ValueError) as error:
        sys.exit(str(error) if isinstance(error, ValueError) else "Local artwork could not be read or written.")
    print(f"Imported {count} files. Verified {len(inventory)} local artwork paths.")


if __name__ == "__main__":
    main()
