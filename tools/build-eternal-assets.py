"""Validate the creative packs and emit the Eternal Cycle production registry."""
import argparse
import io
import json
import math
import random
import re
from pathlib import Path

from PIL import Image, ImageChops, ImageColor, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "app"
THEMES = ROOT / "themes"
STAGE = (1920, 1080)
BANDS = ("morning", "afternoon", "evening", "night")
ROLES = ("text mutedText hintText valueAccent focusBorder focusFill selectionMarker "
         "cardFill cardBorder transitionTint captionText clockText weatherText").split()
PRESETS = {"aura-breathe", "particle-drift", "particle-twinkle", "leaf-drift", "rain-fall",
           "fog-drift", "energy-ring", "lightning-glow", "trail-pass", "reflection-shimmer"}
PARTICLES = {"particle-drift", "particle-twinkle", "leaf-drift", "rain-fall"}


def effect(source, preset, box, travel, duration, peak, counts=(1, 1), *, layers="atmosphere",
           scale=(1, 1), tint=None, event=False, angle=0):
    return dict(source=source, preset=preset, box=box, travel=travel, duration=duration,
                peak=peak, counts=counts, layer=layers, scale=scale, tint=tint, event=event, angle=angle)


# Stage registration against the delivered paintings. Effects may reuse a local texture.
DESIGN = {
    "crimson_guardian": ((1457, 340), "crimson", .50, [
        effect("aura", "aura-breathe", (800, 57, 593, 710), (17, -19), 15600, .32, scale=(.95, 1.06)),
        effect("ember", "particle-drift", (1020, 743, 20, 24), (167, -252), 10500, .62, (3, 5)),
        effect("energy_ring", "energy-ring", (887, 415, 270, 158), (32, -8), 3100, .38,
               scale=(.68, 1.76), event=True),
    ]),
    "violet_sovereign": ((1450, 322), "violet", .47, [
        effect("aura", "fog-drift", (859, 103, 575, 696), (-72, 16), 21100, .43, tint="#ad64ff"),
        effect("dust", "particle-drift", (1030, 660, 22, 29), (218, -167), 13200, .64, (2, 4),
               tint="#be93ff", angle=38),
        effect("lightning", "lightning-glow", (953, 54, 206, 523), (-13, 5), 3550, .58,
               tint="#c48fff", event=True),
        effect("aura", "energy-ring", (948, 212, 348, 438), (26, -43), 4100, .45,
               tint="#ad64ff", scale=(.76, 1.46), event=True),
    ]),
    "nine_tailed_dawn": ((1450, 344), "dawn", .64, [
        effect("halo", "aura-breathe", (990, 25, 492, 372), (15, -10), 18200, .32,
               tint="#ffb43c", scale=(.96, 1.04)),
        effect("ember", "particle-drift", (979, 804, 20, 19), (146, -257), 12800, .52, (3, 5),
               tint="#ffe18d"),
        effect("trail", "trail-pass", (1048, 678, 433, 98), (194, -63), 16100, .58, angle=-13),
        effect("halo", "energy-ring", (1140, 68, 320, 243), (29, -18), 3950, .38,
               scale=(.7, 1.56), tint="#ffb43c", event=True),
    ]),
    "the_silent_copy": ((1362, 326), "copy", .56, [
        effect("mist", "fog-drift", (766, 703, 526, 226), (243, -67), 28500, .65, tint="#a5c6db"),
        effect("leaf", "leaf-drift", (945, 107, 37, 29), (310, 360), 22400, .75, (2, 4), angle=115),
        effect("wisp", "trail-pass", (1020, 604, 295, 103), (179, -60), 4100, .6,
               tint="#8bcfff", event=True),
    ]),
    "crimson_moon": ((1570, 266), "moon", .48, [
        effect("moon_halo", "aura-breathe", (1002, 15, 477, 516), (-11, 6), 25200, .34,
               tint="#c74353", scale=(.96, 1.03)),
        effect("dust", "particle-drift", (977, 685, 13, 16), (272, -104), 19800, .56, (2, 4),
               tint="#e08b8e"),
        effect("moon_halo", "energy-ring", (1085, 123, 265, 249), (-12, 7), 4950, .23,
               tint="#c74353", scale=(.76, 1.52), event=True),
    ]),
    "legacy_of_the_sannin": ((1404, 484), "sannin", .72, [
        effect("ink", "fog-drift", (819, 595, 362, 246), (117, -47), 28800, .37, tint="#3b3029"),
        effect("leaf", "leaf-drift", (977, 123, 37, 36), (278, 369), 19400, .85, (2, 4),
               tint="#992c25", angle=130),
        effect("dust", "particle-drift", (1070, 581, 16, 22), (300, 133), 18600, .59, (2, 3),
               tint="#45342b", angle=41),
        effect("ink", "trail-pass", (821, 742, 391, 166), (270, -79), 5750, .52,
               tint="#3b3029", event=True, angle=-9),
    ]),
    "the_fourth_light": ((1447, 326), "fourth", .73, [
        effect("trail", "trail-pass", (927, 757, 520, 100), (245, -91), 20100, .65, angle=-12),
        effect("spark", "particle-twinkle", (1043, 587, 23, 22), (169, -168), 13400, .77, (2, 4)),
        effect("leaf", "leaf-drift", (1146, 99, 32, 27), (270, 306), 21200, .78, (2, 3),
               tint="#edb64d", angle=110),
        effect("trail", "trail-pass", (1080, 727, 447, 81), (274, -123), 3660, .88,
               angle=-15, event=True),
    ]),
    "lunar_sanctuary": ((1395, 245), "lunar", .48, [
        effect("shimmer", "reflection-shimmer", (1283, 737, 245, 261), (27, -9), 22200, .52,
               tint="#c0d9ff", scale=(.95, 1.04)),
        effect("firefly", "particle-twinkle", (1105, 714, 18, 16), (193, -83), 17300, .77, (2, 4)),
        effect("petal", "leaf-drift", (1262, 117, 25, 20), (-203, 338), 23800, .72, (2, 3), angle=-110),
        effect("shimmer", "reflection-shimmer", (1316, 759, 180, 207), (-13, 13), 5300, .64,
               tint="#c0d9ff", event=True),
    ]),
    "rinnegan_reckoning": ((1537, 342), "rinnegan", .56, [
        effect("mist", "fog-drift", (852, 779, 544, 180), (269, -30), 24400, .63, tint="#a09ab8"),
        effect("rain", "rain-fall", (921, 85, 16, 179), (-49, 345), 1880, .48, (5, 8), angle=8),
        effect("ring", "energy-ring", (1077, 188, 272, 246), (11, 1), 4550, .57,
               tint="#ae8af3", scale=(.62, 1.67), event=True),
    ]),
}

