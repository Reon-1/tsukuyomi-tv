"""Build the registered Cinematic Living Themes assets with Pillow and NumPy."""

import hashlib
import json
from pathlib import Path
import shutil

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "app/assets/cinematic"
THEMES = ROOT / "themes"
LEGACY = THEMES / "legacy"
PACK = json.loads((THEMES / "theme_manifest.json").read_text(encoding="utf-8"))
STAGE = (1920, 1080)
COLUMNS = 8
WALLPAPER_HASHES = {
    "eclipse": "29f3f4e1cc03ee2371342e477440ffcd475f535797198710205111df167c3d96",
    "deep_night": "dcb1f4058b49ed351d753b53cf1ec811e98e5cf55bfbb2a104725e5b4fbb27fc",
    "konoha_woods": "7de5dc79e4830781ec51c3372306c2714fbfddc9b301c30d730e7e6db19bce00",
    "amber_dusk": "1d59378c9e49083f8c0f65e88c17339c614cfc009ff37c4081183199c0a7f963",
}

# Aperture contour, painted iris ellipse, sclera samples (left/right), gaze limits.
# Coordinates refer to the original JPEGs. The far eyes in Deep Night and Konoha Woods remain painted.
EYES = {
    "eclipse": [
        ([(1450, 330), (1465, 318), (1482, 311), (1499, 310), (1518, 316),
          (1524, 322), (1500, 328), (1470, 337), (1460, 337)],
         (1486, 325, 20, 19), [(1459, 331), (1510, 321)], (3.5, 1.35)),
        ([(1610, 314), (1620, 302), (1633, 294), (1649, 292), (1659, 294),
          (1659, 316), (1638, 315), (1622, 314)],
         (1646, 308, 21, 19), [(1619, 310), (1619, 310)], (2.8, 1.05)),
    ],
    "deep_night": [
        ([(1486, 252), (1494, 238), (1507, 229), (1520, 225), (1534, 225),
          (1543, 228), (1543, 242), (1534, 246), (1512, 249), (1495, 252)],
         (1518, 238, 20.3, 17.2), [(1496, 247), (1538, 238)], (2.35, 1.05)),
    ],
    "konoha_woods": [
        ([(1423, 258), (1431, 247), (1446, 235), (1461, 229), (1475, 226),
          (1494, 226), (1490, 234), (1485, 241), (1472, 247), (1450, 254)],
         (1468, 239, 20.4, 16), [(1439, 249), (1488, 230)], (2.6, .95)),
    ],
    "amber_dusk": [
        ([(1401, 202), (1412, 194), (1421, 191), (1432, 189), (1438, 191),
          (1434, 195), (1422, 201), (1409, 207)],
         (1420, 195, 10.2, 10), [(1408, 203), (1435, 192)], (1.9, .8)),
        ([(1497, 164), (1504, 155), (1515, 151), (1526, 150), (1538, 150),
          (1535, 155), (1527, 161), (1511, 164)],
         (1516, 157, 11.1, 10), [(1501, 160), (1531, 155)], (2.1, .75)),
    ],
}

# Each patch has a crop, period and localized wind lobes. A lobe contains a
# center, influence radii, horizontal/vertical travel and relative phase.
WIND = {
    "eclipse": {
        "hair": ((1072, 264, 246, 293), 3260, [
            (1161, 414, 80, 123, 5.7, 5.1, .0),
            (1241, 475, 69, 77, 5.1, 1.4, .28),
        ]),
        "cloak": ((560, 817, 560, 263), 4170, [
            (907, 878, 166, 64, 7.5, 8.4, .43),
            (743, 1044, 162, 83, 8, 6, .68),
        ]),
    },
    "deep_night": {
        "hair": ((1132, 295, 188, 283), 3430, [
            (1229, 472, 54, 99, 4.9, 1.55, .12),
            (1250, 391, 57, 90, 2.8, 1.7, .39),
        ]),
    },
    "konoha_woods": {
        "hair": ((1088, 251, 230, 286), 3690, [
            (1146, 367, 58, 82, 4.4, 3.6, .03),
            (1210, 440, 74, 92, 5.8, 2.2, .22),
            (1250, 474, 50, 61, 3.3, 1.75, .44),
        ]),
    },
    "amber_dusk": {
        "hair": ((1158, 198, 234, 214), 3470, [
            (1214, 294, 62, 88, 5.6, 4.3, .02),
            (1278, 370, 59, 65, 5.4, 2.3, .29),
        ]),
    },
}

