"""Verify local A/B artifacts and summarize private, frame-index-only TV samples."""

import argparse
from collections import defaultdict
import csv
import hashlib
import json
import math
import os
from pathlib import Path
import re
import statistics
import sys
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile

import deploy
from tools.kagami.atlas import PACKED
from tools.kagami.pilot import LINK, SOURCE


PILOTS = (
    ("forge", ".tools/kagami-forge-2yr0w5yk/TSUKUYOMI-KAGAMI.wgt",
     "c9400fbd242d3ee6e60639ad9fc34d1c486dd98c4ac16ff7445c9e1360e32a7c", LINK,
     {"index.html", SOURCE}),
    ("atlas", ".tools/kagami-forge-wzj1bc8k/TSUKUYOMI-KAGAMI.wgt",
     "ab17d7308077e0c85f39162d1e80d7aedf8f3bdbbc8d352242fbdbc62c253e0b", PACKED,
     {"scene.js"}),
)
COLUMNS = ("trial", "build", "scene", "motion", "viewport", "metric", "fps", "start_frame", "end_frame")
METRICS = {"cold_start", "warm_start", "input", "idle_wake", "transition_in",
           "transition_out", "visible_hold"}
RELEASES = {
    "release": ("release-tsukuyomi-1.15.1",
                "bf5698d2207daa232f59080c16d13fbd65c85f0c5529ef55d7a3a5a6e2b21fdd"),
    "rollback": ("release-tsukuyomi-1.15.0",
                 "0a568a97f38c7a75d16f85f566c2bbc8739481b88da26058d9c225f2db320434"),
}


def checked_path(relative, expected, root):
    if not re.fullmatch(r"\.tools/[a-z0-9][a-z0-9._-]*/[a-zA-Z0-9_-]+\.wgt", relative):
        raise ValueError("invalid documented artifact path")
    path = root / relative.removeprefix(".tools/")
    if path.resolve() != path or not path.is_file() or path.stat().st_size > 64 * 1024 * 1024:
        raise ValueError("invalid local widget")
    with path.open("rb") as handle:
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    if digest != expected:
        raise ValueError("artifact SHA-256 mismatch")
    return path, digest


def verify_release(root):
    checked = {}
    for label, (directory, expected) in RELEASES.items():
        path, digest = checked_path(f".tools/{directory}/TSUKUYOMI.wgt", expected, root)
        if label == "release":
            deploy.validate_widget(path)
        else:
            deploy.validate_stable_widget(path)
        checked[label] = {"sha256": digest, "bytes": path.stat().st_size}
    return checked


def verify(root=None):
    root = root or (deploy.ROOT / ".tools").resolve()
    state = (deploy.ROOT / "docs/PROJECT_STATE.md").read_text(encoding="utf-8")
    releases = re.findall(r"^\| (Current v1\.14\.0[^|]*|Immediate rollback[^|]*|Original v1\.13\.0[^|]*|v1\.[^|]*) \| "
                          r"`([^ `]+\.wgt)` \| `([a-f0-9]{64})` \|$", state, re.MULTILINE)
    if (not releases or not releases[0][0].startswith("Current v1.14.0")
            or not any(label.startswith("Immediate rollback") for label, _, _ in releases)):
        raise ValueError("signed release inventory missing")
    checked = {}
    baseline_path, baseline_digest = checked_path(*releases[0][1:], root)
    assets = deploy.validate_stable_widget(baseline_path)
    with ZipFile(baseline_path) as baseline:
        checked["stable"] = {"sha256": baseline_digest, "bytes": baseline_path.stat().st_size}
        for label, relative, expected, extra, changed in PILOTS:
            path, digest = checked_path(relative, expected, root)
            deploy.validate_widget(path, assets + (extra,), deploy.STABLE_VERSION)
            with ZipFile(path) as candidate:
                if {name for name in assets if candidate.read(name) != baseline.read(name)} != changed:
                    raise ValueError("unexpected pilot payload changes")
            checked[label] = {"sha256": digest, "bytes": path.stat().st_size}
    checked["rollbacks"] = []
    for _, relative, expected in releases[1:]:
        path, digest = checked_path(relative, expected, root)
        # Verify the documented immutable digest before opening an older archive
        # with a version-specific allowlist. The author must cover every member.
        with ZipFile(path) as archive:
            names = archive.namelist()
            if len(set(names)) != len(names) or archive.testzip():
                raise ValueError("invalid rollback archive")
            members = tuple(name for name in names if name not in deploy.SIGNATURE_FILES)
            for signature in deploy.SIGNATURE_FILES:
                deploy.validate_signature(archive, signature, members)
        checked["rollbacks"].append({"sha256": digest, "bytes": path.stat().st_size})
    return checked