# Use the Shinobi manifest geometry as the base. The overrides keep motion
# registered to the final paintings and select the established local font faces.
SHINOBI_DESIGN = {
    "roots_of_peace": ("sannin", {"maple": dict(angle=110)}),
    "river_of_resolve": ("copy", {}),
    "clouds_of_thought": ("fourth", {"grass_seed": dict(angle=20)}),
    "sandbound_oath": ("dawn", {"sand_ribbon": dict(angle=-7), "sand_grain": dict(angle=12)}),
    "quiet_courage": ("lunar", {
        "petal_drift": dict(preset="leaf-drift", box=(1270, 85, 30, 20), travel=(180, 320), angle=95),
        "moon_haze": dict(box=(960, 140, 350, 170)),
        "lantern_glow": dict(box=(1100, 665, 220, 85), travel=(40, 0)),
    }),
    "winter_mirrors": ("copy", {
        "river_mist": dict(box=(790, 630, 455, 120)),
        "ice_sheen": dict(preset="reflection-shimmer", box=(975, 790, 280, 80)),
    }),
    "paper_horizon": ("rinnegan", {
        "paper_drift": dict(preset="leaf-drift", box=(1020, 235, 39, 29), angle=75),
        "paper_flash": dict(box=(880, 550, 255, 70), travel=(155, -60)),
    }),
    "fractured_sky": ("moon", {
        "vortex_smoke": dict(box=(900, 140, 460, 230)),
        "rift_fragment": dict(box=(980, 530, 28, 22), angle=50),
    }),
    "scarlet_legacy": ("crimson", {
        "susanoo_haze": dict(box=(1230, 95, 405, 220)),
        "aura_pass": dict(box=(1110, 610, 300, 85)),
    }),
    "rain_without_end": ("copy", {
        "city_rain": dict(preset="rain-fall", box=(1190, 115, 14, 150), travel=(-24, 420),
                          duration=2800, peak=.36, angle=4),
        "water_sheen": dict(preset="reflection-shimmer", box=(1010, 855, 330, 75)),
    }),
}


