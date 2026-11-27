"""Measure release KAGAMI workloads on a local snapshot."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

import deploy
from tools.kagami.hardware import numbers


TASKS = {
    "observatory": ["validate", "--json"],
    "forge": ["compile", "--json", "--asset", "assets/eternal/crimson_moon/moon_halo.png"],
    "atlas": ["compile", "--json", "--asset", "assets/cinematic/eclipse/hair.png"],
}


def run(binary, root, output, samples, illusion=False):
    summary = {}
    tasks = {"forge": TASKS["forge"], "illusion": ["illusion", "--json"]} if illusion else TASKS
    for name, args in tasks.items():
        durations = []
        for trial in range(samples + 1):
            with tempfile.TemporaryDirectory(dir=output) as trial_dir:
                bundle = Path(trial_dir) / "bundle"
                flags = ["--out-dir", str(bundle)] if name != "observatory" else []
                start = time.perf_counter()
                result = subprocess.run([binary, *args, "--root", root, *flags],
                                        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                        timeout=120, check=True)
                elapsed = (time.perf_counter() - start) * 1000
                if trial == 0:
                    reference = result.stdout
                else:
                    if result.stdout != reference:
                        raise ValueError("benchmark output varied between runs")
                    durations.append(elapsed)
                if flags:
                    with (bundle / "texture.png").open("rb") as handle:
                        digest = hashlib.file_digest(handle, "sha256").hexdigest()
                    if (digest != json.loads(reference)["output"]["sha256"]
                            or (bundle / "manifest.json").read_bytes() != reference):
                        raise ValueError("bundle differs from compiler report")
        (output / f"{name}.json").write_bytes(reference)
        summary[name] = numbers(durations)

    if illusion:
        return summary

    report = json.loads((output / "observatory.json").read_bytes())
    paths = {f"app/{name}" for name in deploy.ASSETS}
    payload = [report["assets"][name] for name in sorted(paths)]
    duplicate_files = [[report["assets"][name] for name in group["paths"] if name in paths]
                       for group in report["duplicates"]]
    summary["payload"] = {
        "files": len(payload),
        "uncompressed_bytes": sum(asset["file_bytes"] for asset in payload),
        "encoded_image_bytes": sum(asset["file_bytes"] for asset in payload if asset["image"]),
        "extra_identical_file_bytes": sum(sum(asset["file_bytes"] for asset in group[1:])
                                          for group in duplicate_files),
    }
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--binary", type=Path,
                        default=deploy.ROOT / "tools/kagami/target/release/kagami")
    parser.add_argument("--root", type=Path, default=os.environ.get("KAGAMI_ROOT") or deploy.ROOT)
    parser.add_argument("--output-dir", type=Path,
                        default=os.environ.get("KAGAMI_OUTPUT_DIR") or deploy.ROOT / ".local/kagami")
    parser.add_argument("--samples", type=int, default=7)
    parser.add_argument("--illusion", action="store_true",
                        help="Compare Forge halo cropping and Illusion glow/haze baking")
    args = parser.parse_args()
    if not 1 <= args.samples <= 30:
        parser.error("--samples must be between 1 and 30")
    try:
        root = args.root.resolve(strict=True)
        binary = args.binary.resolve(strict=True)
        parent = args.output_dir.resolve()
        if any(parent.is_relative_to(source / folder)
               for source in {root, deploy.ROOT} for folder in ("app", "themes", ".git")):
            raise ValueError("benchmark output overlaps source trees")
        parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        output = Path(tempfile.mkdtemp(prefix="benchmark-", dir=parent))
        summary = run(binary, root, output, args.samples, args.illusion)
        (output / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        sys.exit("Benchmark stopped. Check the release binary, matching artwork and output root privately.")
    print(f"{output.name}/summary.json")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