# Brushed rim light along the contours, away from eyes and UI. Radii and
# rotation describe soft elliptical strokes in stage pixels.
LIGHT = {
    "eclipse": ((228, 67, 87), [(1316, 167, 137, 29, -53), (1207, 433, 117, 45, -54),
                              (1758, 505, 161, 30, -8), (1093, 829, 166, 35, -38)]),
    "deep_night": ((143, 116, 240), [(1317, 151, 128, 31, -57), (1208, 424, 130, 25, -65),
                                   (1577, 508, 156, 30, -33), (1771, 660, 112, 36, -33)]),
    "konoha_woods": ((93, 174, 154), [(1252, 189, 135, 30, -52), (1165, 395, 112, 34, -63),
                                     (1323, 658, 143, 37, -49), (1598, 422, 115, 29, -13)]),
    "amber_dusk": ((230, 136, 88), [(1301, 177, 124, 26, -63), (1204, 322, 101, 28, -66),
                                  (1214, 694, 177, 29, -64), (1839, 527, 125, 34, 64)]),
}
# Screen placement, RGB tint and alpha gain for the primary wisp.
MIST = {
    "eclipse": ([730, 616, 590, 251], (186, 101, 109), 2.75),
    "deep_night": ([666, 712, 657, 235], (155, 148, 230), 4.25),
    "konoha_woods": ([690, 515, 620, 248], (142, 207, 188), 4.4),
    "amber_dusk": ([736, 673, 642, 243], (227, 166, 114), 3.45),
}
# Keep the deciduous artwork where it belongs. Other scenes use light and mist.
FOLIAGE = {"konoha_woods": ("maple", "leaf"), "amber_dusk": ("maple", "leaf")}


def open_image(path, mode, size):
    image = Image.open(path)
    image.load()
    if image.mode != mode or image.size != size:
        raise ValueError(f"Unexpected artwork format: {path} ({image.mode}, {image.size})")
    if mode == "RGBA" and image.getchannel("A").getextrema()[0] != 0:
        raise ValueError(f"Missing transparent pixels: {path}")
    return image


def smooth(value):
    value = np.clip(value, 0, 1)
    return value * value * (3 - 2 * value)


def grid(w, h):
    return np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))


def sample(pixels, x, y):
    x = np.clip(x, 0, pixels.shape[1] - 1)
    y = np.clip(y, 0, pixels.shape[0] - 1)
    col, row = x.astype(int), y.astype(int)
    right, below = np.minimum(col + 1, pixels.shape[1] - 1), np.minimum(row + 1, pixels.shape[0] - 1)
    u, v = (x - col)[..., None], (y - row)[..., None]
    top = pixels[row, col] * (1 - u) + pixels[row, right] * u
    bottom = pixels[below, col] * (1 - u) + pixels[below, right] * u
    return top * (1 - v) + bottom * v


def rgba(rgb, opacity):
    return Image.fromarray(np.dstack((np.clip(rgb, 0, 255).round(), (opacity * 255).round())).astype(np.uint8))