# These legacy thumbnails are derived offline from the untouched production paintings.
LEGACY = {
    "night": ("deep_night", "Deep Night", [1, 1, 3, 5]),
    "normal": ("eclipse", "Eclipse", [1, 2, 5, 3]),
    "forest": ("konoha_woods", "Konoha Woods", [5, 4, 2, 2]),
    "dusk": ("amber_dusk", "Amber Dusk", [2, 5, 4, 1]),
    "classic": ("classic", "Classic Interactive", []),
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def fields(value, keys):
    require(isinstance(value, dict) and set(value) == set(keys.split()), f"Unexpected fields: {value!r}")


def source(directory, path):
    require(isinstance(path, str) and re.fullmatch(r"[a-z0-9_./-]+\.[a-z0-9]+", path)
            and all(part not in ("", ".", "..") for part in path.split("/")), f"Invalid relative asset path: {path!r}")
    resolved = (directory / path).resolve()
    require(resolved.is_relative_to(directory) and resolved == directory / path and resolved.is_file(),
            f"Missing, linked, or outside asset: {path}")
    return resolved


def image(path, kind, mode, size=None):
    with Image.open(path) as asset:
        require(asset.format == kind and asset.mode == mode and (size is None or asset.size == size)
                and max(asset.size) <= 2048, f"Invalid image: {path}")
        if kind == "JPEG":
            require(not asset.info.get("progressive") and asset.getexif().get(274, 1) == 1,
                    f"Expected baseline, baked orientation: {path}")
        return asset.copy()


def read_json(path):
    def unique(pairs):
        result = dict(pairs)
        require(len(result) == len(pairs), f"Duplicate members: {path}")
        return result

    return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique,
                      parse_constant=lambda value: require(False, f"Invalid number: {value}"))


def rgb_luminance(value):
    channels = [channel / 255 for channel in ImageColor.getrgb(value)]
    return sum(scale * (v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4)
               for scale, v in zip((.2126, .7152, .0722), channels))


def image_bytes(asset, kind, **options):
    buffer = io.BytesIO()
    asset.save(buffer, kind, **options)
    return buffer.getvalue()


