"""Check paired Eclipse desktop captures from launcher.cjs."""

import argparse
import math
from pathlib import Path

from PIL import Image, ImageChops


def compare(folder):
    for width, height in [(1920, 1080), (1280, 720)]:
        scale = width / 1920
        rect = tuple(math.floor(v * scale) - 2 for v in (1072, 264)) + tuple(
            math.ceil(v * scale) + 2 for v in (1318, 557))
        for sample, frame in enumerate((0, 7, 8, 47, 0)):
            with (Image.open(folder / f"baseline-{height}-{sample}.png") as before,
                  Image.open(folder / f"pilot-{height}-{sample}.png") as after):
                if before.size != (width, height) or after.size != before.size:
                    raise ValueError("capture dimensions disagree")
                delta = ImageChops.difference(before.convert("RGB"), after.convert("RGB"))
                red, green, blue = delta.split()
                worst = ImageChops.lighter(ImageChops.lighter(red, green), blue)
                hist = worst.histogram()
                changed = width * height - hist[0]
                peak = worst.getextrema()[1]
                mean = sum(i * count for i, count in enumerate(hist)) / (width * height)
                bounds = worst.getbbox()
                print(f"{height}p sample {sample} frame {frame}: max {peak}/255, "
                      f"mean {mean:.6f}/255, {changed} changed pixels")
                if bounds and (bounds[0] < rect[0] or bounds[1] < rect[1]
                               or bounds[2] > rect[2] or bounds[3] > rect[3]):
                    raise ValueError("pixels changed outside the original wind box")
                if peak > 24 or mean > 0.03:
                    raise ValueError("resampling difference exceeds the desktop tolerance")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("captures", type=Path)
    compare(parser.parse_args().captures)
