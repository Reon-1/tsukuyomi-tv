#!/usr/bin/env python3
"""Stage the offline, single-scene desktop demo beside the production widget."""

import argparse
import json
from pathlib import Path
import shutil

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
WIDTH, HEIGHT = 1920, 1080
CAPTIONS = [
    "The last light rests on the water.",
    "The hills hold their shape after sunset.",
    "Far from shore, the reflections fade.",
]


def stage_demo(destination):
    if destination.resolve().is_relative_to(ROOT):
        raise ValueError("Choose a new demo directory outside the source checkout.")
    destination.mkdir(mode=0o700)
    source = ROOT / "app"
    for pattern in ("*.js", "*.css"):
        for path in source.glob(pattern):
            shutil.copyfile(path, destination / path.name)
    shutil.copytree(source / "assets/eternal/fonts", destination / "assets/eternal/fonts")

    wallpaper = Image.new("RGB", (WIDTH, HEIGHT))
    paint = ImageDraw.Draw(wallpaper)
    for y in range(HEIGHT):
        light = max(0, 1 - abs(y - 545) / 545)
        paint.line((0, y, WIDTH, y), fill=(12 + int(17 * light), 22 + int(40 * light), 42 + int(51 * light)))
    paint.ellipse((1428, 174, 1554, 300), fill="#dcebea")
    paint.polygon([(0, 600), (362, 538), (658, 567), (995, 425), (1292, 548), (1650, 440),
                   (1920, 503), (1920, 706), (0, 706)], fill="#28445e")
    paint.polygon([(0, 663), (415, 625), (782, 664), (1160, 570), (1489, 683), (1920, 576),
                   (1920, 755), (0, 755)], fill="#182b43")
    for y in range(754, 1000, 9):
        span = 30 + (y - 754) // 2
        paint.line((1491 - span, y, 1491 + span, y), fill=(38, 58 + (y % 7), 77))
    assets = destination / "assets"
    wallpaper.save(assets / "wallpaper.jpg", quality=85, optimize=True)
    wallpaper.resize((320, 180), Image.Resampling.LANCZOS).save(assets / "thumbnail.jpg", quality=84)
    Image.new("RGBA", (1, 1)).save(assets / "mangekyo.png")  # Unused intro element.

    scene = {
        "id": "night", "name": "Blue Hour", "collection": "Desktop demo",
        "wallpaper": "assets/wallpaper.jpg", "thumbnail": "assets/thumbnail.jpg",
        "eyes": [], "effects": [], "captions": CAPTIONS, "typography": "copy",
        "idleShade": 0.50, "weights": [1, 1, 1, 1],
        "palette": "#e5eff4 #b5c7d9 #9db3c9 #b2dfed #85bbd8 #243950 #b6e7f1 "
                   "#121f30 #36536d #172737 #e2e9f0 #e4eff5 #bdcedd".split(),
    }
    registry = {"legacy": {}, "themes": {"night": scene}}
    (destination / "eternal-art.js").write_text(
        "window.TsukuyomiEternalArt = " + json.dumps(registry) + ";\n", encoding="utf-8"
    )
    html = (source / "index.html").read_text(encoding="utf-8")
    html = html.replace("connect-src https://api.open-meteo.com", "connect-src 'none'")
    html = html.replace('<script src="tv.js">', '<script src="demo-preferences.js"></script>\n    <script src="tv.js">')
    (destination / "index.html").write_text(html, encoding="utf-8")
    (destination / "demo-preferences.js").write_text(
        """(function () {
    var items = Object.create(null);
    items['tsukuyomi.preferences.v1'] =
        '{"intro":false,"handoff":false,"wallpaper":"night","themeMode":"manual"}';
    Object.defineProperty(window, 'localStorage', {value: {
        getItem: function (key) { return items[key] === undefined ? null : items[key]; },
        setItem: function (key, value) { items[key] = String(value); },
        removeItem: function (key) { delete items[key]; }
    }});
}());
""",
        encoding="utf-8",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, help="New directory outside the checkout")
    args = parser.parse_args()
    try:
        stage_demo(args.destination)
    except (OSError, ValueError):
        parser.exit(1, "Could not stage the demo. Choose a new directory outside the source checkout.\n")
    print("Open index.html in the staged demo directory.")