def polished_texture(theme_id, effect_id, asset):
    if effect_id == "leaf" and theme_id in ("the_silent_copy", "legacy_of_the_sannin"):
        path = ("konoha_woods/leaf.png" if theme_id == "the_silent_copy" else "amber_dusk/maple.png")
        return image(APP / "assets/cinematic" / path, "PNG", "RGBA")

    if effect_id == "leaf" and theme_id == "the_fourth_light":
        # A lobed ginkgo fan and vein detail at the scale used by the particle pool.
        leaf = Image.new("RGBA", (120, 120))
        draw = ImageDraw.Draw(leaf)
        sectors = []
        for degree in range(-165, -13, 3):
            angle = math.radians(degree)
            distance = 48 + 2.8 * math.sin(degree * .36) - max(0, 8 - abs(degree + 90) * 1.4)
            sectors.append((60 + math.cos(angle) * distance, 76 + math.sin(angle) * distance))
        draw.polygon([(60, 78), *sectors], fill=(227, 168, 57, 245))
        for x, y in sectors[2::5]:
            draw.line([(60, 77), (x, y)], fill=(255, 221, 117, 156), width=1)
        draw.line([(60, 75), (53, 106)], fill=(204, 150, 70, 192), width=2)
        return leaf.filter(ImageFilter.GaussianBlur(.55))

    if effect_id == "lightning":
        # Replace the source's regular zigzag with a feathered fork.
        points = [(116, 15), (109, 55), (125, 74), (88, 126), (98, 153),
                  (66, 187), (82, 216), (46, 278), (66, 302), (41, 369)]
        branches = [[(88, 126), (62, 137), (51, 177), (23, 197)],
                    [(66, 187), (113, 206), (103, 232), (151, 253)],
                    [(46, 278), (52, 323), (13, 346)]]
        halo = Image.new("RGBA", (180, 384))
        core = halo.copy()
        for line, width in [(points, 3), *((branch, 1) for branch in branches)]:
            ImageDraw.Draw(halo).line(line, fill=(166, 85, 255, 155), width=width * 4)
            ImageDraw.Draw(core).line(line, fill=(232, 202, 255, 220), width=width)
        return Image.alpha_composite(halo.filter(ImageFilter.GaussianBlur(6)),
                                     core.filter(ImageFilter.GaussianBlur(.7)))

    if effect_id == "shimmer":
        # A tapered, interrupted reflection aligned under the torii and moon.
        reflection = Image.new("RGBA", (192, 228))
        draw = ImageDraw.Draw(reflection)
        rng = random.Random(313)
        for y in range(14, 223, 3):
            fade = math.sin(math.pi * y / 228) ** .9
            center = 104 - y * .065 + rng.randrange(-17, 18)
            width = rng.randrange(10, 85) * (.35 + y / 265)
            alpha = int(rng.randrange(28, 137) * fade)
            draw.ellipse((center - width, y, center + width, y + rng.randrange(1, 4)),
                         fill=(183, 216, 255, alpha))
        return reflection.filter(ImageFilter.GaussianBlur(.85))

    if effect_id == "ring" and theme_id == "rinnegan_reckoning":
        ring = Image.new("RGBA", asset.size)
        for ratio, strength in ((1, 1), (.74, .85), (.50, .71), (.29, .54)):
            inner = asset.resize(tuple(round(axis * ratio) for axis in asset.size), Image.Resampling.LANCZOS)
            inner.putalpha(inner.getchannel("A").point(lambda value: round(value * strength)))
            ring.alpha_composite(inner, tuple((a - b) // 2 for a, b in zip(asset.size, inner.size)))
        return ring

    if effect_id == "aura":
        # Break up the round source into broad, feathered chakra ribbons.
        mask = Image.new("L", asset.size)
        draw = ImageDraw.Draw(mask)
        w, h = asset.size
        for bounds, start, end, width, strength in [
            ((-.05, -.23, .96, 1.15), 106, 301, .20, 220),
            ((.08, -.14, .96, 1.08), 98, 273, .12, 175),
            ((.08, -.05, .88, 1.12), 114, 248, .08, 137),
        ]:
            box = tuple(round(v * (w if i % 2 == 0 else h)) for i, v in enumerate(bounds))
            draw.arc(box, start, end, fill=strength, width=round(w * width))
        mask = mask.filter(ImageFilter.GaussianBlur(w * .08))
        asset.putalpha(ImageChops.multiply(asset.getchannel("A"), ImageChops.lighter(mask, Image.new("L", asset.size, 70))))
    return asset


def shinobi_design(data):
    typography, adjustments = SHINOBI_DESIGN[data["id"]]
    specs = []
    for entry in data["effects"]:
        effect_id = entry["id"]
        spec = effect(effect_id, entry["preset"], entry["box"], entry["travel"], entry["durationMs"],
                      entry["opacity"][1], (entry["instances"]["light"], entry["instances"]["full"]),
                      scale=entry["scale"], layers=entry["layer"],
                      event=entry["trigger"]["kind"] == "ambientEvent")
        spec.update(adjustments.get(effect_id, {}))
        specs.append(spec)
    require(set(adjustments) <= {spec["source"] for spec in specs},
            f"Unknown Shinobi registration: {data['id']}")
    return data["art"]["focalPoint"], typography, data["presentation"]["idleShadeOpacity"], specs


def pack(theme_id, design, output, seen):
    directory = (THEMES / theme_id).resolve()
    require(directory == THEMES / theme_id, f"Linked or outside theme directory: {theme_id}")
    data = read_json(source(directory, "manifest.json"))
    fields(data, "schemaVersion id name revision stage art captions palette typography presentation schedule effects documentation")
    require(data["schemaVersion"] == 1 and data["id"] == theme_id and data["stage"] == list(STAGE)
            and type(data["revision"]) is int and data["revision"] > 0
            and re.fullmatch(r"[A-Za-z][A-Za-z -]{2,40}", data["name"]), f"Invalid manifest: {theme_id}")
    fields(data["art"], "wallpaper thumbnail focalPoint eyes")
    require(data["art"]["eyes"] == [] and len(data["art"]["focalPoint"]) == 2
            and all(type(v) is int and 0 <= v < edge for v, edge in zip(data["art"]["focalPoint"], STAGE)),
            f"Invalid source registration: {theme_id}")
    fields(data["captions"], "defaultLocale files")
    fields(data["captions"]["files"], "en")
    require(data["captions"]["defaultLocale"] == "en", f"Invalid locale: {theme_id}")
    lines = read_json(source(directory, data["captions"]["files"]["en"]))
    require(isinstance(lines, list) and len(lines) == 20, f"Expected 20 captions: {theme_id}")
    for line in lines:
        require(isinstance(line, str) and 10 <= len(line) <= 80 and line == line.strip()
                and not re.search(r"[\x00-\x1f<>]", line) and line.casefold() not in seen,
                f"Invalid or duplicate caption: {line}")
        seen.add(line.casefold())

    fields(data["palette"], " ".join(ROLES))
    colors = data["palette"]
    require(all(re.fullmatch(r"#[a-fA-F0-9]{6}", color) for color in colors.values()), f"Invalid palette: {theme_id}")
    if theme_id == "legacy_of_the_sannin":
        colors = dict(zip(ROLES, ("#F9EFDC #E3CCAC #CDB296 #F0C18E #E9AE7C #52382B #FACB98 "
                                  "#2C211A #886147 #291813 #FFEBD0 #FFF0D8 #EED1AA").split()))
    for foreground in ("text", "valueAccent"):
        for background in ("focusFill", "cardFill"):
            light, dark = sorted((rgb_luminance(colors[foreground]), rgb_luminance(colors[background])), reverse=True)
            require((light + .05) / (dark + .05) >= 4.5, f"{theme_id}: {foreground}/{background} contrast")

    fields(data["typography"], "display clock caption intent faces")
    fields(data["typography"]["intent"], "display clock caption")
    require(all(data["typography"][role] == "system" for role in ("display", "clock", "caption"))
            and data["typography"]["faces"] == [], f"Unreviewed font references: {theme_id}")
    fields(data["presentation"], "shadeOpacity idleShadeOpacity transition")
    transition = data["presentation"]["transition"]
    fields(transition, "preset color peakOpacity fadeOutMs fadeInMs")
    require(0 <= data["presentation"]["shadeOpacity"] <= 1
            and 0 <= data["presentation"]["idleShadeOpacity"] <= 1, f"Invalid shade: {theme_id}")
    require(transition["preset"] == "curtain" and re.fullmatch(r"#[a-fA-F0-9]{6}", transition["color"])
            and 0.65 <= transition["peakOpacity"] <= .86 and 150 <= transition["fadeOutMs"] <= 350
            and 180 <= transition["fadeInMs"] <= 450, f"Invalid transition: {theme_id}")
    if theme_id == "legacy_of_the_sannin":
        transition = dict(transition, color="#2C211A", peakOpacity=.78, fadeOutMs=245)
    elif theme_id == "lunar_sanctuary":
        transition = dict(transition, fadeOutMs=270, fadeInMs=450)
    elif theme_id in ("the_fourth_light", "nine_tailed_dawn"):
        transition = dict(transition, fadeOutMs=185, fadeInMs=360)
    elif theme_id == "rinnegan_reckoning":
        transition = dict(transition, color="#1B142B", fadeOutMs=255)
    fields(data["schedule"], "adaptiveWeights")
    fields(data["schedule"]["adaptiveWeights"], " ".join(BANDS))
    weights = [data["schedule"]["adaptiveWeights"][band] for band in BANDS]
    require(all(type(v) is int and 0 <= v <= 5 for v in weights) and any(weights), f"Invalid weights: {theme_id}")
    fields(data["documentation"], "credits artNotes")
    for path in data["documentation"].values():
        require(source(directory, path).stat().st_size > 0, f"Missing documentation: {path}")

    root = f"assets/eternal/{theme_id}/"
    for key, size in (("wallpaper", STAGE), ("thumbnail", (320, 180))):
        path = source(directory, data["art"][key])
        image(path, "JPEG", "RGB", size)
        output[root + key + ".jpg"] = path.read_bytes()

    sources = {}
    for entry in data["effects"]:
        fields(entry, "id preset texture layer box travel opacity scale durationMs phaseMs instances trigger static reducedMotion")
        fields(entry["instances"], "light full")
        kind = entry["trigger"]["kind"]
        fields(entry["trigger"], "kind" if kind == "continuous" else "kind waitMs minStableHomeMs")
        effect_id = entry["id"]
        require(re.fullmatch(r"[a-z][a-z0-9_]*", effect_id) and effect_id not in sources
                and entry["preset"] in PRESETS and kind in ("continuous", "ambientEvent")
                and entry["layer"] in ("atmosphere", "character"), f"Invalid creative effect: {effect_id}")
        require(isinstance(entry["box"], list) and len(entry["box"]) == 4
                and all(type(v) is int for v in entry["box"]) and isinstance(entry["travel"], list)
                and len(entry["travel"]) == 2 and all(type(v) is int for v in entry["travel"])
                and all(type(n) is int and 0 <= n <= 8 for n in entry["instances"].values())
                and entry["static"] == entry["reducedMotion"] == "off",
                f"Invalid creative descriptor: {theme_id}/{effect_id}")
        sources[effect_id] = source(directory, entry["texture"])

    focal, typography, idle_shade, specs = shinobi_design(data) if design is None else design
    texture_sizes = {}
    effects = []
    for index, spec in enumerate(specs):
        effect_id = spec["source"]
        path = sources[effect_id]
        texture = root + effect_id + ".png"
        if texture not in texture_sizes:
            asset = polished_texture(theme_id, effect_id, image(path, "PNG", "RGBA"))
            if theme_id in SHINOBI_DESIGN:
                least_alpha, most_alpha = asset.getchannel("A").getextrema()
                require(least_alpha == 0 and most_alpha > 0 and getattr(asset, "n_frames", 1) == 1,
                        f"Expected a transparent still texture: {theme_id}/{effect_id}")
            asset.thumbnail((384, 384), Image.Resampling.LANCZOS)
            if spec["tint"]:
                alpha = asset.getchannel("A")
                tint = ImageColor.getrgb(spec["tint"])
                colored = ImageOps.colorize(ImageOps.grayscale(asset), tuple(v // 2 for v in tint), tint)
                colored.putalpha(alpha)
                asset = colored
            output[texture] = image_bytes(asset, "PNG", optimize=True)
            texture_sizes[texture] = asset.width * asset.height * 4
        else:
            first = next(e for e in specs[:index] if e["source"] == effect_id)
            require(first["tint"] == spec["tint"], f"Conflicting tints: {theme_id}/{effect_id}")
        x, y, w, h = spec["box"]
        dx, dy = spec["travel"]
        light, full = spec["counts"]
        require(spec["preset"] in PRESETS and 0 <= light <= full <= 8 and w > 0 and h > 0
                and 0 <= x <= 1920 - w and 0 <= y <= 1080 - h
                and -180 <= x + dx <= 2100 - w and -180 <= y + dy <= 1260 - h
                and 0 < spec["peak"] <= .9 and 1000 <= spec["duration"] <= 32000
                and len(spec["scale"]) == 2 and all(.25 <= value <= 2 for value in spec["scale"])
                and (spec["preset"] not in PARTICLES or abs(dx) + abs(dy) >= 60),
                f"Invalid production geometry: {theme_id}/{effect_id}")
        normalized = {key: value for key, value in spec.items() if key not in ("tint", "source")}
        normalized.update(texture=texture, id=effect_id + ("-event" if spec["event"] else ""))
        effects.append(normalized)

    decoded = {}
    for level, max_particles, max_broad, limit in ((0, 5, 2, 14), (1, 8, 3, 16)):
        enabled = [effect for effect in effects if effect["counts"][level]]
        continuous = [effect for effect in enabled if not effect["event"]]
        require(sum(e["counts"][level] for e in continuous if e["preset"] in PARTICLES) <= max_particles
                and sum(e["counts"][level] for e in continuous if e["preset"] not in PARTICLES) <= max_broad,
                f"Concurrency above budget: {theme_id}")
        bytes_decoded = STAGE[0] * STAGE[1] * 4 + sum(texture_sizes[p] for p in {e["texture"] for e in enabled})
        require(bytes_decoded <= limit * 2**20, f"Decoded assets above budget: {theme_id}")
        decoded[("light", "full")[level]] = round(bytes_decoded / 2**20, 2)

    size = sum(len(content) for name, content in output.items() if name.startswith(root))
    require(size <= 1024 * 1024, f"Encoded assets above budget: {theme_id}")
    print(f"{theme_id}: {size:,} bytes, {decoded['light']:.2f}/{decoded['full']:.2f} MiB Light/Full")
    return {"id": theme_id, "name": data["name"], "wallpaper": root + "wallpaper.jpg",
            "thumbnail": root + "thumbnail.jpg", "focal": focal, "eyes": [], "captions": lines,
            "palette": [colors[role] for role in ROLES], "typography": typography, "idleShade": idle_shade,
            "transition": transition, "weights": weights, "effects": effects}


def build(check):
    output = {}
    legacy = {}
    for key, (theme_id, name, weights) in LEGACY.items():
        thumbnail = f"assets/eternal/legacy/{theme_id}.jpg"
        path = APP / (f"assets/cinematic/{theme_id}/wallpaper.jpg" if key != "classic"
                      else "assets/living/eclipse/wallpaper.jpg")
        asset = image(path, "JPEG", "RGB", STAGE)
        output[thumbnail] = image_bytes(asset.resize((320, 180), Image.Resampling.LANCZOS),
                                        "JPEG", quality=84, optimize=True)
        legacy[key] = dict(id=theme_id, name=name, weights=weights, thumbnail=thumbnail)

    legacy_lines = (APP / "scene-content.js").read_text(encoding="utf-8").split("var palettes")[0]
    seen = {line.casefold() for line in re.findall(r"^\s+'(.*)'[,]?$", legacy_lines, re.MULTILINE)}
    new = {key: pack(key, spec, output, seen) for key, spec in DESIGN.items()}
    for key in SHINOBI_DESIGN:
        new[key] = dict(pack(key, None, output, seen), collection="Shinobi Horizons")
    registry = dict(legacy=legacy, themes=new)
    output["eternal-art.js"] = ("/* Generated by tools/build-eternal-assets.py. */\nwindow.TsukuyomiEternalArt = "
                                + json.dumps(registry, ensure_ascii=True, indent=2) + ";\n").encode()
    output["eternal-assets.json"] = (json.dumps(sorted(output), indent=2) + "\n").encode()

    for name, content in output.items():
        path = APP / name
        if check:
            require(path.is_file() and path.read_bytes() == content, f"Stale or missing output: {name}")
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Compare generated output without writing files")
    build(parser.parse_args().check)
