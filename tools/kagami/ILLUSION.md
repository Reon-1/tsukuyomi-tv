# KAGAMI v0.4 Illusion implementation specification

Illusion prepares optional scene assets on the host. TSUKUYOMI continues to use the ES5 DOM renderer and its uniformly scaled 1920 × 1080 stage on Chromium M47. Begin with a Crimson Moon desktop-only vertical slice. Preserve the production widget until a later candidate passes physical review.

## Offline pipeline

| Step | Contract |
| --- | --- |
| Lighting and glow | Author a mask, tint, intensity and blur radius in stage coordinates. Convert sRGB to linear light using a fixed, versioned lookup table. Filter the premultiplied mask/color with a separable fixed-point kernel and specified edge clamping and rounding. Composite static illumination into the existing opaque wallpaper before encoding. Keep animated emission on a small transparent layer with a fixed anchor. |
| Fog and haze | Bake a soft, low-frequency RGBA veil from an authored matte and explicit deterministic seed when noise is needed. Crop to alpha bounds with a two-texel isolation gutter. Begin with one small veil animated by opacity and bounded translation. Use no runtime blur or blending mode. Test gradients at both output sizes for banding, seams and caption readability. |
| Depth and parallax | Accept authored foreground mattes, backing art with overscan, a stage origin, and a bounded translation per layer. Validate that the maximum displacement covers the viewport without exposing seams or missing pixels. Keep the base static in the first slice. Add one foreground plane only after the flat version meets timing and memory gates. |
| Animation baking | Prefer one cropped texture with transform and opacity keyframes. When appearance changes per frame, bake an integer frame sequence into gutters in a uniform PNG atlas, with row-major order, period and stage registration. Keep frame count, durations, output texels and whole-atlas dimensions bounded. Reuse the existing scene scheduler for non-CSS frame selection. |
| Alpha-aware processing | For filtering and resampling, operate in linear premultiplied color, then unpremultiply with defined zero-alpha handling and encode straight RGBA PNG. Canonicalize fully transparent RGB for newly baked outputs. Keep Forge 1/2's byte-preserving crop rules and gutter semantics. Fixture-test low alpha, opaque and transparent edges, odd dimensions and atlas wrap. |
| Reproducibility | Use locked dependencies, explicit kernel/encoder parameters and deterministic traversal. Prefer fixed-point kernels with checked intermediates. Define a stable sort for manifest roles and enforce limits before output allocation. Produce the same bytes and hashes in two clean runs against pinned inputs. Before promising cross-host byte identity, check a second architecture with the pinned toolchain. |

Use the existing `image` PNG/JPEG support and local `serde`, `serde_json` and `sha2`. They already support the input formats and output integrity checks. Write the first narrowly scoped separable kernel as a small, testable Rust function so alpha, edge and rounding rules stay explicit. `imageproc` may reduce code for general effects but would add to the lockfile and still need review for the required alpha and precision rules. Rayon would add scheduling and dependency cost. Profile before considering per-raster or row-level parallelism, and recheck byte identity and peak RSS if introduced. A native image library such as libvips would add packaging and decoder review to a portable offline setup. GPU baking would add driver and cross-host determinism work. Defer those options. Use JPEG for opaque walls and PNG for alpha assets. Choose encoder settings through measured size and fidelity. Review advisory ranges, enabled features and transitive dependencies whenever the lockfile changes.

## Generated contract and runtime

- Use a versioned Illusion scene manifest distinct from Forge's schema 1/2 crop manifests. Require an existing registered scene ID, profile, widget-relative output roles, source and output hashes, original canvas and stored rect, logical stage box, anchor, allowed opacity and translation ranges, and optional atlas grid, frame count and period. Include encoded and decoded per-role costs and modeled mode and transition peaks. Reject duplicate IDs, unknown required roles, links, paths outside the selected tree, free-form CSS or URLs, nonfinite values and budgets that are exceeded.
- Emit PNG/JPEG plus declarative JSON. The staging adapter validates format, dimensions, byte counts and hashes, and builds an explicit widget allowlist. Emit classic generated JS data with the same version and ASCII-stable IDs for the runtime. Include no compiler, experiment reports, source artwork, private paths or signing files in the widget.
- Associate asset loads with the scene request generation. Commit expected dimensions and validated roles together within the existing deadline. On missing, wrong-sized or late resources, use the existing scene. Discard stale callbacks and drop outgoing roles at commit. Count old and incoming roles during preparation and fallback overlap. Preserve Home focus, Return, Idle wake and native handoff. Pause and clear Illusion effects under the existing intro, exit, hidden, Reduced Motion and handoff rules.
- Static and Reduced Motion show the base composition and keep veil motion off. Light is the default and can show one bounded moving Illusion layer. Full may opt into additional authored layers after device review. Choose quality at scene preparation from the existing motion preference and the manifest's allowlist and budgets. Fall back to Light or Static for unavailable resources under the same request. Keep saved preferences compatible. Defer automatic timing-based quality changes until paired device traces justify a hysteresis rule.