def eye_assets(wallpaper, directory, index, spec):
    contour, (cx, cy, rx, ry), samples, limits = spec
    x = min(min(p[0] for p in contour), int(cx - rx)) - 4
    y = min(min(p[1] for p in contour), int(cy - ry)) - 4
    w = max(max(p[0] for p in contour) + 1, int(cx + rx) + 2) - x + 4
    h = max(max(p[1] for p in contour) + 1, int(cy + ry) + 2) - y + 4
    aperture = Image.new("L", (w * 4, h * 4))
    ImageDraw.Draw(aperture).polygon([((a - x) * 4, (b - y) * 4) for a, b in contour], fill=255)
    aperture = aperture.resize((w, h), Image.Resampling.LANCZOS)
    alpha = np.asarray(aperture) / 255
    x_grid, y_grid = grid(w, h)
    image = np.asarray(wallpaper.crop((x, y, x + w, y + h))).astype(np.float32)
    ax, ay = x_grid + x - cx, y_grid + y - cy
    radius = np.sqrt((ax / rx) ** 2 + (ay / ry) ** 2)
    iris_alpha = smooth((1.025 - radius) * rx)
    # Extend the painted iris behind the lids with the nearest visible
    # pigment. Only pixels inside the stationary aperture can be seen.
    iris = image.copy()
    for col in range(w):
        interior = np.flatnonzero((alpha[:, col] >= .90) & (iris_alpha[:, col] > .4))
        if len(interior):
            closest = interior[np.abs(np.arange(h)[:, None] - interior[None, :]).argmin(axis=1)]
            iris[alpha[:, col] < .90, col] = image[closest[alpha[:, col] < .90], col]
    # Clean the painted pupil from the foundation using each painting's
    # own sclera colors, with a small seated shadow near the upper lid.
    sclera = np.asarray([wallpaper.getpixel(p) for p in samples], dtype=np.float32)
    blend = np.clip(.5 + ax / (2 * rx), 0, 1)[..., None]
    foundation = sclera[0] * (1 - blend) + sclera[1] * blend
    shadow = np.zeros_like(ay)
    for col in range(w):
        open_rows = np.flatnonzero(alpha[:, col] > .5)
        if len(open_rows):
            shadow[:, col] = .73 + .27 * smooth((y_grid[:, col] - open_rows[0]) / 10)
    foundation *= shadow[..., None]
    texture = Image.new("RGBA", (w * 3, h))
    texture.paste(rgba(foundation, smooth((1.13 - radius) * rx)), (0, 0))
    texture.paste(rgba(iris, iris_alpha), (w, 0))
    # Repaint registered wallpaper pixels over the moving iris. This fixed
    # foreground has an aperture in its alpha channel and needs no CSS mask.
    texture.paste(rgba(image, 1 - alpha), (2 * w, 0))
    texture.save(directory / f"eye-{index}.png", optimize=True)
    return [x, y, w, h, *limits]


def classic_eyes():
    directory = OUTPUT / "classic"
    directory.mkdir(parents=True, exist_ok=True)
    wallpaper = open_image(OUTPUT.parent / "living/eclipse/wallpaper.jpg", "RGB", STAGE)
    eyes = []
    for index, (side, box) in enumerate((
        ("left", (1368, 338, 143, 73)), ("right", (1630, 342, 117, 70))
    )):
        x, y, w, h = box
        iris = open_image(OUTPUT.parent / f"portrait/iris-{side}.png", "RGBA", (w, h))
        mask = open_image(LEGACY / f"eyes/aperture-{side}.png", "RGBA", (w, h)).getchannel("A")
        cover = wallpaper.crop((x, y, x + w, y + h)).convert("RGBA")
        cover.putalpha(mask.point(lambda alpha: 255 - alpha))
        texture = Image.new("RGBA", (w * 3, h))
        texture.paste(iris, (w, 0))
        texture.paste(cover, (2 * w, 0))
        texture.save(directory / f"eye-{index}.png", optimize=True)
        eyes.append([*box, 4.2, 1.55])
    return eyes


