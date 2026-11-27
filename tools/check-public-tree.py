#!/usr/bin/env python3
"""Count selected privacy violations in a Git tree or index without printing matches."""

import argparse
from collections import Counter
import ipaddress
from pathlib import PurePosixPath
import re
import subprocess
import sys

PRIVATE_NAMES = {".tools", ".local", ".aws", ".ssh", ".gnupg", ".agents", ".codex", ".venv", "workspace",
                 "node_modules", "bckup", "test-results", "playwright-report", "sdb_dumps"}
PRIVATE_SUFFIXES = {".wgt", ".p12", ".pfx", ".key", ".pem", ".crt", ".cer", ".der", ".jks",
                    ".keystore", ".log", ".pcap", ".pcapng", ".har", ".dmp", ".trace", ".heapprofile", ".heapsnapshot"}
TEXT_SUFFIXES = {".html", ".css", ".js", ".cjs", ".json", ".xml", ".md", ".txt", ".py",
                 ".rs", ".sh", ".toml", ".ini", ".yml", ".yaml", ".svg", ".env"}
RULES = {
    "private_key": rb"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----",
    "token_shape": rb"\b(?:gh[pousr]_[a-zA-Z0-9]{20,}|github_pat_[a-zA-Z0-9_]{20,}|AKIA[A-Z0-9]{16})\b",
    "home_directory": rb"(?i)(?:/(?:home|Users)/[a-z0-9_.-]+/|[A-Z]:\\Users\\[a-z0-9_.-]+\\)",
    "device_identifier_assignment": rb"""(?i)\b(?:duid|device[_-]?serial)["']?\s*[:=]\s*["']?[a-z0-9+/_:-]{12,}""",
    "credential_assignment": rb"""(?im)\b(?:password|passwd|client_secret|access_token|api_key)["']?\s*[:=]\s*["'][^"'\r\n]{8,}["']""",
    "credential_in_url": rb"(?i)https?://[^\s/:]+:[^\s/@]+@",
}
IPV4 = re.compile(rb"(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?![\w.])")
# Document-only address ranges and loopback are fine in examples.
EXAMPLES = tuple(map(ipaddress.ip_network, ("192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24")))
LOCAL_ART_SUFFIXES = {".avif", ".gif", ".jpeg", ".jpg", ".png", ".svg", ".webp"}


def git(*args):
    return subprocess.check_output(["git", *args], stderr=subprocess.DEVNULL)


def private_name(name):
    path = PurePosixPath(name)
    return (bool(PRIVATE_NAMES.intersection(path.parts)) or path.suffix.lower() in PRIVATE_SUFFIXES
            or path.name in {"profiles.xml", "id_rsa", "id_ed25519", "credentials", "secrets.json"}
            or (path.name.startswith(".env") and name != ".env.example"))


def rules(name, data, include_tool=True):
    hits = set()
    if private_name(name):
        hits.add("private_file")
    path = PurePosixPath(name)
    if (path.suffix.lower() not in TEXT_SUFFIXES
            and path.name not in {".env.example", ".gitignore", "Cargo.lock", "package-lock.json"}):
        return hits
    if name == "tools/check-public-tree.py" and include_tool:
        # Ignore only the rule definitions, where regex literals describe secret shapes.
        start = data.find(b"RULES = {")
        end = data.find(b"IPV4 =", start)
        if 0 <= start < end:
            data = data[:start] + data[end:]
    for label, pattern in RULES.items():
        if re.search(pattern, data):
            hits.add(label)
    for match in IPV4.finditer(data):
        try:
            address = ipaddress.ip_address(match.group().decode("ascii"))
        except ValueError:
            continue
        # Four-part tool versions are common. Only classify IPv4 literals in
        # private/link-local ranges, or literals explicitly written as endpoints.
        endpoint = data[match.end():match.end() + 1] == b":"
        if (not address.is_loopback and not address.is_unspecified
                and not any(address in subnet for subnet in EXAMPLES)
                and (endpoint or address.is_link_local or (address.is_private and
                     address.packed[0] in (10, 172, 192)))):
            hits.add("ipv4")
            break
    return hits


def tree_entries(ref):
    if ref is None:
        for row in git("ls-files", "--stage", "-z").split(b"\0"):
            if row:
                info, name = row.split(b"\t", 1)
                mode, oid, stage = info.split()
                if stage != b"0":
                    raise ValueError("unmerged index")
                yield mode, oid, name
    else:
        # Resolve first so an arbitrary ref argument cannot be parsed as a flag.
        oid = git("rev-parse", "--verify", "--end-of-options", ref + "^{tree}").strip().decode("ascii")
        for row in git("ls-tree", "-r", "-z", oid).split(b"\0"):
            if row:
                info, name = row.split(b"\t", 1)
                mode, _, blob = info.split()
                yield mode, blob, name


def check(entries, public_source=False):
    counts = Counter()
    for mode, oid, raw in entries:
        name = raw.decode("utf-8", errors="replace")
        if mode not in {b"100644", b"100755"}:
            counts["nonregular_git_entry"] += 1
            continue
        path = PurePosixPath(name)
        # Never open worktree files or Git object contents for known private
        # file types. Binary asset provenance is checked separately.
        if private_name(name):
            counts["private_file"] += 1
        elif public_source and path.suffix.lower() in LOCAL_ART_SUFFIXES:
            counts["unreviewed_artwork"] += 1
        elif path.suffix.lower() in TEXT_SUFFIXES or path.name in {".env.example", ".gitignore", "Cargo.lock"}:
            counts.update(rules(name, git("cat-file", "blob", oid.decode("ascii"))))
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ref", help="Check a committed tree. The default checks the staged index.")
    parser.add_argument("--public-source", action="store_true", help="Also exclude local artwork")
    args = parser.parse_args()
    try:
        counts = check(tree_entries(args.ref), args.public_source)
    except (subprocess.SubprocessError, ValueError, OSError):
        sys.exit("Publication check could not read the requested Git tree.")
    for label, count in sorted(counts.items()):
        print(f"{label}: {count}")
    if not counts:
        print("No matches in the selected Git tree for the built-in privacy rules.")
    return 1 if counts else 0


if __name__ == "__main__":
    sys.exit(main())