## First implementation and gates

1. Start from the Crimson Moon halo crop. Keep the original opaque wallpaper. Build one compact halo/veil layer with an authored blur mask, alpha-aware separable CPU bake and existing halo registration. Add a versioned generated manifest and an opt-in unsigned staging adapter. Preserve existing signature-event behavior and use one active Illusion layer in Light. Use a synthetic mask fixture in public tests and keep the real bake local.
2. Require at most 2,048 px on either texture axis, a 256 KiB incremental encoded payload limit and a 0.5 MiB incremental decoded RGBA limit for the slice against v1.15.1 Crimson Moon. Gate Light at 15 MiB, Full at 21 MiB and modeled preparation at 29 MiB, including any coexisting fallback textures. Report all changed URLs, placements and package members. Require deterministic bundles, passing ES5 and launcher regressions, and no private artifacts in the index.
3. Verify at 1080p and 720p. Review the halo edge and motion in Home and Idle, compare unchanged UI/focus and pixels outside the effect envelope against the baseline, and run repeated theme switches and late/missing/wrong-sized asset tests. Collect three desktop timing windows per profile and viewport on the same host. Repeat a comparison if callback p95 regresses by more than 2 ms or repeated long gaps appear. Review visuals separately from callback timing.
4. After separate approval, compare the exact signed candidate with the installed baseline using the [hardware runbook](HARDWARE.md). Use at least ten paired samples per latency metric and matched detached pacing captures. Target a median input or transition delta no higher than one 60 Hz frame (16.7 ms), a p95 delta no higher than two, and no visible repeated stalls or lifecycle failures in 45 minutes. Treat camera quantization and sample size as part of review. Retain and verify the v1.15.1 restore widget and immediate rollback before any candidate install. Keep Light as default if Full remains unreviewed.
5. Expand only after the slice passes. Add one depth-aware theme and a uniform atlas case, then cap effect counts and residency across all 24 scenes. Revisit extended quality options on evidence from the target.

## Implemented bundle and staged consumer

Illusion schema 1 has kind `illusion-scene` and the existing
`crimson_moon` scene ID. The only role is the continuous `moon_halo`.
The compiler uses the registered 384 × 384 halo’s alpha as its authored
matte. Source RGB has no effect. Input is a still 8- or 16-bit RGBA PNG with
IHDR, IDAT and IEND, capped at 512 KiB. The decoder’s allocation limit is
4 MiB. The exact canvas bounds the two passes and scratch storage. Blank
results and crops with insufficient room for a full isolation gutter fail.

| Parameter | Glow | Haze |
| --- | ---: | ---: |
| Tint in sRGB | 235, 85, 112 | 224, 125, 148 |
| Coverage multiplier in units of 1/65,535 | 53,738 | 24,576 |
| Tent radius in matte texels | 6 | 20 |
| Approximate radius in stage px | 7.45 × 8.06 | 24.84 × 26.88 |

Each separable tent pass clamps to the canvas and rounds half up after
dividing by the sum of weights. The constant tint allows filtering alpha
before multiplying by each linear tint. The checked-in sRGB lookup table
version 1 quantizes the IEC sRGB transfer function to 16-bit linear values.
Glow composites over haze in linear premultiplied light, with one final
unpremultiply. The encoder chooses the nearest LUT entry and rounds final
coverage to RGBA8. Fully transparent texels have zero RGB, including the
two-texel gutter. PNG uses Forge’s Best compression and Adaptive filter.
This veil uses no noise. A static lighting composite, authored depth and
animation atlas baking remain future work. The opaque wallpaper is unchanged.