def numbers(values):
    ordered = sorted(values)
    return {
        "n": len(values),
        "median_ms": round(statistics.median(values), 3),
        "p95_ms": round(ordered[math.ceil(0.95 * len(values)) - 1], 3),
    }


def summarize(handle):
    rows = csv.DictReader(handle)
    if tuple(rows.fieldnames or ()) != COLUMNS:
        raise ValueError("unexpected CSV columns")
    groups = defaultdict(dict)
    for line, row in enumerate(rows, 2):
        if line > 100_001:
            raise ValueError("too many physical samples")
        try:
            if set(row) != set(COLUMNS) or any(value is None for value in row.values()):
                raise ValueError
            trial, fps, start, end = (int(row[name]) for name in ("trial", "fps", "start_frame", "end_frame"))
            build, scene, motion, viewport, metric = (row[name] for name in COLUMNS[1:6])
            if (not 1 <= trial <= 1_000_000 or fps not in (120, 240) or not 0 <= start <= end <= 1_000_000_000
                    or build not in {"stable", "forge", "atlas"}
                    or scene not in {"crimson_moon", "eclipse"}
                    or (build == "forge" and scene != "crimson_moon")
                    or (build == "atlas" and scene != "eclipse")
                    or motion not in {"light", "full", "static", "reduced"}
                    or viewport not in {"1920x1080", "1280x720"} or metric not in METRICS):
                raise ValueError
            group = groups[(scene, motion, viewport, metric, fps)]
            if (build, trial) in group:
                raise ValueError
            group[build, trial] = (end - start) * 1000 / fps
        except (ValueError, TypeError):
            raise ValueError(f"invalid or duplicate measurement at CSV line {line}") from None
    if not groups:
        raise ValueError("no physical samples supplied")

    result = []
    for (scene, motion, viewport, metric, fps), group in sorted(groups.items()):
        summary = dict(scene=scene, motion=motion, viewport=viewport, metric=metric, camera_fps=fps)
        variants = {build: {trial: ms for (source, trial), ms in group.items() if source == build}
                    for build in ("stable", "forge", "atlas")}
        summary["samples"] = {build: numbers(list(samples.values()))
                              for build, samples in variants.items() if samples}
        paired = {}
        stable = variants["stable"]
        for build in ("forge", "atlas"):
            candidate = variants[build]
            trials = sorted(candidate.keys() & stable.keys())
            if trials:
                paired[build] = numbers([candidate[trial] - stable[trial] for trial in trials])
        summary["paired_deltas"] = paired
        result.append(summary)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    verify_parser = commands.add_parser("verify")
    verify_parser.add_argument("--artifact-root", type=Path,
                               default=os.environ.get("KAGAMI_ARTIFACT_ROOT") or deploy.ROOT / ".tools",
                               help="Directory containing the documented widget subdirectories")
    verify_parser.add_argument("--release", action="store_true",
                               help="Verify v1.15.1 and the immediate v1.15.0 rollback")
    reduce = commands.add_parser("summarize")
    reduce.add_argument("csv", type=Path)
    args = parser.parse_args()
    try:
        if args.command == "verify":
            root = args.artifact_root.resolve(strict=True)
            result = verify_release(root) if args.release else verify(root)
        else:
            with args.csv.open(encoding="utf-8", newline="") as handle:
                result = summarize(handle)
        print(json.dumps(result, indent=2))
    except (OSError, ValueError, KeyError, AttributeError, BadZipFile, ElementTree.ParseError):
        # A local path, archive member or rejected CSV cell can contain private data.
        sys.exit("Hardware validation failed. Check the local artifacts or CSV schema privately.")


if __name__ == "__main__":
    main()
