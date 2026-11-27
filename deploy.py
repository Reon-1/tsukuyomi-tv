#!/usr/bin/env python3
"""Build and deploy the TSUKUYOMI widget with the official Tizen SDK."""

import argparse
import base64
from datetime import datetime, timezone
import hashlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import shutil
import ssl
import stat
import subprocess
import sys
import tempfile
from urllib.parse import unquote
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile


ROOT = Path(__file__).resolve().parent
APP_ID = "h3R7p2N8vQ.RemoteCheck"
PACKAGE_ID = "h3R7p2N8vQ"
VERSION = "1.15.1"
STABLE_VERSION = "1.14.0"
RELEASE_SHA256 = "bf5698d2207daa232f59080c16d13fbd65c85f0c5529ef55d7a3a5a6e2b21fdd"
ROLLBACK_VERSIONS = {
    RELEASE_SHA256: VERSION,
    "75699391a3f686ea0ab057d59417e17cd56d29cbfbb6166c7c47ec9f43b94f9f": STABLE_VERSION,
    "0a568a97f38c7a75d16f85f566c2bbc8739481b88da26058d9c225f2db320434": "1.15.0",
}

def eternal_assets():
    assets = json.loads((ROOT / "app/eternal-assets.json").read_text(encoding="utf-8"))
    if (not isinstance(assets, list) or not assets or assets.count("eternal-art.js") != 1
            or any(not isinstance(asset, str) or
                   not (asset == "eternal-art.js" or
                        re.fullmatch(r"assets/eternal/[a-z0-9_]+/[a-z0-9_]+\.(jpg|png)", asset))
                   for asset in assets)
            or len(set(assets)) != len(assets)):
        raise ValueError("Invalid generated Eternal Cycle asset allowlist.")
    return tuple(assets)


ASSETS = (
    "config.xml", "index.html", "style.css", "scene.css", "remote.js", "scene.js", "scene-art.js", "scene-content.js", "weather.js",
    "eternal.css", "eternal-effects.js", "rotation.js", "tv.js", "home-apps.js", "app-icons.js", "portrait-eyes.js", "tsukuyomi-icon-v131.png",
    "assets/close.png", "assets/open.png", "assets/mangekyo.png",
    "assets/youtube.png", "assets/netflix.png", "assets/spotify.png", "assets/weather-icons.png", "assets/wallpaper.jpg",
    "assets/konoha/branding/konoha-leaf-sigil.png",
    "assets/living/eclipse/wallpaper.jpg",
    "assets/cinematic/classic/eye-0.png", "assets/cinematic/classic/eye-1.png",
    "assets/cinematic/eclipse/cloak.png",
) + tuple(
    f"assets/cinematic/{theme}/{filename}"
    for theme in ("eclipse", "deep_night", "konoha_woods", "amber_dusk")
    for filename in ("wallpaper.jpg", "aura.png", "mist.png", "hair.png", "eye-0.png")
) + tuple(
    f"assets/cinematic/{theme}/{filename}"
    for theme in ("konoha_woods", "amber_dusk")
    for filename in ("maple.png", "leaf.png")
) + tuple(
    f"assets/cinematic/{theme}/eye-1.png"
    for theme in ("eclipse", "amber_dusk")
) + eternal_assets() + tuple(
    "assets/eternal/fonts/" + name for name in (
        "horizon-serif.woff", "horizon-italic.woff", "horizon-sans.woff", "horizon-light.woff",
        "OFL.txt", "SOURCE.txt"
    )
)
WIDGET = "{http://www.w3.org/ns/widgets}"
TIZEN = "{http://tizen.org/ns/widgets}"
SIGNATURE_NS = "http://www.w3.org/2000/09/xmldsig#"
SIGNATURE = "{" + SIGNATURE_NS + "}"
SIGNATURE_FILES = ("author-signature.xml", "signature1.xml")
TV_API_VERSION = "http://samsung.com/tv/metadata/devel.api.version"
SMART_HUB_ICON_SHA256 = "7860b7d703c317d78fcba1d1529a3ad91ffbeab302af9163c4b6719ee599fec2"