The two-file bundle contains `texture.png` and declarative `manifest.json`.
The manifest fixes the kind, profile allowlist, role, and widget-relative
source and output names. It carries SHA-256, encoded bytes, decoded RGBA
bytes and dimensions for both rasters. Geometry includes the retained crop
within the original matte and the logical stage box `[1002, 15, 477, 516]`
with a centered anchor. The manifest also records the color table, kernel,
encoder, filter parameters, opacity range, travel, period, and estimated
static, active-event and preparation costs. The stage adapter rejects
extra fields, duplicate keys, changed R03 scene registries, unsafe bundle
members, corrupt or wrong-sized images, inconsistent hashes, noncanonical
transparent pixels, and exceeded limits. `kagami illusion --verify` also
re-bakes and checks exact output bytes. The stage emits only classic JS
data and the PNG. The bundle manifest, compiler, any extra source copies, and evidence stay
on the host.

The ES5 integration uses the existing 2.5-second scene request deadline.
When opting into motion on an already displayed Crimson Moon, it uses the
same request mechanism for the optional role alone. It keeps the original
scene configuration if the asset is missing, wrong-sized or late. Static
and Reduced Motion prepare the base without the veil. The existing
atmosphere renderer clears the effect when hidden, during intro and exit,
or on native handoff. In Light and Full the single texture uses the
original stage box, opacity 0.105–0.360, translation from `[0, 0]` to
`[-6, 3]` stage pixels, and a 25.2-second loop. It has no runtime filter or
blend mode. The signature event uses the original halo and its existing
schedule. The normal deployment path and release remain byte-identical.

### Reproduce on the host

