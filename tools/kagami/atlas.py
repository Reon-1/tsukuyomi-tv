"""Validate schema 2 and install the Eclipse adapter in the staging tree."""

import io
import json

from .pilot import check, png_bytes, raster, read_recipe

SOURCE = "assets/cinematic/eclipse/hair.png"
PACKED = "assets/cinematic/eclipse/hair-packed.png"


def apply_atlas(stage, bundle):
    from PIL import Image

    recipe = read_recipe(bundle)
    check(recipe.get("schema_version") == 2 and recipe.get("kind") == "uniform-wind-atlas"
          and recipe.get("source_path") == SOURCE and recipe.get("output_file") == "texture.png"
          and recipe.get("placement") == "preserve-frame-box" and recipe.get("anchor") == [0, 0]
          and recipe.get("gutter_px") == 2, "unsupported atlas contract")
    original_bytes = (stage / SOURCE).read_bytes()
    packed_bytes = png_bytes(bundle, (2048, 2048))
    layouts = (stage / "scene-art.js").read_text(encoding="utf-8")
    hair = json.loads(layouts.split("window.TsukuyomiSceneArt = ", 1)[1].strip().removesuffix(";"))["eclipse"]["hair"]
    x, y, w, h, cols, count, period = hair
    check(cols > 0 and 0 < count <= 4096 and count % cols == 0
          and recipe.get("grid") == [cols, count // cols] and recipe.get("frame_count") == count
          and recipe.get("period_ms") == period and recipe.get("stage_box") == [x, y, w, h],
          "atlas metadata disagrees with the generated scene layout")
    rows = count // cols
    with Image.open(io.BytesIO(original_bytes)) as original, Image.open(io.BytesIO(packed_bytes)) as packed:
        check(recipe.get("original") == raster(original, original_bytes)
              and recipe.get("output") == raster(packed, packed_bytes), "atlas metadata or hashes disagree")
        ow, oh = original.size
        nw, nh = packed.size
        cw, ch, pw, ph = ow // cols, oh // rows, nw // cols, nh // rows
        check(ow % cols == oh % rows == nw % cols == nh % rows == 0
              and nw <= ow and nh <= oh and nw * nh < ow * oh
              and recipe.get("original_cell") == [cw, ch]
              and recipe.get("rgba_bytes_saved") == 4 * (ow * oh - nw * nh),
              "invalid atlas dimensions or savings")
        cell_alpha = original.crop((0, 0, cw, ch)).getchannel("A").getbbox()
        check(cell_alpha is not None, "empty atlas frame")
        ax, ay, ar, ab = cell_alpha
        left, top, right, bottom = ax - 2, ay - 2, ar + 2, ab + 2
        check(0 <= left < right <= cw and 0 <= top < bottom <= ch
              and [pw, ph] == [right - left, bottom - top]
              and recipe.get("alpha_bounds") == [ax, ay, ar - ax, ab - ay]
              and recipe.get("stored_rect") == [left, top, pw, ph], "invalid atlas crop or isolation gutter")
        for row in range(rows):
            for col in range(cols):
                sx, sy = col * cw, row * ch
                dx, dy = col * pw, row * ph
                source = original.crop((sx, sy, sx + cw, sy + ch))
                dest = packed.crop((dx, dy, dx + pw, dy + ph))
                check(source.getchannel("A").getbbox() == cell_alpha
                      and source.crop((left, top, right, bottom)).tobytes() == dest.tobytes(),
                      "atlas frame content, order or isolation disagrees with the original")

    scene = stage / "scene.js"
    js = scene.read_text(encoding="utf-8")

    def patch(old, new):
        nonlocal js
        check(js.count(old) == 1, "scene runtime has changed since the atlas adapter was reviewed")
        js = js.replace(old, new)

    # The optional asset uses the existing scoped scene request and timeout.
    # A decode error, wrong dimensions, or timeout keeps the original sheet.
    patch("    var active;\n", "    var active;\n    var packedHair;\n")
    patch("        active = theme;", "        active = theme;\n        packedHair = assets['packed-hair'];")
    patch("        var roles = Object.keys(urls);",
          f"        if (theme.id === 'eclipse') {{ urls['packed-hair'] = '{PACKED}'; }}\n"
          "        var roles = Object.keys(urls);")
    patch("                image.onload = function () { settled(true); };",
          f"                image.onload = function () {{ settled(role !== 'packed-hair' ||\n"
          f"                    (image.naturalWidth === {nw} && image.naturalHeight === {nh})); }};")
    patch("-(index % box[4]) * box[2] + 'px ' + -Math.floor(index / box[4]) * box[3]",
          "-(index % box[4]) * layer.drawBox[2] + 'px ' + -Math.floor(index / box[4]) * layer.drawBox[3]")
    patch("            background(layer.element, enabled && root + layer.role + '.png');",
          "            var packed = id === 'eclipse' && layer.role === 'hair' && packedHair;\n"
          "            background(layer.element, enabled && (packed || root + layer.role + '.png'));")
    draw = json.dumps([x + left * w / cw, y + top * h / ch, pw * w / cw, ph * h / ch])
    patch("                place(layer.element, box);\n"
          "                layer.element.style.backgroundSize = box[2] * box[4] + 'px ' + box[3] * box[5] / box[4] + 'px';",
          f"                layer.drawBox = packed ? {draw} : box;\n"
          "                place(layer.element, layer.drawBox);\n"
          "                layer.element.style.backgroundSize = layer.drawBox[2] * box[4] + 'px ' +\n"
          "                    layer.drawBox[3] * (box[5] / box[4]) + 'px';")
    (stage / PACKED).write_bytes(packed_bytes)
    scene.write_text(js, encoding="utf-8", newline="\n")
    return PACKED