def validate_manifest(data, version=VERSION):
    manifest = ElementTree.fromstring(data)
    application = manifest.find(TIZEN + "application")
    profile = manifest.find(TIZEN + "profile")
    content = manifest.find(WIDGET + "content")
    icon = manifest.find(WIDGET + "icon")
    api = manifest.find(f"{TIZEN}metadata[@key='{TV_API_VERSION}']")
    if (
        manifest.tag != WIDGET + "widget"
        or manifest.get("id") != "https://example.org/tv/remote-check"
        or manifest.get("version") != version
        or application is None
        or application.get("id") != APP_ID
        or application.get("package") != PACKAGE_ID
        or application.get("required_version") != "3.0"
        or profile is None
        or profile.get("name") != "tv-samsung"
        or api is None
        or api.get("value") != "3.0"
        or content is None
        or content.get("src") != "index.html"
        or icon is None
        or icon.get("src") != "tsukuyomi-icon-v131.png"
    ):
        raise ValueError("Unexpected package identity, TV profile, or entry point.")
    origins = [access.attrib for access in manifest.findall(WIDGET + "access")]
    privileges = sorted(p.get("name", "") for p in manifest.findall(TIZEN + "privilege"))
    expected = sorted("http://tizen.org/privilege/" + name for name in
                      ("application.info", "application.launch", "tv.window", "internet"))
    if origins != [{"origin": "https://api.open-meteo.com", "subdomains": "false"}] or privileges != expected:
        raise ValueError("Unexpected widget access or privileges.")



def validate_network_policy(data):
    policies = []

    class MetaPolicy(HTMLParser):
        def handle_starttag(self, tag, attrs):
            attrs = dict(attrs)
            if tag == "meta" and (attrs.get("http-equiv") or "").lower() == "content-security-policy":
                policies.append(attrs.get("content"))

    MetaPolicy().feed(data.decode("utf-8"))
    if policies != ["connect-src https://api.open-meteo.com"]:
        raise ValueError("Unexpected widget CSP connect policy.")


def validate_signature(archive, filename, assets=ASSETS):
    data = archive.read(filename)
    signature = ElementTree.fromstring(data)
    if signature.tag != SIGNATURE + "Signature":
        raise ValueError(f"{filename} is not an XML signature.")
    signature_value = signature.findtext(SIGNATURE + "SignatureValue") or ""
    certificate_path = "/".join(SIGNATURE + part for part in ("KeyInfo", "X509Data", "X509Certificate"))
    certificate_value = signature.findtext(certificate_path) or ""
    signed_value = base64.b64decode("".join(signature_value.split()), validate=True)
    if not signed_value:
        raise ValueError(f"{filename} is missing SignatureValue.")
    certificate_der = base64.b64decode("".join(certificate_value.split()), validate=True)
    certificate = subprocess.run(
        ["openssl", "x509", "-inform", "DER", "-noout", "-startdate", "-enddate"],
        input=certificate_der, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False,
    )
    if certificate.returncode:
        raise ValueError(f"{filename} contains an unreadable signing certificate.")
    dates = dict(line.split("=", 1) for line in certificate.stdout.decode().splitlines())
    now = datetime.now(timezone.utc).timestamp()
    if not ssl.cert_time_to_seconds(dates["notBefore"]) <= now < ssl.cert_time_to_seconds(dates["notAfter"]):
        raise ValueError(f"{filename} contains a signing certificate outside its validity period.")


    # The SDK writes SignedInfo in exclusive canonical form, inheriting only
    # the signature namespace. Fail closed if its signature format changes.
    signed_info = signature.find(SIGNATURE + "SignedInfo")
    namespace = f' xmlns="{SIGNATURE_NS}"'.encode()
    canonical = re.search(rb"<SignedInfo>.*?</SignedInfo>", data, re.DOTALL)
    if (signed_info is None or not canonical
            or signed_info.find(SIGNATURE + "CanonicalizationMethod").get("Algorithm")
            != "http://www.w3.org/2001/10/xml-exc-c14n#"
            or signed_info.find(SIGNATURE + "SignatureMethod").get("Algorithm")
            != "http://www.w3.org/2001/04/xmldsig-more#rsa-sha512"):
        raise ValueError(f"Unexpected signing format in {filename}.")
    public = subprocess.check_output(
        ["openssl", "x509", "-inform", "DER", "-pubkey", "-noout"], input=certificate_der,
    )
    with tempfile.TemporaryDirectory() as directory:
        key = Path(directory) / "public.pem"
        value = Path(directory) / "signature.bin"
        key.write_bytes(public)
        value.write_bytes(signed_value)
        verified = subprocess.run(
            ["openssl", "dgst", "-sha512", "-verify", key, "-signature", value],
            input=canonical.group().replace(b"<SignedInfo>", b"<SignedInfo" + namespace + b">", 1),
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False,
        )
        if verified.returncode:
            raise ValueError(f"Could not verify the cryptographic signature in {filename}.")

    expected = set(assets)
    if filename == "signature1.xml":
        expected.add("author-signature.xml")
    for reference in signed_info.findall(SIGNATURE + "Reference"):
        uri = reference.get("URI", "")
        if uri == "#prop":
            continue  # The TV validates the SDK's signed widget properties.
        member = unquote(uri)
        if member not in expected:
            raise ValueError(f"Unexpected or duplicate signature reference in {filename}.")
        expected.remove(member)
        method = reference.find(SIGNATURE + "DigestMethod")
        digest = reference.findtext(SIGNATURE + "DigestValue") or ""
        if (method is None or method.get("Algorithm") != "http://www.w3.org/2001/04/xmlenc#sha512"
                or hashlib.sha512(archive.read(member)).digest()
                != base64.b64decode("".join(digest.split()), validate=True)):
            raise ValueError(f"Signature digest does not match {member}.")
    if expected:
        raise ValueError(f"Missing widget file signatures in {filename}.")


