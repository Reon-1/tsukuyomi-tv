"""Focused local tests for package policy and bounded pilot bundle reads."""

from pathlib import Path
import stat
import tempfile
import unittest
from zipfile import ZipFile, ZipInfo

import deploy
from tools.kagami import pilot


class StagingSecurityTests(unittest.TestCase):
    def test_bundle_rejects_symlinks_large_files_and_duplicate_fields(self):
        with tempfile.TemporaryDirectory() as root:
            root = Path(root)
            bundle = root / "bundle"
            bundle.mkdir()
            target = root / "data"
            target.write_bytes(b"{}")
            manifest = bundle / "manifest.json"
            manifest.symlink_to(target)
            with self.assertRaises(OSError):
                pilot.read_recipe(bundle)
            manifest.unlink()
            manifest.write_bytes(b'{"field": 0, "field": 1}')
            with self.assertRaisesRegex(ValueError, "duplicate"):
                pilot.read_recipe(bundle)
            with self.assertRaisesRegex(ValueError, "invalid bundle file"):
                pilot.bundle_file(bundle, "manifest.json", 2)
            (root / "alias").symlink_to(bundle, target_is_directory=True)
            with self.assertRaises(OSError):
                pilot.read_recipe(root / "alias")

    def test_archive_rejects_symlink_metadata_before_processing_payload(self):
        with tempfile.TemporaryDirectory() as root:
            archive = Path(root) / "test.wgt"
            with ZipFile(archive, "w") as widget:
                entry = ZipInfo("asset.png")
                entry.create_system = 3
                entry.external_attr = (stat.S_IFLNK | 0o777) << 16
                widget.writestr(entry, b"asset")
                for name in deploy.SIGNATURE_FILES:
                    widget.writestr(name, b"unused")
            with self.assertRaisesRegex(ValueError, "member type"):
                deploy.validate_widget(archive, ("asset.png",))

    def test_csp_must_match_packaged_weather_policy(self):
        with self.assertRaisesRegex(ValueError, "CSP"):
            deploy.validate_network_policy(b'<meta http-equiv="Content-Security-Policy" content="connect-src *">')
        deploy.validate_network_policy((deploy.ROOT / "app/index.html").read_bytes())


if __name__ == "__main__":
    unittest.main()
