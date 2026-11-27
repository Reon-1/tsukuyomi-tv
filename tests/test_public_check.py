"""Synthetic tests for the redacted publication gate."""

from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import hashlib
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import deploy

SPEC = spec_from_file_location("public_tree", Path(__file__).parents[1] / "tools/check-public-tree.py")
CHECK = module_from_spec(SPEC)
SPEC.loader.exec_module(CHECK)
IMPORT_SPEC = spec_from_file_location("local_art", Path(__file__).parents[1] / "tools/import-local-art.py")
IMPORT_ART = module_from_spec(IMPORT_SPEC)
IMPORT_SPEC.loader.exec_module(IMPORT_ART)


class PublicationRulesTests(unittest.TestCase):
    def test_examples_are_allowed_and_private_files_are_blocked(self):
        self.assertFalse(CHECK.private_name(".env.example"))
        self.assertFalse(CHECK.rules(".env.example", b"export TARGET='192.0.2.10:80'"))
        for name in (".env", ".env.production", "app/install.wgt", ".local/probe.json",
                     "certificates/fixture.p12", "capture.har", "workspace/app/settings"):
            self.assertTrue(CHECK.private_name(name))

    def test_deployment_requires_an_explicit_mode_before_sdk_access(self):
        with tempfile.TemporaryDirectory() as directory:
            result = subprocess.run(
                [sys.executable, "-B", str(Path(__file__).parents[1] / "deploy.py"),
                 "--sdk", str(Path(directory) / "absent"), "--target", "192.0.2.10:1234"],
                capture_output=True, check=False,
            )
        self.assertEqual(result.returncode, 2)
        self.assertIn(b"--build-only", result.stderr)

    def test_public_source_rejects_artwork_without_reading_it(self):
        entry = (b"100644", b"invalid-object-id", b"app/art.png")
        self.assertEqual(CHECK.check([entry], public_source=True), {"unreviewed_artwork": 1})

    def test_local_import_checks_the_entire_inventory_before_writing(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "source"
            target = Path(directory) / "target"
            for root in (source, target):
                (root / "app").mkdir(parents=True)
            name = "app/example.png"
            data = b"fixture"
            (source / name).write_bytes(data)
            inventory = {name: hashlib.sha256(data).hexdigest()}
            self.assertEqual(IMPORT_ART.import_art(source, target, inventory, check=True), 0)
            self.assertFalse((target / name).exists())
            with self.assertRaises(ValueError):
                IMPORT_ART.import_art(source, target, {**inventory, "app/missing.png": "0" * 64})
            self.assertFalse((target / name).exists())
            self.assertEqual(IMPORT_ART.import_art(source, target, inventory), 1)
            self.assertEqual(IMPORT_ART.import_art(source, target, inventory), 0)
            (target / name).write_bytes(b"keep me")
            with self.assertRaises(ValueError):
                IMPORT_ART.import_art(source, target, inventory)
            self.assertEqual((target / name).read_bytes(), b"keep me")

    def test_external_stage_uses_only_allowlisted_matching_art(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            public, private = root / "public", root / "private"
            for checkout in (public, private):
                (checkout / "app").mkdir(parents=True)
            (public / "tools").mkdir()
            for filename in ("config.xml", "index.html"):
                (public / "app" / filename).write_bytes((deploy.ROOT / "app" / filename).read_bytes())
            digest = hashlib.sha256(b"art").hexdigest()
            (public / "tools/local-art.json").write_text(f'{{"app/a.png":"{digest}"}}')
            (private / "app/a.png").write_bytes(b"art")
            (private / "app/extra.png").write_bytes(b"extra")
            with patch.multiple(deploy, ROOT=public, ASSETS=("a.png",)):
                deploy.stage_app(root / "stage", artwork_root=private)
                self.assertEqual([(root / "stage/a.png").read_bytes()], [b"art"])
                self.assertFalse((root / "stage/extra.png").exists())
                self.assertFalse((public / "app/a.png").exists())
                (private / "app/a.png").write_bytes(b"edited")
                with self.assertRaisesRegex(ValueError, "expected digest"):
                    deploy.stage_app(root / "invalid", artwork_root=private)

    def test_private_data_rules_return_labels_only(self):
        sample = b"TARGET=" + b".".join([b"192", b"168", b"1", b"2"])
        sample += b"\n" + b"/" + b"home" + b"/fixture/person.txt"
        sample += b"\n" + b"gh" + b"p_" + b"a" * 24
        self.assertEqual(CHECK.rules("sample.md", sample), {"ipv4", "home_directory", "token_shape"})


if __name__ == "__main__":
    unittest.main()
