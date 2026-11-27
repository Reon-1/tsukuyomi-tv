"""Validate and stage the unsigned Illusion 1 Crimson Moon experiment."""

import hashlib
import io
import json
import struct

from .pilot import bundle_file, check, raster, read_recipe

SOURCE = "assets/eternal/crimson_moon/moon_halo.png"
OUTPUT = "assets/eternal/crimson_moon/illusion-veil.png"
SCRIPT = "kagami-illusion.js"
BOX = [1002, 15, 477, 516]
CANVAS = [384, 384]
MIB = 1024 * 1024
ENCODED = 256 * 1024


def plain_png(data, size, bit_depths):
    header = b"\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR"
    check(len(data) >= 33 and data.startswith(header)
          and list(struct.unpack_from(">II", data, 16)) == size
          and data[24] in bit_depths and data[25] == 6, "invalid Illusion PNG header")
    # No ancillary chunks or decompressed metadata. Pillow checks CRC and decode.
    cursor = 33
    while data[cursor + 4:cursor + 8] == b"IDAT":
        cursor += struct.unpack_from(">I", data, cursor)[0] + 12
    check(cursor > 33 and data[cursor:] == b"\x00\x00\x00\x00IEND\xaeB\x60\x82",
          "expected only IDAT chunks and a terminal IEND")


