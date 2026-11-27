# KAGAMI v0.4 · Illusion

The [measured v1.15.1 baseline](BASELINE.md) and the
[Illusion contract and desktop results](ILLUSION.md) cover the first Crimson Moon slice. The [24-theme visual audit and roadmap](VISUAL_FIDELITY.md) records the panel feedback and prioritizes character motion and more legible atmosphere.

KAGAMI audits TSUKUYOMI artwork and compiles opt-in effect crops on the development machine. Observatory reads the checkout's `app/` and `themes/` trees. Forge writes separate crop and atlas bundles. Illusion bakes lighting and haze for an opt-in unsigned stage. The default Tizen widget build uses the Python pipeline.

## Run from the repository root

Build with stable Rust and the supplied lockfile. The crate declares Rust 1.88 as its minimum version.

```sh
cargo build --release --locked --manifest-path tools/kagami/Cargo.toml
tools/kagami/target/release/kagami scan
tools/kagami/target/release/kagami analyze
tools/kagami/target/release/kagami validate
tools/kagami/target/release/kagami analyze --json > /tmp/kagami-report.json
tools/kagami/target/release/kagami validate --max-texture-edge 2048 --max-scene-mib 16
```

Use `--root "$asset_checkout"` or export `KAGAMI_ROOT` to analyze or compile
against an existing asset-bearing tree. The flag takes precedence. The default
searches up from the current directory for `app/` and `themes/`. The three Observatory commands emit the same deterministic, versioned JSON with `--json`. Human output emphasizes inventory, opportunities, or diagnostics depending on the command. `validate` exits 1 on errors and 0 when only warnings remain. All commands exit 2 on command-line or operational failure that prevents reporting. Per-file failures appear in the report. Archived legacy atlas defects and images outside known runtime references that exceed the device edge budget are warnings. The default budget is 2,048 px per runtime axis and 21 MiB for an active scene including one eligible event. That 21 MiB is an audit threshold based on the current Full maximum.

Run `python -B -m tools.kagami.benchmark` with the release binary and that same
asset root. Benchmark output goes to a new private directory under
`.local/kagami/`. Set `KAGAMI_OUTPUT_DIR` or `--output-dir` to move it. Keep
bundles and QA captures under ignored or private directories. Consult
[workspace setup](../../docs/INSTALL.md#import-local-artwork) before copying artwork.

## Verify hardware test artifacts

```sh
python -B -m tools.kagami.hardware verify --release
```

The [hardware runbook](HARDWARE.md) covers the stable baseline, controlled comparisons, local sample summaries, and the current measurement limits.

## Compile an experimental pilot

```sh
kagami=tools/kagami/target/release/kagami
halo=assets/eternal/crimson_moon/moon_halo.png
forge_dir="$(mktemp -d /tmp/kagami-forge.XXXXXX)"
"$kagami" compile --asset "$halo" --out-dir "$forge_dir/bundle" --dry-run --json
"$kagami" compile --asset "$halo" --out-dir "$forge_dir/bundle"
python -B deploy.py --stage-only "$forge_dir/stage" --kagami-pilot "$forge_dir/bundle"
```

Use a Python environment with Pillow for the experimental stage. `--out-dir` names a new directory beneath an existing parent. A dry run checks the same inputs and budgets and emits the proposed manifest, including source and output PNG hashes, without writing. Forge accepts statically decoded 8-bit RGBA PNGs referenced by enabled Eternal Cycle effects. The Crimson Moon staging adapter uses schema 1. Eclipse hair uses a separate uniform-frame schema and build flag. See the [Eclipse atlas instructions](ATLAS.md). See the [Forge contract, results, and test commands](FORGE.md).

## Bake and stage Crimson Moon Illusion

Use a matching asset-bearing checkout and the existing locked Rust and Python
dependencies. In the example, `KAGAMI_ROOT` selects the checkout for Rust and
`TSUKUYOMI_ART_ROOT` selects the matching artwork for deployment.

```sh
cargo build --offline --release --locked --manifest-path tools/kagami/Cargo.toml
kagami=tools/kagami/target/release/kagami
work="$(mktemp -d)"
"$kagami" illusion --out-dir "$work/bundle" --json
"$kagami" illusion --verify "$work/bundle"
python -B deploy.py --stage-only "$work/baseline"
python -B deploy.py --stage-only "$work/candidate" --kagami-illusion "$work/bundle"
node tests/check-es5.cjs "$work/candidate"
```

Add `--dry-run` to check the bake with zero writes. `--verify` re-bakes the
pinned matte and checks both bundle members against it. The baseline command
stages the normal v1.15.1 payload. Repeating it into a fresh directory gives
the baseline for rollback comparisons. The Illusion flag is accepted only
with `--stage-only`. [Bundle fields, QA and physical approval gates](ILLUSION.md)

## What the audit reports contain

- Inventory includes successfully read files under both trees, SHA-256, on-disk size, and decoded PNG/JPEG dimensions and RGBA estimates. Exact duplicate groups can include intentional source and generated copies.
- PNG alpha bounds use every nonzero alpha value. Known sheets include declared frames and timing, inferred legacy grids where the header disagrees, cell bounds, and occupied pixel counts. Tight-cell totals represent ideal area before gutters and packing. Unreferenced-image lists are candidates and can include preview inputs and files whose references are assembled dynamically.
- The per-theme model uses generated scene metadata and the current runtime branches. Static includes the wallpaper, registered eyes and stationary legacy aura. Light and Full add unique URLs used by those modes, with separate estimates for continuous motion, one eligible event, and incoming wallpaper/eye overlap. The picker thumbnail is included in theme inventory. Scene estimates omit picker, shared UI, intro/exit, caches, decode buffers, and compositor surfaces.
- Validation checks file signatures and decoding for still PNG and JPEG, expected artwork dimensions, known local references, theme identity and IDs, required parsed metadata, caption and byte-copy parity for Eternal Cycle, the generated Eternal Cycle allowlist, and budgets. Historical metadata, fonts, and other files are inventoried. Python retains responsibility for full generator field rules, art registration, deployment allowlist and signature verification.

File dimensions, hashes, and alpha occupancy come from the checkout. Decoded bytes use `width × height × 4` regardless of encoded color or size. Scene membership is a model of visible or preparing textures and cannot predict browser retention, GPU allocations or frame pacing. Cropping and downsampling candidates may overlap.

## Layout

- `src/assets.rs` walks up to 50,000 entries without following symlinks, caps files at 64 MiB, and bounds image decode to 8,192 px per axis and 32 Mi-pixels. Observatory reads up to 4 MiB per metadata file and retains up to 32 MiB of metadata. Decoder allocation limits apply where supported. PNG and JPEG are decoded sequentially, with no image buffer retained after inspection.
- `src/project.rs` reads the existing TSUKUYOMI manifests and generated JSON assignments. A small set of documented rules accounts for dynamically assembled paths and legacy scene modes.
- `src/lib.rs` combines inventory, checks and cost models. `src/main.rs` handles arguments and presentation. `src/forge.rs` compiles explicit registry effects and emits the crop contract. `src/illusion.rs` uses Forge’s PNG encoder and bundle writer. `illusion.py` validates the Illusion manifest and applies the opt-in stage.

```sh
cargo fmt --manifest-path tools/kagami/Cargo.toml -- --check
cargo clippy --locked --manifest-path tools/kagami/Cargo.toml --all-targets -- -D warnings
cargo test --locked --manifest-path tools/kagami/Cargo.toml
```

See the [Observatory audit](OBSERVATORY.md) for the verified v1.14.0 baseline and all 14 theme estimates.
