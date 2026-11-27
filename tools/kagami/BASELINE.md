# KAGAMI foundation baseline

The input is TSUKUYOMI v1.15.1 Shinobi Horizons R03, public source checkpoint
`e5e8c26`, with 24 scenes and 520 captions. The existing local snapshot matched
all 579 artwork digests. Direct staging from the public tree produced the same
162 payload files byte for byte as the archived unsigned R03 stage. The
installed R03 release and the immediate v1.15.0 rollback both passed local
SHA-256, widget policy and signature checks.

## Reproduce on the host

Use a matching artwork snapshot and an already populated Cargo cache. Fill
ignored `.env` privately using [workspace setup](../../docs/INSTALL.md).
The two root variables can point to the same checkout or snapshot.

```sh
. ./.env
python -B tools/import-local-art.py --check
cargo build --offline --release --locked --manifest-path tools/kagami/Cargo.toml
python -B -m tools.kagami.benchmark --samples 7
python -B -m tools.kagami.hardware verify --release
stage_parent="$(mktemp -d)"
python -B deploy.py --stage-only "$stage_parent/app"
npm --prefix tests run check:es5
npm --prefix tests test
npm --prefix tests test -- --scene-layouts
npm --prefix tests test -- --kagami-timing
```

Benchmark output defaults to `.local/kagami/`. The benchmark verifies seven
reports against a warmup report for each workload, checks bundle hashes and
writes the aggregates and one reference report per workload. Use `--binary`
to point at an older release build. Compare against a clean release binary
built from `e5e8c26` with the same locked dependencies and toolchain. Run on
an idle host with the same snapshot and output filesystem. Do not publish
reports, bundles or captures without reviewing them.

```sh
checkpoint="$(mktemp -d)"
git archive e5e8c26 tools/kagami | tar -x -C "$checkpoint"
cargo build --offline --release --locked --manifest-path "$checkpoint/tools/kagami/Cargo.toml"
python -B -m tools.kagami.benchmark --binary "$checkpoint/tools/kagami/target/release/kagami"
```

## Measured host processing and package sizes

Wall time includes subprocess startup, local file I/O, report serialization,
and actual PNG and manifest writes for Forge/Atlas. The seven recorded trials
follow one warmup per workload, with the baseline binary first and the
foundation binary second. Both used Rust 1.97.1 on Linux x86-64, Intel
Core i7-8750H, cached files and temporary local output. The p95 is the
slowest measured trial at this sample count.

| Workload | Before median / p95 | Foundation median / p95 |
| --- | ---: | ---: |
| Observatory full validation | 1,671 / 1,740 ms | 1,585 / 1,651 ms |
| Forge Crimson Moon halo | 27.14 / 27.53 ms | 24.33 / 24.36 ms |
| Atlas Eclipse hair | 1,013 / 1,032 ms | 959 / 988 ms |

Reports, including output PNG hashes, matched byte for byte between the two
binaries. The timings are a single-host warm-cache baseline. Encoder CPU,
storage and thermal behavior can move the timings. Observatory reported zero
errors and 13 known archival warnings (eight edge limits, four grid mismatches
and the unreadable source cloak).

| File measurement | Bytes |
| --- | ---: |
| Signed R03 archive | 17,644,419 |
| Immediate signed rollback v1.15.0 | 14,769,806 |
| R03 uncompressed widget payload | 17,822,338 |
| Encoded PNG/JPEG in the R03 payload | 17,468,276 |
| Extra exact-copy file bytes inside the payload | 73,631 |
| Extra exact-copy file bytes across both snapshot trees (161 groups) | 13,840,543 |
| Forge halo PNG, original → compiled | 30,862 → 30,536 |
| Eclipse hair PNG, original → compiled | 1,471,880 → 1,467,786 |

Duplicate counts compare SHA-256 of encoded files. Source and generated copies
account for much of the wider inventory. Keep them for reproducibility.
Separate widget URLs can have separate decoded backing. Identical hashes alone
give no information about browser deduplication.

## Modeled decoded residency

Eclipse is the maximum in both motion profiles. Active peaks include one
eligible event. Preparation adds the largest allowable incoming wallpaper/eye
set to outgoing continuous textures. This model omits shared UI surfaces,
decoder buffers, browser retention, compositor and GPU allocations.

| Eclipse baseline | Light | Full |
| --- | ---: | ---: |
| Active RGBA estimate | 14.68 MiB | 20.56 MiB |
| Outgoing plus incoming preparation | 22.80 MiB | 28.68 MiB |

The individual Forge and Atlas rasters save 220,160 and 984,960 estimated RGBA
bytes, respectively. Bundle encoding and staging do not imply an equivalent
application memory reduction. The Atlas fallback can still leave another
raster cached or resident.

## Desktop animation proxy

Headless Chrome 158.0.8127.88 ran production HTML with mocked Tizen APIs and
real clocks. After Eclipse Home settled with local fonts loaded, the timing
mode collected three 3-second `requestAnimationFrame` windows per profile and
viewport. All six combinations had a p95 of 16.7–16.8 ms across their runs.
The largest observed gap was 16.8 ms, with zero gaps above 25 ms across 3,255
intervals. This samples browser callbacks in steady Home. It cannot resolve
visible presents, panel timing or remote input.

The launcher regression suite and all 24 Home and Idle scene layouts passed
at 1080p and 720p. Both experimental staging validators passed. The Forge
payload changes were its halo, HTML and added CSS. The Atlas payload changes
were its staged scene script and added atlas.

## Physical TV

The installed R03 visual acceptance remains the physical baseline. The
read-only verification uses only the archives. There is no new measurement
of TV RAM, visible frame rate, input latency, transitions or sustained pacing.
SDB connectivity would not measure any of those. Start with a detached
120/240 fps recording of the existing release and use the CSV procedure in
the [hardware runbook](HARDWARE.md#manual-baseline-and-ab). Keep decoded
texture bytes modeled unless a supported device measurement becomes
available. Inspector timing requires an approved debug session and should be
reported separately from visible camera timings.

## Publication boundary

Production scripts, artwork, Cargo dependencies and historical widgets were
left untouched. Reuse prior dependency and historical release checks. Keep
artwork snapshots, staging directories, benchmark reports, target settings and
signed widgets private. The local publication rules check representative
address, credential, token, device identifier, key, personal-path and artwork
patterns. This is a targeted current-tree check rather than a new historical
or advisory scan. See the [public workflow](../../docs/PUBLIC_RELEASE.md).

The offline locked Rust suite passed 11 integration tests. Formatting and
Clippy passed. Python passed 11 publication, staging and hardware summary
tests. The asset generator check and all 13 ES5 parses passed. The local
benchmark and bundle metadata returned zero matches under the publication
patterns.