def wind_atlas(wallpaper, directory, role, spec):
    (x, y, width, height), period, lobes = spec
    density, frames = (.46, 50) if role == "cloak" else (.68, 48)
    w, h = int(width * density), int(height * density)
    columns = 5 if role == "cloak" else COLUMNS
    x_grid, y_grid = grid(w, h)
    sx, sy = x_grid * width / w, y_grid * height / h
    # Include space to sample outside the patch, including the edges of the stage.
    pixels = np.asarray(wallpaper.crop((x - 16, y - 16, x + width + 16, min(y + height + 16, STAGE[1]))))
    weights = []
    for cx, cy, rx, ry, dx, dy, phase in lobes:
        distance = ((sx + x - cx) / rx) ** 2 + ((sy + y - cy) / ry) ** 2
        weights.append((smooth(1 - distance), dx, dy, phase + sx / width * .16))
    edge = smooth(np.minimum.reduce([sx, width - 1 - sx, sy, height - 1 - sy]) / 17)
    fade = edge * smooth(sum(weight for weight, *_ in weights) * 8)
    atlas = Image.new("RGBA", (w * columns, h * (frames // columns)))
    for frame in range(frames):
        u = np.zeros_like(sx)
        v = np.zeros_like(sy)
        for weight, dx, dy, phase in weights:
            t = (frame / frames + phase) * 2 * np.pi
            swell = .80 * np.sin(t) + .14 * np.sin(2 * t + .8) + .06 * np.sin(3 * t - .5)
            lift = .86 * np.sin(t - .52) + .14 * np.sin(2 * t + .15)
            u += dx * weight * swell
            v += dy * weight * lift
        pixels_shifted = sample(pixels, sx + 16 - u * edge, sy + 16 - v * edge)
        tile = rgba(pixels_shifted, fade)
        atlas.paste(tile, (frame % columns * w, frame // columns * h))
    if max(atlas.size) > 2048:
        raise ValueError(f"{role} atlas exceeds the production texture limit: {atlas.size}")
    atlas.save(directory / f"{role}.png", optimize=True)
    return [x, y, width, height, columns, frames, period]


def aura(directory, key):
    color, strokes = LIGHT[key]
    x, y = grid(*STAGE)
    opacity = np.zeros_like(x)
    for cx, cy, rx, ry, angle in strokes:
        a = np.deg2rad(angle)
        u = (x - cx) * np.cos(a) + (y - cy) * np.sin(a)
        v = -(x - cx) * np.sin(a) + (y - cy) * np.cos(a)
        opacity += .30 * np.exp(-2.25 * ((u / rx) ** 2 + (v / ry) ** 2))
    opacity = np.clip(opacity - .006, 0, .34)
    mask = Image.fromarray((opacity * 255).round().astype(np.uint8))
    left, top, right, bottom = mask.getbbox()
    box = (left, top, right, bottom)
    mask = mask.crop(box).resize(((right - left) // 3, (bottom - top) // 3), Image.Resampling.LANCZOS)
    glow = Image.new("RGBA", mask.size, (*color, 0))
    glow.putalpha(mask)
    glow.save(directory / "aura.png", optimize=True)
    return [left, top, right - left, bottom - top]


def weather_icons():
    """Draw a six-cell monochrome sprite for the launcher readout."""
    size, scale = 24, 4
    strip = Image.new("RGBA", (size * 6, size))
    for index, kind in enumerate(("clear", "cloud", "fog", "rain", "snow", "storm")):
        tile = Image.new("RGBA", (size * scale, size * scale))
        draw = ImageDraw.Draw(tile)

        def line(points, width=1.5):
            draw.line([(round(x * scale), round(y * scale)) for x, y in points],
                      fill="white", width=round(width * scale), joint="curve")

        def ellipse(box, *, filled=False):
            box = tuple(round(value * scale) for value in box)
            if filled:
                draw.ellipse(box, fill="white")
            else:
                draw.ellipse(box, outline="white", width=round(1.5 * scale))

        if kind == "clear":
            ellipse((7, 7, 17, 17))
            for dx, dy in ((1, 0), (0, 1), (-1, 0), (0, -1), (.707, .707),
                           (.707, -.707), (-.707, .707), (-.707, -.707)):
                line([(12 + 7 * dx, 12 + 7 * dy), (12 + 10 * dx, 12 + 10 * dy)])
        elif kind == "fog":
            for left, right, y in ((5, 18, 7), (2, 21, 12), (6, 19, 17)):
                line([(left, y), (right, y)])
        else:
            y = 3 if kind == "cloud" else 0
            ellipse((2, 8 + y, 12, 16 + y), filled=True)
            ellipse((6, 3 + y, 17, 16 + y), filled=True)
            ellipse((12, 7 + y, 22, 16 + y), filled=True)
            line([(7, 13 + y), (17, 13 + y)], width=5)
            if kind == "rain":
                for x in (8, 13, 18):
                    line([(x, 18), (x - 2, 22)])
            elif kind == "snow":
                for x, y in ((6, 19), (12, 21), (18, 19)):
                    ellipse((x - 1, y - 1, x + 1, y + 1), filled=True)
            elif kind == "storm":
                line([(13, 16), (10, 19), (14, 19), (11, 23)])
        strip.paste(tile.resize((size, size), Image.Resampling.LANCZOS), (size * index, 0))
    strip.save(OUTPUT.parent / "weather-icons.png", optimize=True)


def build():
    if (PACK["schema_version"] != 3 or PACK["stage"] != list(STAGE)
            or PACK["themes"].keys() != WALLPAPER_HASHES.keys()):
        raise ValueError("Unexpected Cinematic Living Themes source manifest")
    registry = {}
    for key, source in PACK["themes"].items():
        directory = OUTPUT / key
        directory.mkdir(parents=True, exist_ok=True)
        path = THEMES / source["wallpaper"]
        if hashlib.sha256(path.read_bytes()).hexdigest() != WALLPAPER_HASHES[key]:
            raise ValueError(f"{path} changed. Re-register the eye apertures and wind patches.")
        wallpaper = open_image(path, "RGB", STAGE)
        shutil.copyfile(path, directory / "wallpaper.jpg")
        entry = {"eyes": [eye_assets(wallpaper, directory, i, spec) for i, spec in enumerate(EYES[key])],
                 "aura": aura(directory, key)}
        for role, spec in WIND[key].items():
            entry[role] = wind_atlas(wallpaper, directory, role, spec)
        smoke = open_image(THEMES / source["smoke"]["path"], "RGBA", (540, 280))
        box, tone, gain = MIST[key]
        entry["mist"] = box
        sx, sy = grid(*smoke.size)
        u, v = sx / (smoke.width - 1), sy / (smoke.height - 1)
        # Shape the source haze into a curved wisp. The tapered ends keep
        # the moving bounds from reading as a horizontal rectangle.
        taper = np.maximum(0, np.sin(np.pi * u)) ** 1.8
        ridge = .47 + .09 * np.sin(u * 2 * np.pi - .3)
        breadth = .14 + .06 * taper
        band = np.exp(-((v - ridge) / breadth) ** 2)
        tail = .34 * np.exp(-((v - ridge - .18) / .11) ** 2)
        texture = np.asarray(smoke.getchannel("A"))
        density = .52 * texture + .48 * np.percentile(texture, 84)
        alpha = np.minimum(137, density * gain * (band + tail) * taper)
        wisp = Image.new("RGBA", smoke.size, tone)
        wisp.putalpha(Image.fromarray(alpha.round().astype(np.uint8)))
        wisp.resize((324, 168), Image.Resampling.LANCZOS).save(directory / "mist.png", optimize=True)
        foliage = FOLIAGE.get(key, ())
        for role in foliage:
            leaf = LEGACY / "leaves" / f"{key}_{role}.png"
            open_image(leaf, "RGBA", (96, 96))
            shutil.copyfile(leaf, directory / f"{role}.png")
        registry[key] = entry
        files = ["wallpaper.jpg", "aura.png", "mist.png"] + [f"{role}.png" for role in foliage]
        files += [f"eye-{i}.png" for i in range(len(entry["eyes"]))]
        files += [f"{role}.png" for role in WIND[key]]
        data = {}
        for file in files:
            with Image.open(directory / file) as image:
                data[file] = image.size
        memory = lambda names: sum(data[name][0] * data[name][1] * 4 for name in names) / 2**20
        light = [name for name in files if name != "cloak.png"]
        print(f"{key}: {memory(light):.2f} MiB Light / {memory(files):.2f} MiB Full, "
              f"largest axis {max(map(max, data.values()))} px")
    registry["classic"] = {"eyes": classic_eyes()}
    weather_icons()
    (OUTPUT.parent.parent / "scene-art.js").write_text(
        "/* Generated by tools/build-theme-assets.py. */\nwindow.TsukuyomiSceneArt = " +
        json.dumps(registry, indent=4) + ";\n"
    )


if __name__ == "__main__":
    build()
