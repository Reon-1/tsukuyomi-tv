"""Path and digest checks for inventoried artwork."""

import hashlib
from pathlib import PurePosixPath

SUFFIXES = {".jpg", ".jpeg", ".png", ".svg"}
MAX_SIZE = 8 * 1024 * 1024


def local_art_path(root, name):
    relative = PurePosixPath(name)
    if (not relative.parts or relative.as_posix() != name or relative.is_absolute() or ".." in relative.parts
            or relative.parts[0] not in {"app", "themes", "tools"}
            or relative.suffix not in SUFFIXES):
        raise ValueError("Invalid local artwork inventory path.")
    path = root / relative
    if any((root.joinpath(*relative.parts[:count])).is_symlink()
           for count in range(1, len(relative.parts) + 1)):
        raise ValueError(f"Linked or outside artwork path: {name}")
    return path


def artwork_bytes(path):
    if not path.is_file() or path.stat().st_size > MAX_SIZE:
        raise ValueError("A required artwork file is missing or exceeds the byte limit.")
    with path.open("rb") as handle:
        data = handle.read(MAX_SIZE + 1)
    if len(data) > MAX_SIZE:
        raise ValueError("Artwork exceeds the byte limit.")
    return data


def verified_bytes(source, digest, name):
    data = artwork_bytes(source)
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Local artwork does not match its expected digest: {name}")
    return data