def validate_widget(widget, assets=ASSETS, version=VERSION):
    with ZipFile(widget) as archive:
        entries = archive.infolist()
        expected = set(assets + SIGNATURE_FILES)
        if len(entries) != len(expected) or {entry.filename for entry in entries} != expected:
            raise ValueError("The signed widget does not match the selected allowlist.")
        # Check declared expansion before CRC verification or any member read.
        if (sum(entry.file_size for entry in entries) > 32 * 1024 * 1024
                or any(entry.file_size > 8 * 1024 * 1024
                       or entry.flag_bits & 1
                       or stat.S_IFMT(entry.external_attr >> 16) not in (0, stat.S_IFREG)
                       or (entry.filename in SIGNATURE_FILES and entry.file_size > 128 * 1024)
                       for entry in entries)):
            raise ValueError("Invalid widget member type, encryption, or expansion size.")
        if archive.testzip():
            raise ValueError("A widget member failed its CRC check.")
        for filename in assets:
            if not archive.read(filename):
                raise ValueError(f"The widget contains an empty {filename}.")
        validate_manifest(archive.read("config.xml"), version)
        validate_network_policy(archive.read("index.html"))
        if hashlib.sha256(archive.read("tsukuyomi-icon-v131.png")).hexdigest() != SMART_HUB_ICON_SHA256:
            raise ValueError("The Smart Hub icon differs from the approved rollback.")
        for filename in SIGNATURE_FILES:
            validate_signature(archive, filename, assets)


def validate_stable_widget(widget):
    with widget.open("rb") as handle:
        version = ROLLBACK_VERSIONS.get(hashlib.file_digest(handle, "sha256").hexdigest())
    if version is None:
        raise ValueError("Widget does not match an approved rollback SHA-256.")
    with ZipFile(widget) as archive:
        assets = tuple(name for name in archive.namelist() if name not in SIGNATURE_FILES)
    validate_widget(widget, assets, version)
    return assets


def run(command, *, success=None):
    # SDK stdout can expose local certificate paths, endpoints and identifiers.
    result = subprocess.run(command, stdout=subprocess.PIPE if success else subprocess.DEVNULL,
                            stderr=subprocess.STDOUT, text=True, check=False)
    if result.returncode or (success and success not in result.stdout):
        raise ValueError(f"Tizen SDK did not confirm {command[1]} (exit {result.returncode}).")


