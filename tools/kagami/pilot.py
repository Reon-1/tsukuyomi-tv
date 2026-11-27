"""Apply the version 1 Forge contract to a fresh Crimson Moon widget staging tree."""

import hashlib
import io
import json
import os
import stat
from pathlib import Path

LINK = "kagami-crimson-moon.css"
SOURCE = "assets/eternal/crimson_moon/moon_halo.png"
EFFECTS = ["moon_halo", "moon_halo-event"]


def check(condition, message):
    if not condition:
        raise ValueError(f"KAGAMI pilot: {message}")


def bundle_file(bundle, name, limit):
    directory = os.open(bundle, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
    finally:
        os.close(directory)
    with os.fdopen(fd, "rb") as handle:
        info = os.fstat(handle.fileno())
        check(stat.S_ISREG(info.st_mode) and info.st_size <= limit, f"invalid bundle file {name}")
        content = handle.read(limit + 1)
        check(len(content) <= limit, f"bundle file {name} exceeds its limit")
        return content


def read_recipe(bundle):
    def unique(pairs):
        result = dict(pairs)
        check(len(result) == len(pairs), "duplicate manifest field")
        return result

    recipe = json.loads(bundle_file(bundle, "manifest.json", 16 * 1024), object_pairs_hook=unique)
    check(isinstance(recipe, dict), "expected a manifest object")
    return recipe


def png_bytes(bundle, axes):
    data = bundle_file(bundle, "texture.png", 8 * 1024 * 1024)
    check(len(data) >= 24 and data[:16] == b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR"
          and all(0 < int.from_bytes(data[i:i + 4], "big") <= edge for i, edge in zip((16, 20), axes)),
          "compiled PNG header exceeds the pilot texture budget")
    return data


def raster(image, content):
    check(image.format == "PNG" and image.mode == "RGBA", "expected an RGBA PNG")
    check(not image.info, "expected a PNG without additional rendering metadata")
    image.load()
    return {"size": list(image.size), "file_bytes": len(content),
            "sha256": hashlib.sha256(content).hexdigest()}


def apply_pilot(stage: Path, bundle: Path) -> str:
    # The opt-in stage uses Pillow, already required by the asset importer.
    from PIL import Image

    recipe = read_recipe(bundle)
    check(recipe.get("schema_version") == 1 and recipe.get("theme") == "crimson_moon"
          and recipe.get("source_path") == SOURCE and recipe.get("effect_ids") == EFFECTS
          and recipe.get("output_file") == "texture.png"
          and recipe.get("placement") == "preserve-canvas" and recipe.get("anchor") == [0.5, 0.5]
          and recipe.get("gutter_px") == 2, "unsupported crop contract")
    new_bytes = png_bytes(bundle, (384, 384))
    original_path = stage / SOURCE
    old_bytes = original_path.read_bytes()

    with Image.open(io.BytesIO(old_bytes)) as original, Image.open(io.BytesIO(new_bytes)) as cropped:
        check(original.size == (384, 384), "unexpected original canvas")
        check(recipe.get("original") == raster(original, old_bytes)
              and recipe.get("output") == raster(cropped, new_bytes), "PNG metadata or hashes disagree")
        a = original.getchannel("A").getbbox()
        check(a is not None, "blank halo")
        x0, y0, x1, y1 = a
        ow, oh = original.size
        left, top, right, bottom = max(0, x0 - 2), max(0, y0 - 2), min(ow, x1 + 2), min(oh, y1 + 2)
        w, h = right - left, bottom - top
        check(recipe.get("alpha_bounds") == [x0, y0, x1 - x0, y1 - y0]
              and recipe.get("stored_rect") == [left, top, w, h]
              and cropped.size == (w, h) and (w, h) != (ow, oh)
              and recipe.get("rgba_bytes_saved") == 4 * (ow * oh - w * h)
              and cropped.tobytes() == original.crop((left, top, right, bottom)).tobytes(),
              "crop, gutter or RGBA values disagree with the original")

    registry = (stage / "eternal-art.js").read_text(encoding="utf-8")
    registry = json.loads(registry.split("window.TsukuyomiEternalArt = ", 1)[1].strip().removesuffix(";"))
    uses = [(theme, effect["id"], effect["layer"]) for theme, spec in registry["themes"].items()
            for effect in spec["effects"] if effect["texture"] == SOURCE]
    check(uses == [("crimson_moon", role, "atmosphere") for role in EFFECTS],
          "registry no longer maps both halo roles to the shared texture")
    index = stage / "index.html"
    html = index.read_text(encoding="utf-8")
    marker = '    <link rel="stylesheet" href="eternal.css">\n'
    check(html.count(marker) == 1, "cannot place the pilot stylesheet after Eternal styles")

    # CSS background-position percentages multiply the element minus raster size.
    # Keep the effect element's original dimensions, transform origin and animation.
    px = left / (ow - w) * 100 if ow != w else 0
    py = top / (oh - h) * 100 if oh != h else 0
    selectors = ",\n".join(f'#stage[data-theme="crimson_moon"] #eternal-atmosphere i[data-effect="{role}"]'
                           for role in EFFECTS)
    css = (f"{selectors} {{\n"
           f"    background-size: {w / ow * 100:.9f}% {h / oh * 100:.9f}%;\n"
           f"    background-position: {px:.9f}% {py:.9f}%;\n"
           "    background-repeat: no-repeat;\n"
           "}\n")
    (stage / LINK).write_text(css, encoding="utf-8", newline="\n")
    index.write_text(html.replace(marker, marker + f'    <link rel="stylesheet" href="{LINK}">\n'),
                     encoding="utf-8", newline="\n")
    original_path.write_bytes(new_bytes)
    return LINK
