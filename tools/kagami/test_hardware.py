"""Focused tests for frame-index summaries and export privacy."""

import io
import unittest

from tools.kagami.hardware import COLUMNS, summarize


def measurements(*rows):
    return io.StringIO(",".join(COLUMNS) + "\n" + "\n".join(rows))


class HardwareTests(unittest.TestCase):
    def test_pairs_use_trial_and_keep_capture_modes_separate(self):
        results = summarize(measurements(
            "1,stable,eclipse,light,1920x1080,input,120,0,12",
            "2,stable,eclipse,light,1920x1080,input,120,20,38",
            "2,atlas,eclipse,light,1920x1080,input,120,15,27",
            "3,atlas,eclipse,light,1920x1080,input,120,20,22",
            "1,atlas,eclipse,full,1920x1080,input,120,20,23",
            "1,atlas,eclipse,light,1280x720,input,240,20,26",
        ))
        self.assertEqual(len(results), 3)
        group = next(row for row in results
                     if row["motion"] == "light" and row["viewport"] == "1920x1080")
        self.assertEqual(group["samples"]["stable"], {"n": 2, "median_ms": 125, "p95_ms": 150})
        self.assertEqual(group["paired_deltas"]["atlas"], {"n": 1, "median_ms": -50, "p95_ms": -50})

    def test_illusion_pairs_only_with_crimson_moon(self):
        group, = summarize(measurements(
            "1,stable,crimson_moon,light,1920x1080,idle_wake,240,0,10",
            "1,illusion,crimson_moon,light,1920x1080,idle_wake,240,20,33",
        ))
        self.assertEqual(group["paired_deltas"]["illusion"],
                         {"n": 1, "median_ms": 12.5, "p95_ms": 12.5})
        with self.assertRaisesRegex(ValueError, "line 2"):
            summarize(measurements("1,illusion,eclipse,light,1920x1080,idle_wake,240,0,10"))

    def test_empty_mislabeled_duplicate_and_private_values_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "no physical samples"):
            summarize(measurements())
        data = "1,stable,eclipse,light,1920x1080,input,240,20,26"
        with self.assertRaisesRegex(ValueError, "line 3"):
            summarize(measurements(data, data))
        for bad in ("private-value", "forge", "stable,unexpected-field"):
            with self.assertRaisesRegex(ValueError, "^invalid or duplicate measurement at CSV line 2$"):
                summarize(measurements(data.replace("stable", bad)))


if __name__ == "__main__":
    unittest.main()
