# Forge v0.2.0 · Crimson Moon

Forge crops one enabled Eternal Cycle PNG per command. It reuses Observatory's bounded image decode, exact nonzero-alpha bounds, hashing, registry validation, and Light/Full scene estimates. The compile path reads the selected scene's generated metadata and textures. It checks the generated allowlist, enforces the 2,048 px device ceiling and applies the configured active-scene budget. It rejects empty textures, images without a removable border, and PNG color or orientation metadata that would need to be preserved by a future encoder.

Forge calculates scene cost from fully decoded input dimensions and the
compiled raster's known dimensions. Alpha occupancy is needed only for the
crop. The byte-preserving crop and schema 1 output are covered by the
[foundation baseline](BASELINE.md).

## Asset contract and staged rendering

- Schema 1 identifies the widget-relative source path, theme, and effect roles. The original canvas and output raster each carry dimensions, encoded byte length, and SHA-256. `alpha_bounds` and `stored_rect` are `[x, y, width, height]` in original texels. The stored rect includes up to two original zero-alpha texels per side, clipped at the original edges. The `preserve-canvas` placement mode keeps the original logical box and normalized center anchor `[0.5, 0.5]`.
- The bundle contains `texture.png` and `manifest.json`. The manifest is written last in a newly created output directory. Use a fresh directory if a write is interrupted. The compiler copies retained RGBA values exactly. Omitted alpha-zero texels can carry hidden RGB values, which disappear when composited.
- `deploy.py --kagami-pilot` validates the manifest, original SHA-256, output SHA-256, RGBA crop and both registry references in a fresh staging tree. The adapter replaces the staged halo at its existing URL and adds a stylesheet scoped to the two Crimson Moon effect IDs. The stylesheet sets `background-size` to the stored dimensions divided by the original dimensions. CSS `background-position` is the crop offset divided by the difference between original and stored dimensions, or zero on an unchanged axis. The sizing maps the crop back into the original box for both instances. The existing nodes retain their pivots, poses, keyframes, opacity, timing and lifecycle. The A build is the original widget. The B build uses the production allowlist plus the pilot stylesheet and carries no compiler or analysis files.

## Measured results

| Crimson Moon halo | Baseline | Forge |
| --- | ---: | ---: |
| Stored dimensions | 384×384 | 304×304 |
| Alpha content rect in original canvas | 42, 42, 300, 300 | 42, 42, 300, 300 |
| Stored rect in original canvas | 0, 0, 384, 384 | 40, 40, 304, 304 |
| PNG file bytes | 30,862 | 30,536 |
| Estimated texture RGBA bytes | 589,824 | 369,664 |
| Estimated Light or Full scene | 8,893,440 B | 8,673,280 B |

The shared texture saves **220,160 estimated RGBA bytes (37.3%)** and **326 PNG bytes**. The signed experimental archive is **12,005,586 bytes**, up **815 bytes** from v1.14.0 with the extra stylesheet, link, and expanded signed archive. The baseline and candidate payloads differ only in the halo, `index.html`, and the added CSS. The signed release and eight documented rollback hashes were rechecked.

The Rust tests reconstructed the original canvas and verified matching alpha and every visible RGBA pixel. They also verified gutters, bit-for-bit bundle determinism, budget rejection, path constraints, and preservation of existing outputs. The desktop A/B compared five paired states at each resolution across Home Light, Home Full, Idle after re-entry, and two shared-event poses. Their measured effect rectangles, transforms, transform origins, timing and opacity were identical. Background resampling produced a maximum difference of **8/255** in one RGB channel and a maximum full-frame mean of **0.0211/255**, using each pixel's largest RGB-channel delta. Every changed pixel was inside the mapped halo effect boxes with a two-pixel tolerance. That documents desktop fidelity. Chromium M47 sampling and physical TV performance still require device review.

## Reproduce desktop QA

Run from the repository root with the bundle from the README, Pillow, Playwright and Chrome available. Set `NODE_PATH` and `CHROME` as needed for the local toolchain. `QA_DIR` is optional and must exist to retain captures.

```sh
python -B deploy.py --stage-only "$forge_dir/baseline"
python -B deploy.py --stage-only "$forge_dir/pilot" --kagami-pilot "$forge_dir/bundle"
mkdir "$forge_dir/captures"
KAGAMI_BASELINE_DIR="$forge_dir/baseline" KAGAMI_PILOT_DIR="$forge_dir/pilot" \
  QA_DIR="$forge_dir/captures" node tests/launcher.cjs --kagami-pilot
node tests/launcher.cjs
python -B tools/build-eternal-assets.py --check
```

## Physical TV A/B

Use the verified v1.14.0 widget as A and the signed Forge candidate as B.
The [hardware runbook](HARDWARE.md#manual-baseline-and-ab) defines the Crimson
Moon setup, timing samples, authorization and stable restore procedure.

## Follow-on atlas work

KAGAMI v0.3 uses the Eclipse hair estimate as the acceptance target for a
separate uniform-grid pilot. Its frame geometry, evidence and cloak limitations
are tracked in the [atlas report](ATLAS.md).
