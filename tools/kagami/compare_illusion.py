"""Verify private paired Chromium captures and compose before/after images."""

import argparse
import math
from pathlib import Path

from PIL import Image, ImageChops


def compare(folder):
    for width, height in [(1920, 1080), (1280, 720)]:
        scale = width / 1920
        # Union of the original scaled halo and the translated candidate,
        # with a two-device-pixel margin for raster sampling.
        envelope = (math.floor(980 * scale) - 2, 0,
                    math.ceil(1490 * scale) + 2, math.ceil(550 * scale) + 2)
        for profile in ("static", "light", "full", "reduced"):
            for view in ("home", "idle"):
                label = f"{height}-{profile}-{view}"
                with (Image.open(folder / f"baseline-{label}.png") as a,
                      Image.open(folder / f"illusion-{label}.png") as b):
                    if a.size != (width, height) or b.size != a.size:
                        raise ValueError(f"{label}: unexpected capture size")
                    before, after = a.convert("RGB"), b.convert("RGB")
                delta = ImageChops.difference(before, after)
                red, green, blue = delta.split()
                worst = ImageChops.lighter(ImageChops.lighter(red, green), blue)
                bounds = worst.getbbox()
                moving = profile in ("light", "full")
                if moving != bool(bounds):
                    raise ValueError(f"{label}: expected a change only for moving profiles")
                if bounds is None:
                    print(f"{label}: pixel-identical")
                    continue
                x, y, right, bottom = bounds
                if x < envelope[0] or y < envelope[1] or right > envelope[2] or bottom > envelope[3]:
                    raise ValueError(f"{label}: pixels outside the halo envelope changed: {bounds}")
                changed = width * height - worst.histogram()[0]
                print(f"{label}: {changed} changed pixels, max channel delta {worst.getextrema()[1]}/255")
                pair = Image.new("RGB", (width * 2, height))
                pair.paste(before, (0, 0))
                pair.paste(after, (width, 0))
                pair.save(folder / f"comparison-{label}.png")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("captures", type=Path)
    compare(parser.parse_args().captures)
