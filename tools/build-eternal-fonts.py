"""Generate the small static WOFF 1.0 faces from the documented upstream TTFs."""
import argparse
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

OUTPUT = Path(__file__).resolve().parents[1] / "app/assets/eternal/fonts"
FACES = {
    "horizon-serif": ("NotoSerif-Regular", "Horizon Serif", "Regular"),
    "horizon-italic": ("NotoSerif-Italic", "Horizon Serif", "Italic"),
    "horizon-sans": ("NotoSans-Regular", "Horizon Sans", "Regular"),
    "horizon-light": ("NotoSans-Light", "Horizon Light", "Regular"),
}


def build(directory):
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for slug, (original, family, style) in FACES.items():
        font = TTFont(directory / (original + ".ttf"), recalcTimestamp=False)
        names = font["name"]
        if ("fvar" in font or "The Noto Project Authors" not in names.getDebugName(0)
                or not names.getDebugName(5).startswith("Version 2.015;")):
            raise ValueError(f"Unexpected font source: {original}")
        full_name = family + " " + style
        identifiers = {1: family, 2: style, 3: full_name + " 2.015", 4: full_name,
                       6: full_name.replace(" ", ""), 16: family, 17: style}
        for record in names.names:
            if record.nameID in identifiers:
                record.string = identifiers[record.nameID]
        options = subset.Options()
        options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14, 16, 17]
        options.flavor = "woff"
        processor = subset.Subsetter(options=options)
        processor.populate(unicodes=list(range(0x20, 0x100)) + list(range(0x2000, 0x2070)))
        processor.subset(font)
        font.flavor = "woff"
        font.save(OUTPUT / (slug + ".woff"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Directory containing upstream static Noto TTFs")
    build(parser.parse_args().directory)