def validate_bundle(stage, bundle):
    from PIL import Image

    try:
        recipe = read_recipe(bundle)
    except RecursionError as error:
        raise ValueError("Illusion manifest nesting exceeds limits") from error
    rect = recipe.get("stored_rect")
    check(type(rect) is list and len(rect) == 4 and all(type(n) is int for n in rect),
          "invalid Illusion rectangle")
    x, y, w, h = rect
    rgba = w * h * 4
    check(x >= 0 and y >= 0 and w > 4 and h > 4 and x + w <= 384 and y + h <= 384
          and rgba <= MIB // 2, "Illusion geometry or decoded budget exceeded")

    data = bundle_file(bundle, "texture.png", ENCODED)
    source = stage / SOURCE
    matte = bundle_file(source.parent, source.name, 512 * 1024)
    plain_png(matte, CANVAS, (8, 16))
    plain_png(data, [w, h], (8,))
    with Image.open(io.BytesIO(matte)) as image:
        image.verify()
    with Image.open(io.BytesIO(data)) as image:
        image.verify()
    with Image.open(io.BytesIO(data)) as image:
        output = raster(image, data)
        check(image.getchannel("A").getbbox() == (2, 2, w - 2, h - 2),
              "Illusion isolation gutter disagrees with alpha bounds")
        check(all(a or not (r or g or b) for r, g, b, a in image.get_flattened_data()),
              "Illusion transparent texels must be zero RGBA")

    # Exact R03 Observatory costs. Include the retained baseline halo for events
    # and fallback. Only journeys to or from Crimson Moon add a decoded URL.
    wall = 1920 * 1080 * 4
    active = wall + (384 * 384 + 48 * 48) * 4 + rgba
    preparing = max(30_078_300, 21_560_352 + wall + rgba, active + 8_517_948)
    check(active <= 15 * MIB and preparing <= 29 * MIB, "Illusion exceeds the scene residency budget")
    expected = {
        "schema_version": 1, "kind": "illusion-scene", "scene": "crimson_moon",
        "profiles": ["light", "full"], "role": "moon_halo",
        "source_path": SOURCE, "output_path": OUTPUT,
        "original": {"size": CANVAS, "file_bytes": len(matte), "rgba_bytes": 384 * 384 * 4,
                     "sha256": hashlib.sha256(matte).hexdigest()},
        "output": {**output, "rgba_bytes": rgba},
        "stored_rect": rect, "stage_box": BOX, "anchor_q16": [32768, 32768], "gutter_px": 2,
        "srgb_lut_version": 1, "kernel": "tent-clamp-half-up-v1",
        "encoder": "png-rgba8-best-adaptive",
        "glow": {"radius_texels": 6, "tint_srgb": [235, 85, 112], "intensity_q16": 53738},
        "haze": {"radius_texels": 20, "tint_srgb": [224, 125, 148], "intensity_q16": 24576},
        "opacity_permille": [105, 360], "translation_px": [-6, 3], "period_ms": 25200,
        "costs": {"static_rgba_bytes": wall, "light_rgba_bytes": active,
                  "full_rgba_bytes": active, "preparation_rgba_bytes": preparing},
    }
    check(json.dumps(recipe, sort_keys=True, allow_nan=False) == json.dumps(expected, sort_keys=True),
          "Illusion manifest differs from the supported contract")
    return expected, data


def replace(text, old, new):
    check(text.count(old) == 1, "Illusion staging hook no longer matches the launcher")
    return text.replace(old, new)


def scene_runtime(js):
    js = replace(js, "    var active;\n", """    var active;
    var illusion = window.TsukuyomiIllusion;
    if (illusion && illusion.version !== 1) {
        illusion = null;
    }
    var activeVeil;
""")
    js = replace(js, "        atmosphere.present(id && active.effects ? active : null,",
                 """        var showVeil = illusion && id === illusion.scene && effects.moving;
        if (showVeil && activeVeil === undefined && !request && awake) {
            return choose(active.key, 'illusion');
        }
        atmosphere.present(id && active.effects ? active : null,""")
    js = replace(js, "effects.home && !effects.busy && effects.moving && !request);",
                 "effects.home && !effects.busy && effects.moving && !request, showVeil && activeVeil ? illusion : null);")
    js = replace(js, "        active = theme;", "        active = theme;\n        activeVeil = assets.illusionVeil;")
    js = replace(js, """        var theme = themes[key];
        if (!awake || !theme || desired === theme) {""", """        var theme = themes[key];
        var refresh = kind === 'illusion';
        if (!awake || !theme || (!refresh && desired === theme)) {""")
    js = replace(js, "        if (ready && active === theme) {", "        if (!refresh && ready && active === theme) {")
    js = replace(js, "        var roles = Object.keys(urls);", "        if (refresh) { urls = {}; }")
    js = replace(js, "assets: {}, remaining: roles.length,", "assets: {},")
    js = replace(js, "var fade = active &&", "var fade = !refresh && active &&")
    js = replace(js, "            cancel();\n            if (usable()) {", """            cancel();
            if (refresh) {
                activeVeil = Boolean(loading.assets.illusionVeil);
                sync();
                return;
            }
            if (usable()) {""")
    js = replace(js, "        function load() {", """        function load() {
            if (illusion && theme.id === illusion.scene && effects.moving) {
                urls.illusionVeil = illusion.url;
                loading.assets.illusionVeil = false;
            }
            var roles = Object.keys(urls);
            loading.remaining = roles.length;
            if (!roles.length) {
                prepared();
                return;
            }""")
    js = replace(js, "                image.onload = function () { settled(true); };", """                image.onload = function () {
                    settled(role !== 'illusionVeil' || (image.naturalWidth === illusion.size[0] &&
                        image.naturalHeight === illusion.size[1]));
                };""")
    js = replace(js, "        if (request && ((!home", """        if (request && request.kind === 'illusion' && !moving) {
            cancel();
        }
        if (request && ((!home""")
    return js


def effects_runtime(js):
    js = replace(js, "    var previousLevel;", "    var previousLevel;\n    var previousVeil;")
    js = replace(js, "var initial = peak * .22;", "var initial = spec.floor === undefined ? peak * .22 : spec.floor;")
    js = replace(js, "var variant = {preset: spec.preset, scale: spec.scale, angle: angle};",
                 "var variant = {preset: spec.preset, scale: spec.scale, angle: angle, floor: spec.floor};")
    js = replace(js, "        node.style.animation = entry.animation;", """        if (spec.crop) {
            var crop = spec.crop;
            var canvas = spec.canvas;
            node.style.backgroundSize = (100 * crop[2] / canvas[0]) + '% ' + (100 * crop[3] / canvas[1]) + '%';
            // A crop can fill either axis when all removable border is on the other.
            node.style.backgroundPosition = (100 * crop[0] / (canvas[0] - crop[2] || 1)) + '% ' +
                (100 * crop[1] / (canvas[1] - crop[3] || 1)) + '%';
            node.style.backgroundRepeat = 'no-repeat';
            node.style.transformOrigin = '50% 50%';
        }
        node.style.animation = entry.animation;""")
    js = replace(js, """    function present(scene, level, allowEvents) {
        var changed = scene !== previousScene || level !== previousLevel;""", """    function veilSpec(spec, veil) {
        var result = Object.create(spec);
        result.texture = veil.url;
        result.box = veil.box;
        result.crop = veil.crop;
        result.canvas = veil.canvas;
        result.travel = veil.travel;
        result.floor = veil.opacity[0] / 1000;
        result.peak = veil.opacity[1] / 1000;
        result.duration = veil.period;
        result.scale = [1, 1];
        return result;
    }

    function present(scene, level, allowEvents, veil) {
        var changed = scene !== previousScene || level !== previousLevel || veil !== previousVeil;""")
    js = replace(js, "            previousLevel = level;", "            previousLevel = level;\n            previousVeil = veil;")
    return replace(js, "                    var count = spec.counts[level];", """                    if (veil && spec.id === veil.role) {
                        spec = veilSpec(spec, veil);
                    }
                    var count = spec.counts[level];""")


def apply_illusion(stage, bundle):
    recipe, png = validate_bundle(stage, bundle)
    # The experiment is qualified against this registered R03 layout. A new
    # layout needs its own cost report and review even if the matte still fits.
    for name, sha in (
        ("eternal-art.js", "33d0e34ce457f0a6ad14ee0a8ec0e1da7fb9f2e98040857a08450f5b731ee000"),
        ("scene-art.js", "729cd32e7d4711b8c1221d83ffe8483f216a477bc0b1c17d2446a1395929d6ec"),
    ):
        check(hashlib.sha256((stage / name).read_bytes()).hexdigest() == sha,
              "Illusion requires the reviewed R03 scene registry")
    data = {
        "version": recipe["schema_version"], "scene": recipe["scene"], "role": recipe["role"],
        "url": OUTPUT, "size": recipe["output"]["size"], "canvas": CANVAS,
        "box": BOX, "crop": recipe["stored_rect"], "travel": recipe["translation_px"],
        "opacity": recipe["opacity_permille"], "period": recipe["period_ms"],
    }
    script = "window.TsukuyomiIllusion = " + json.dumps(data, ensure_ascii=True) + ";\n"
    source = {name: (stage / name).read_bytes() for name in ("scene.js", "eternal-effects.js", "index.html")}
    marker = '    <script src="scene.js"></script>'
    updated = {
        "scene.js": scene_runtime(source["scene.js"].decode()).encode(),
        "eternal-effects.js": effects_runtime(source["eternal-effects.js"].decode()).encode(),
        "index.html": replace(source["index.html"].decode(), marker,
                              f'    <script src="{SCRIPT}"></script>\n' + marker).encode(),
    }
    additions = {OUTPUT: png, SCRIPT: script.encode("ascii")}
    delta = sum(map(len, additions.values())) + sum(len(data) - len(source[name]) for name, data in updated.items())
    check(delta <= ENCODED, "Illusion stage exceeds the total incremental payload budget")
    for name, data in additions.items():
        with (stage / name).open("xb") as handle:
            handle.write(data)
    for name, data in updated.items():
        (stage / name).write_bytes(data)
    return tuple(additions)
