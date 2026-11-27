#!/usr/bin/env python3
"""Restore exact local artwork from an asset-bearing checkout into this checkout."""

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
SUFFIXES = {".jpg", ".jpeg", ".png", ".svg"}
MAX_SIZE = 8 * 1024 * 1024


def local_art_path(root, name):
    relative = PurePosixPath(name)
    if (not relative.parts or relative.as_posix() != name or relative.is_absolute() or ".." in relative.parts
            or relative.parts[0] not in {"app", "themes", "tools"}
            or relative.suffix not in SUFFIXES):
        raise ValueError("Invalid local artwork inventory path.")
    path = root / relative
    if path.resolve() != path:
        raise ValueError(f"Linked or outside artwork path: {name}")
    return path


def artwork_bytes(path):
    if not path.is_file() or path.stat().st_size > MAX_SIZE:
        raise ValueError("A required artwork file is missing or exceeds the byte limit.")
    with path.open("rb") as handle:
        return handle.read(MAX_SIZE + 1)


def import_art(source_root, destination_root, inventory):
    pending = {}
    for name, digest in inventory.items():
        if not re.fullmatch(r"[a-f0-9]{64}", digest):
            raise ValueError("Invalid artwork digest.")
        source = local_art_path(source_root, name)
        destination = local_art_path(destination_root, name)
        data = artwork_bytes(source)
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f"Local artwork does not match its expected digest: {name}")
        if destination.exists():
            if artwork_bytes(destination) != data:
                raise ValueError(f"Local artwork would overwrite an existing file: {name}")
        else:
            pending[destination] = data

    for destination, data in pending.items():
        destination.parent.mkdir(parents=True, exist_ok=True)
        with destination.open("xb") as handle:
            handle.write(data)
    return len(pending)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Private asset-bearing checkout or verified snapshot")
    args = parser.parse_args()
    inventory = json.loads((ROOT / "tools" / "local-art.json").read_text(encoding="utf-8"))
    try:
        count = import_art(args.source.resolve(strict=True), ROOT, inventory)
    except (OSError, ValueError) as error:
        sys.exit(str(error) if isinstance(error, ValueError) else "Local artwork could not be read or written.")
    print(f"Imported {count} files. Verified {len(inventory)} local artwork paths.")


if __name__ == "__main__":
    main()
