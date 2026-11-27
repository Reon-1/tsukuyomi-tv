"""Rebuild the v1.5 atmosphere and the full irises from the supplied artwork."""

from math import exp
from pathlib import Path
from subprocess import check_output, run


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "app/assets"
LEGACY = ROOT / "themes/legacy"


def pixels(path):
    return check_output(["magick", str(path), "-depth", "8", "rgba:-"])


def png(path, width, height, data):
    run(
        ["magick", "-size", f"{width}x{height}", "-depth", "8", "rgba:-",
         "-strip", "PNG32:" + str(path)],
        input=data, check=True,
    )


def build_irises():
    portrait = ASSETS / "portrait"
    for side, width, height in (("left", 143, 73), ("right", 117, 70)):
        neutral = pixels(portrait / f"center-{side}.png")
        # The same iris is translated 5 px upward in the supplied up frame.
        # Its unobscured lower edge completes the fixed aperture's center cut.
        raised = pixels(portrait / f"up-{side}.png")
        stride = width * 4
        full = bytearray(neutral)
        for index in range(5 * stride, len(full), 4):
            offset = index - 5 * stride
            if raised[offset + 3] > full[index + 3]:
                full[index:index + 4] = raised[offset:offset + 4]
        png(portrait / f"iris-{side}.png", width, height, full)


def build_light():
    # Sample the outside of the left hair/collar silhouette in stage coordinates.
    # The soft edge drops to zero before it enters the flattened character.
    edge = [(0, 1330), (125, 1267), (245, 1190), (345, 1145), (449, 1108),
            (540, 1093), (633, 1060), (733, 1042)]
    width, height = 330, 366
    raw = bytearray()
    for row in range(height):
        y = row * 2
        (y0, x0), (y1, x1) = next((a, b) for a, b in zip(edge, edge[1:]) if a[0] <= y < b[0])
        line = x0 + (x1 - x0) * (y - y0) / (y1 - y0)
        height_fade = min(1, y / 90, (732 - y) / 120)
        strength = .39 * exp(-((y - 240) / 150) ** 2) + .44 * exp(-((y - 526) / 174) ** 2)
        for col in range(width):
            distance = line - (720 + col * 2)
            glow = exp(-((distance - 75) / 94) ** 2)
            edge_fade = max(0, min(1, (distance - 12) / 48))
            alpha = round(255 * strength * glow * edge_fade * height_fade)
            raw.extend((153, 21, 43, alpha))
    png(ASSETS / "aura-v15.png", width, height, raw)


def build_crow():
    run(
        ["magick", str(LEGACY / "crows/crow_02.png"), "-resize", "164x",
         "-channel", "RGB", "-fill", "#a25e69", "-colorize", "100", "+channel",
         "-strip", "PNG32:" + str(ASSETS / "crow-v15.png")],
        check=True,
    )


if __name__ == "__main__":
    build_irises()
    build_light()
    build_crow()