Build and stage both variants using the [CLI workflow](README.md#bake-and-stage-crimson-moon-illusion).
Use the repository’s desktop dependencies and a local Chrome executable.
Point `TSUKUYOMI_TEST_ROOT` at the matching asset-bearing checkout.

```sh
export KAGAMI_BASELINE_DIR="$work/baseline"
export KAGAMI_ILLUSION_DIR="$work/candidate"
export QA_DIR="$work/captures"
npm --prefix tests test -- --kagami-illusion
python -B -m tools.kagami.compare_illusion "$QA_DIR"
node tests/launcher.cjs --kagami-illusion-timing > "$work/timing.json"
TSUKUYOMI_TEST_APP_DIR="$KAGAMI_ILLUSION_DIR" npm --prefix tests test
TSUKUYOMI_TEST_APP_DIR="$KAGAMI_ILLUSION_DIR" npm --prefix tests test -- --scene-layouts
python -B -m tools.kagami.benchmark --illusion --samples 7 --output-dir "$work/bench"
```

Three real-time windows per profile and viewport use the steady Home view.
The visual pass uses Chromium’s software rendering path for both Home and
Idle, with aligned poses, settled focus and local fonts.
The comparison requires exact pixel agreement outside the effect envelope and
across the full frame for Static and Reduced Motion. Keep the captures and
benchmark output private. For unsigned comparisons, restage the baseline without the Illusion flag. Before any physical test, confirm the existing
signed v1.15.1 restore artifact and immediate v1.15.0 rollback as described in
the [hardware runbook](HARDWARE.md). Signing and installation require separate
authorization.

### Encoded and modeled resource costs

| Measurement | v1.15.1 baseline | Unsigned Illusion |
| --- | ---: | ---: |
| Continuous halo texture | 384 × 384, 30,862 bytes | 334 × 334, 33,405 bytes |
| Exact unsigned payload | 162 files, 17,822,338 bytes | 164 files, 17,858,684 bytes |
| Crimson Moon Static estimate | 8,294,400 B | 8,294,400 B |
| Crimson Moon Light and Full with one event, including fallback | 8,893,440 B | 9,339,664 B |
| Maximum scene preparation estimate | 30,078,300 B | 30,300,976 B |

The candidate adds 36,346 encoded payload bytes (35.49 KiB) and up to
446,224 decoded RGBA bytes (0.426 MiB) including both halo URLs. The
continuous texture itself is 143,600 decoded bytes smaller. Crimson Moon
reaches 8.91 MiB in moving profiles. Eclipse remains the active maximum at
14.68 MiB Light and 20.56 MiB Full. The modeled 28.90 MiB transition maximum
is Eclipse Full to Crimson Moon with the incoming veil and wallpaper.
The estimate counts coexisting outgoing and fallback textures. It omits
shared UI, decode buffers, browser retention and GPU and compositor surfaces.

The new widget URLs are
`assets/eternal/crimson_moon/illusion-veil.png` and `kagami-illusion.js`.
The only modified members are `index.html`, `scene.js` and
`eternal-effects.js`. The only placement change is the crop registered
within the existing continuous halo box with the bounded translation
described above. The signature-event URL and its placement are preserved.

### Host compile measurement

Seven warm-cache release runs per workload, following one warmup, on
Linux x86-64 with Rust 1.97.1 and an Intel Core i7-8750H. Wall time includes
process startup, local reads, PNG encoding, and writes to new bundle
directories. At this sample count p95 is the slowest trial.

| Workload | Median | p95 |
| --- | ---: | ---: |
| Forge byte-preserving halo crop | 25.60 ms | 26.57 ms |
| Illusion halo and haze | 67.51 ms | 68.87 ms |

The normal widget reuses prebuilt artwork and incurs no new bake. The
Forge crop is the existing host-processing comparison. Repeated Illusion
runs and two separate output directories produced identical PNG and
manifest bytes. Byte identity has been verified on this architecture.

### Desktop timing

Headless Chrome 158.0.8127.88 ran steady Home with real clocks and mocked
Tizen APIs. Both stages recorded three 3-second windows per Static, Light
and Full profile at both viewport sizes. Across 6,515 callback intervals,
p95 was 16.7–16.8 ms for every window. The largest paired p95 increase was
0.1 ms. The maximum interval was 16.8 ms and no interval exceeded 25 ms.
The same timing gates passed before and after the final crop-position guard.

These are browser callback measurements. Visible presents, input latency,
device memory and sustained Tizen pacing remain physical A/B measurements.

### Desktop visual and lifecycle review

The final 16 Home and Idle pairs included Light, Full, Static and Reduced
Motion at 1080p and 720p. Static and Reduced Motion were pixel-identical
across all eight pairs. In the eight moving pairs, all differences were
inside the halo envelope. At peak the diff covered 58,155 pixels at 1080p
and 25,827–25,839 pixels at 720p. The largest channel deltas were 29/255
and 28/255, respectively. The dock, focus treatment and caption pixels
were unchanged outside the effect. Captures use settled focus and software
rendering to reproduce subpixel antialiasing at 720p.

The paired review showed a softer, wider glow and less halo drift. The
moon texture and caption legibility were retained. No crop seam or obvious
banding was visible in the reviewed Home and Idle frames. The browser
checks measured the veil’s registered box, endpoint transforms and
opacity, and exercised the signature event, repeated theme switches,
Reduced Motion, first-press Idle wake, visibility, intro, exit and YouTube
handoff. A missing, wrong-sized or late veil used the original halo. A
delayed completion after switching themes left the new scene intact.

### Physical observation

The exact reviewed payload was signed and installed with approval. The
operator reported normal initial use and no noticeable difference in the
Crimson Moon glow during ordinary viewing. The desktop pixel difference
therefore did not establish a meaningful panel improvement. Physical
camera, latency, RAM and sustained-operation measurements are still absent.
The SDK confirmed reinstallation and launch of stable v1.15.1. Keep the
slice experimental. See the [physical record](HARDWARE.md#physical-session-status)
and [visual fidelity roadmap](VISUAL_FIDELITY.md).

### Regression results

The locked offline Rust suite passed 16 tests, including the existing
Forge and Atlas round trips. Formatting and Clippy passed. The Python
staging, publication and hardware-summary suites passed 14 tests. The
Eternal asset regeneration check passed against the matching artwork
snapshot, and ES5 parsing passed for the default and candidate stages.
The full launcher suite passed with both stages. All 24 layouts passed
at 1080p and 720p. The exact unsigned allowlist, widget configuration,
CSP, staged file types and generated text privacy checks passed.
