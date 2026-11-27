"""Staging checks with a tiny, original procedural Illusion bundle."""

import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from PIL import Image

import deploy
from tools.kagami import illusion


class IllusionStagingTests(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.stage = Path(root.name) / "app"
        self.bundle = Path(root.name) / "bundle"
        self.bundle.mkdir()
        source = self.stage / illusion.SOURCE
        source.parent.mkdir(parents=True)
        Image.new("RGBA", (384, 384)).save(source)
        texture = self.bundle / "texture.png"
        image = Image.new("RGBA", (6, 7))
        image.paste((232, 95, 122, 63), (2, 2, 4, 5))
        image.save(texture)
        self.recipe = {
            "schema_version": 1, "kind": "illusion-scene", "scene": "crimson_moon",
            "profiles": ["light", "full"], "role": "moon_halo",
            "source_path": illusion.SOURCE, "output_path": illusion.OUTPUT,
            "original": self.describe(source, [384, 384]),
            "output": self.describe(texture, [6, 7]),
            "stored_rect": [42, 43, 6, 7], "stage_box": [1002, 15, 477, 516],
            "anchor_q16": [32768, 32768], "gutter_px": 2, "srgb_lut_version": 1,
            "kernel": "tent-clamp-half-up-v1", "encoder": "png-rgba8-best-adaptive",
            "glow": {"radius_texels": 6, "tint_srgb": [235, 85, 112], "intensity_q16": 53738},
            "haze": {"radius_texels": 20, "tint_srgb": [224, 125, 148], "intensity_q16": 24576},
            "opacity_permille": [105, 360], "translation_px": [-6, 3], "period_ms": 25200,
            "costs": {"static_rgba_bytes": 8_294_400, "light_rgba_bytes": 8_893_608,
                      "full_rgba_bytes": 8_893_608, "preparation_rgba_bytes": 30_078_300},
        }
        self.write_recipe()

    @staticmethod
    def describe(path, size):
        content = path.read_bytes()
        return {"size": size, "file_bytes": len(content), "rgba_bytes": size[0] * size[1] * 4,
                "sha256": hashlib.sha256(content).hexdigest()}

    def write_recipe(self, **values):
        (self.bundle / "manifest.json").write_text(json.dumps({**self.recipe, **values}), encoding="ascii")

    def test_stage_pins_member_names_and_preserves_the_baseline_halo(self):
        source = self.stage / illusion.SOURCE
        before = source.read_bytes()
        for name in ("scene.js", "scene-art.js", "eternal-effects.js", "eternal-art.js", "index.html"):
            (self.stage / name).write_bytes((deploy.ROOT / "app" / name).read_bytes())
        self.assertEqual(illusion.apply_illusion(self.stage, self.bundle), (illusion.OUTPUT, illusion.SCRIPT))
        self.assertEqual(source.read_bytes(), before)
        deploy.validate_network_policy((self.stage / "index.html").read_bytes())

    def test_manifest_rejects_unknown_types_roles_hashes_and_costs(self):
        for changes in (
            {"schema_version": True}, {"role": "arbitrary"}, {"source_path": "../private.png"},
            {"output_path": "https://example.org/effect.png"}, {"period_ms": float("nan")},
            {"stored_rect": [0, 0, 384, 384]}, {"profiles": ["light", "light"]},
            {"costs": {}}, {"output": {}}, {"css": "opacity: 2"},
        ):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.write_recipe(**changes)
                illusion.validate_bundle(self.stage, self.bundle)

    def test_rejects_dirty_gutter_and_oversized_or_linked_payload(self):
        texture = self.bundle / "texture.png"
        with Image.open(texture) as image:
            image.putpixel((0, 0), (255, 0, 0, 0))
            image.save(texture)
        self.write_recipe(output=self.describe(texture, [6, 7]))
        with self.assertRaisesRegex(ValueError, "zero RGBA"):
            illusion.validate_bundle(self.stage, self.bundle)
        texture.write_bytes(bytes(illusion.ENCODED + 1))
        with self.assertRaisesRegex(ValueError, "invalid bundle file"):
            illusion.validate_bundle(self.stage, self.bundle)
        texture.unlink()
        texture.symlink_to(self.stage / illusion.SOURCE)
        with self.assertRaises(OSError):
            illusion.validate_bundle(self.stage, self.bundle)


if __name__ == "__main__":
    unittest.main()