def stage_app(destination, kagami_pilot=None, kagami_atlas=None, *, artwork_root=None, kagami_illusion=None):
    """Copy the production allowlist, then optionally apply one local overlay."""
    from tools.local_art import local_art_path, verified_bytes

    validate_manifest((ROOT / "app" / "config.xml").read_bytes())
    validate_network_policy((ROOT / "app" / "index.html").read_bytes())
    if sum(map(bool, (kagami_pilot, kagami_atlas, kagami_illusion))) > 1:
        raise ValueError("Select one experimental overlay.")
    artwork_root = artwork_root.resolve(strict=True) if artwork_root is not None else None
    roots = (ROOT,) if artwork_root is None else (ROOT, artwork_root)
    if any(destination.resolve().is_relative_to(root / folder)
           for root in roots for folder in ("app", "themes", ".git")):
        raise ValueError("Stage outside app/, themes/ and .git/.")
    art = (json.loads((ROOT / "tools" / "local-art.json").read_text(encoding="utf-8"))
           if artwork_root is not None else {})
    destination.mkdir(mode=0o700)
    for filename in ASSETS:
        source = ROOT / "app" / filename
        path = destination / filename
        expected = art.get(f"app/{filename}")
        if source.resolve() == source and not source.exists() and expected is not None:
            name = f"app/{filename}"
            data = verified_bytes(local_art_path(artwork_root, name), expected, name)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            continue
        if source.resolve() != source or not source.is_file():
            raise ValueError("A production asset is missing or uses a symlink.")
        path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, path)
    if kagami_pilot:
        from tools.kagami.pilot import apply_pilot
        return ASSETS + (apply_pilot(destination, kagami_pilot),)
    if kagami_atlas:
        from tools.kagami.atlas import apply_atlas
        return ASSETS + (apply_atlas(destination, kagami_atlas),)
    if kagami_illusion:
        from tools.kagami.illusion import apply_illusion
        return ASSETS + apply_illusion(destination, kagami_illusion)
    return ASSETS


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("profile", nargs="?", default=os.environ.get("TSUKUYOMI_TIZEN_PROFILE"),
                        help="Local signing profile for --build-only, or set TSUKUYOMI_TIZEN_PROFILE")
    parser.add_argument("--sdk", type=Path,
                        default=os.environ.get("TSUKUYOMI_TIZEN_SDK") or ROOT / ".tools" / "tizen-studio",
                        help="Tizen Studio root, or set TSUKUYOMI_TIZEN_SDK")
    parser.add_argument("--sdb", type=Path, default=os.environ.get("TSUKUYOMI_SDB") or None,
                        help="Explicit SDB executable for installation, or set TSUKUYOMI_SDB")
    parser.add_argument("--build-dir", type=Path,
                        default=os.environ.get("TSUKUYOMI_BUILD_DIR") or ROOT / ".tools",
                        help="Local signed build output root, or set TSUKUYOMI_BUILD_DIR")
    parser.add_argument("--artwork-root", type=Path, default=os.environ.get("TSUKUYOMI_ART_ROOT") or None,
                        help="Matching external artwork for missing stage assets, or set TSUKUYOMI_ART_ROOT")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--build-only", action="store_true", help="Build and check the signed widget")
    mode.add_argument("--install-widget", type=Path, help="Validate and install an already signed production widget")
    mode.add_argument("--restore-stable-widget", type=Path, help="Restore a digest-pinned stable widget")
    mode.add_argument("--stage-only", type=Path, help="Create an unsigned widget tree in a new directory")
    experiment = parser.add_mutually_exclusive_group()
    experiment.add_argument("--kagami-pilot", type=Path, metavar="FORGE_DIR",
                            help="Stage the Crimson Moon crop")
    experiment.add_argument("--kagami-atlas", type=Path, metavar="FORGE_DIR",
                            help="Stage the Eclipse hair atlas")
    experiment.add_argument("--kagami-illusion", type=Path, metavar="BUNDLE",
                            help="Stage the unsigned Crimson Moon Illusion experiment")
    parser.add_argument("--target", default=os.environ.get("TSUKUYOMI_TV_TARGET"),
                        help="Local SDB endpoint or set TSUKUYOMI_TV_TARGET privately")
    args = parser.parse_args()
    install = args.install_widget or args.restore_stable_widget
    experimental = args.kagami_pilot or args.kagami_atlas
    if args.kagami_illusion and not args.stage_only:
        parser.error("--kagami-illusion requires --stage-only")
    if experimental and not (args.build_only or args.stage_only):
        parser.error("experimental overlays require --stage-only or --build-only")
    if args.build_only and not args.profile:
        parser.error("provide a local signing profile for --build-only")
    if install and not args.target:
        parser.error("provide a local TV target for install or launch")
    if args.stage_only:
        stage_app(args.stage_only, args.kagami_pilot, args.kagami_atlas, artwork_root=args.artwork_root,
                  kagami_illusion=args.kagami_illusion)
        print(f"Staged unsigned widget: {args.stage_only.name}")
        return

    sdk = args.sdk.resolve()
    tizen = sdk / "tools" / "ide" / "bin" / "tizen"
    if not os.access(tizen, os.X_OK):
        raise ValueError("Tizen Web CLI is missing. Follow the README SDK setup.")
    if shutil.which("openssl") is None:
        raise ValueError("OpenSSL is required for the local certificate validity check.")
    if install:
        widget = install.resolve()
        if args.restore_stable_widget:
            validate_stable_widget(widget)
        else:
            validate_widget(widget)
    else:
        tools_dir = args.build_dir.resolve()
        if any(tools_dir.is_relative_to(ROOT / folder) for folder in ("app", "themes", ".git")):
            raise ValueError("Build output must be outside app/, themes/ and .git/.")
        tools_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
        prefix = "kagami-forge-" if experimental else "remote-check-"
        work = Path(tempfile.mkdtemp(prefix=prefix, dir=tools_dir))
        source = work / "app"
        assets = stage_app(source, args.kagami_pilot, args.kagami_atlas, artwork_root=args.artwork_root)

        # This static app's packaged files are the staged source files. The
        # standalone SDK can sign them directly without an Eclipse web build.
        run([tizen, "package", "-t", "wgt", "-s", args.profile, "--", source])
        widgets = list(source.glob("*.wgt"))
        if len(widgets) != 1:
            raise ValueError("The packager did not produce exactly one .wgt file.")
        validate_widget(widgets[0], assets)
        widget = work / ("TSUKUYOMI-KAGAMI.wgt" if experimental else "TSUKUYOMI.wgt")
        widgets[0].rename(widget)
        print(f"Signed widget passed local checks: {widget.relative_to(tools_dir)} (under the selected build directory)", flush=True)
        return

    sdb = args.sdb.resolve() if args.sdb else sdk / "tools" / "sdb"
    if args.sdb is None and not os.access(sdb, os.X_OK):
        sdb = ROOT / ".tools" / "sdb" / "data" / "tools" / "sdb"
    listing = subprocess.check_output([sdb, "devices"], text=True, timeout=10)
    if not any(line.split()[:3] == [args.target, "device", "UA50MU6100"] for line in listing.splitlines()):
        raise ValueError("SDB did not list the requested TV as online.")
    run([tizen, "install", "-s", args.target, "--name", widget.name, "--", widget.parent],
        success="Tizen application is successfully installed.")
    run([tizen, "run", "-s", args.target, "-p", APP_ID],
        success="Tizen application is successfully launched.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, subprocess.SubprocessError, ImportError):
        sys.exit("Stopped: a local file, dependency, or SDK command failed. Check the setup privately.")
    except (KeyError, AttributeError, BadZipFile, ElementTree.ParseError):
        sys.exit("Stopped: invalid widget or pilot metadata.")
    except ValueError as error:
        if isinstance(error, json.JSONDecodeError):
            sys.exit("Stopped: invalid JSON metadata.")
        sys.exit(f"Stopped: {error}")
