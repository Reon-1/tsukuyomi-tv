# Observatory audit

Baseline is TSUKUYOMI v1.14.0, on the Samsung UA50MU6100 target with Tizen 3.0 and Chromium M47. The v1.14.0 archive passed the existing allowlist, ZIP, identity and signature checks and matched all 112 production files byte for byte. Its SHA-256 is `75699391a3f686ea0ab057d59417e17cd56d29cbfbb6166c7c47ec9f43b94f9f`. All eight documented rollback archives matched their recorded hashes and passed ZIP, application identity, and cryptographic signature/digest checks against their own members. The audit used the local release and rollback files. [Signed artifact paths and hashes](../../docs/PROJECT_STATE.md#signed-artifacts)

## Current artwork and runtime

The Python builders register legacy wallpaper, gaze and wind layers, then import the nine Eternal Cycle packs into generated production registries. Eternal Cycle wallpapers and thumbnails are copied as JPEGs. The importer polishes and limits effect textures to 384 px and checks composition, timing and concurrency. The legacy builder creates smaller wind patches at 0.68× hair and 0.46× cloak sampling density. Keep stage registration, the 1920×1080 uniformly scaled stage, local WOFF fonts, baseline JPEG/PNG output and the existing M47-compatible ES5 runtime. [TSUKUYOMI artwork pipeline](../../docs/ARCHITECTURE.md#artwork-pipeline)

- `scene.js` prepares one requested wallpaper and its eye URLs with a 2.5 s watchdog, validates request identity, and commits behind a curtain. Scene effects clear old URLs, and the picker and app lists limit which image URLs they attach. A warm browser may retain recently used images after references are removed. Eviction timing remains a browser decision.
- Eternal Cycle reuses a bounded sprite pool with CSS transform and opacity animations. Each scene or motion change updates rules and the pool. Events and recurring effects follow their existing eligibility. Intro and exit each use a 3 MiB sheet on their transient paths. The legacy wind scheduler updates `background-position` at actual frame boundaries. Eclipse hair runs at about 14.7 updates/s and Full adds cloak at about 12.0 updates/s before timer coalescing. Repaints or compositing costs on M47 need device traces.
- Captions replace text on a long cadence. The staggered style performs synchronous Range measurements at caption changes. Focus, picker and icon paths read viewport geometry. The clock uses one minute wake and weather is optional and throttled. These are bounded paths. Their impact on input latency is unmeasured.
- Light is the default. Full can add CSS instances or legacy layers. Equal Light and Full texture estimates in most scenes follow from URL reuse and say nothing about draw cost. Static keeps stationary legacy lighting. Reduced Motion suppresses decorative motion and handoffs. Preserve internal-menu atmosphere and the existing suspend rules. [Animation and scheduling](../../docs/ARCHITECTURE.md#animation-scheduling-and-typography)

The existing regression harness drives production HTML with mocked Tizen APIs and clocks. It tests all scenes and captures 1080p/720p views, including settled Idle and caption layouts. The existing asset-generator check and ES5 parse of all 12 scripts passed during this audit. The release and rollback checks used their respective signed payloads. [Desktop test and capture commands](../../docs/TROUBLESHOOTING.md#desktop-regression)

## Inventory and scene estimates

| Scope | Files | Valid images | File MiB | Decoded RGBA MiB |
| --- | ---: | ---: | ---: | ---: |
| Application tree | 200 | 176 | 14.75 | 259.76 |
| Theme source tree | 355 | 301 | 35.22 | 529.28 |
| Known runtime references | 108 | 88 | 11.58 | 162.69 |
| Exact signed payload, joined to KAGAMI inventory | 112 | 89 | 11.59 | 162.71 |

The signed archive itself is 11.45 MiB. Decoded totals count each distinct file path, even when bytes match. The estimates below use only scene textures and up to one eligible event. The largest modeled prepare overlap is Eclipse Full at **28.68 MiB**, which adds the largest other wallpaper/eye preparation to the active scene. A single 1920×1080 image contributes 7.91 MiB. GPU/process memory, cache lifetime, and TV frame pacing remain unmeasured.

| Theme | Static MiB | Light MiB | Full MiB | Main observation |
| --- | ---: | ---: | ---: | --- |
| Amber Dusk | 8.24 | 12.74 | 12.74 | Hair sheet has 1.19 MiB ideal rectangular trim headroom. |
| Classic Interactive | 8.12 | 8.12 | 8.12 | The two small eye sheets each have an empty base cell. |
| Crimson Guardian | 7.91 | 8.88 | 8.88 | Highest Eternal Cycle estimate. Energy ring border offers 0.145 MiB. |
| Crimson Moon | 7.91 | 8.48 | 8.48 | The halo shared by a loop and event offers a 0.219 MiB crop. |
| Deep Night | 8.18 | 12.85 | 12.85 | Largest individual runtime hair trim headroom at 1.56 MiB. The damaged cloak is archival. |
| Eclipse | 8.39 | 14.68 | 20.56 | The optional Full cloak adds 5.88 MiB. The two wind atlases offer 1.98 MiB of ideal trim headroom together. |
| Konoha Woods | 8.16 | 13.98 | 13.98 | Hair trim headroom is 1.17 MiB. The leaf matches a texture in The Silent Copy. |
| Legacy of the Sannin | 7.91 | 8.33 | 8.33 | Potential leaf downsample saves about 0.027 MiB. |
| Lunar Sanctuary | 7.91 | 8.10 | 8.10 | Lowest Eternal Cycle texture estimate. |
| Nine-Tailed Dawn | 7.91 | 8.73 | 8.73 | The halo and trail have crop potential. The trail matches The Fourth Light's. |
| Rinnegan Reckoning | 7.91 | 8.76 | 8.76 | The ring alone offers a 0.208 MiB crop. |
| The Fourth Light | 7.91 | 8.23 | 8.23 | Largest modeled display-size downsample, about 0.050 MiB for the leaf. |
| The Silent Copy | 7.91 | 8.47 | 8.47 | Wisp crop potential is 0.168 MiB. |
| Violet Sovereign | 7.91 | 8.75 | 8.75 | Most savings would come from motion tuning if physical traces justify it. Lightning border offers 0.021 MiB. |

The [foundation baseline](BASELINE.md) repeats this audit on the verified
24-theme R03 snapshot and separates allowlisted payload bytes from the
broader inventory.

## Ranked opportunities

| Priority | Opportunity | Impact and evidence | Complexity |
| --- | --- | --- | --- |
| 1 | Crop Crimson Moon's halo and preserve its stage placement | Confirmed 384×384 canvas with exact alpha bounds `[42,42,300,300]`. Saves 229,824 RGBA bytes per unique URL before adding a filtering gutter, roughly 2.6% of scene texture bytes. Frame pacing impact is unknown. | Low offline, small ES5 consumer change. |
| 2 | Trim and pack legacy wind cells after the pilot | Confirmed sparseness. Eclipse hair and cloak are 56.1% and 42.9% nonzero-alpha by area. Tight rectangular cells provide an ideal 1.98 MiB Full savings ceiling before gutters and packing. A tighter sheet could reduce decoded bytes, with rendering impact to measure. | Medium/high. Frame offsets must preserve registration and timing. |
| 3 | Downsample selected oversized particles relative to their authored draw size | The Fourth Light leaf is the largest flagged case at 52,124 RGBA bytes. Compare subtle edge detail at 1080p and 720p. | Low. Require per-texture visual approval. |
| 4 | Review exact duplicates and unreferenced files | 121 duplicate groups total 7.91 MiB of extra file bytes across both trees. Two duplicate pairs in the exact widget payload account for just 19,452 raw file bytes. KAGAMI flagged 269 unreferenced images, 83 under `app/`. Archive, build and preview use requires review before any removal. | Low to inspect, ownership work before cleanup. |
| 5 | Profile repaint, transition decode and adaptive quality | Legacy CSS background-position updates and temporary wallpaper/eye overlap are confirmed. Device stalls, compositor churn and cache growth are hypotheses. The high-confidence assets above provide a controlled starting point. | Medium to measure, higher if changing runtime policy. |

Default validation reported **0 errors and 13 archival warnings**. The eight legacy source motion sheets exceed 2,048 px, four grid declarations say 4×3 where the PNG headers imply 6×3, and the Deep Night cloak file is truncated. The production package uses regenerated wind patches. Correcting the historical exports or their metadata would be a separate source maintenance task. The full native development-machine scan, decode, hash and JSON pass took about 1.5 s on this checkout, at about 60 MiB process RSS. That demonstrates a viable local iteration loop. A Python speed comparison was outside this audit.

## Forge v0.2

1. **Make one reproducible compiler pass.** Add an explicit output directory and dry run. Trim exact-zero alpha around the Crimson Moon halo, retain a filtering gutter if needed, and produce a deterministic PNG plus an audit of source hash, original canvas and generated bytes. Feed the staged pilot through the existing Python validation and signing flow when authorized. A staged failure should leave the baseline releasable.
2. **Use the existing registry contract.** Keep the URL, logical stage box, scale, angle, travel, trigger, and timing data. Add an optional crop rectangle in original source pixels with the original texture dimensions. The rectangle describes the actual stored crop including any retained gutter. Keep the existing transform and pivot on the outer effect node. Place the trimmed raster inside it at fractions of the original canvas so continuous and event instances share one PNG and retain stage registration. Uncropped records have their existing behavior. Verify paths, crops, dimensions, membership, and the production allowlist before packaging.
3. **Gate integration on fidelity and measured behavior.** Compare baseline and crop at 1080p and 720p across Home, Idle, and the existing event. Use a paired debug-only event trigger or wait for the normal scheduler. Test Static, Light, Full and Reduced Motion, rapid D-pad/OK/Return, picker, life-cycle transitions and native handoff with the existing suite. Keep the Rust compiler optional until the pilot is reproducible from a clean checkout and device review succeeds.
4. **Prototype one wind atlas next.** Deep Night hair is the highest single-sheet rectangular trim opportunity. Keep frame timing, original destination rectangle and fallback intact. Add per-frame source rectangles and stage offsets only if the pilot contract is sound. Measure repaint and decode behavior before wider rollout. Defer precomputed lighting, flattened atmosphere, additional atlases, and adaptive quality until traces identify work worth trading away. Plan new lighting around visual fidelity and the existing local PNG/JPEG budget.

## Physical A/B measurement

- After an authorized pilot install, use the Tizen Studio TV Extension's Device Manager and `Debug As > Tizen Web Application` on the physical target. Capture what the firmware exposes in Web Inspector's Timeline and Profiles tabs, using repeated paired samples in both build orders. Fix the manual theme, Light/Full setting, Home/Idle duration, pin list and test sequence. Record renderer events, style/layout, paint and scripting time where exposed. Treat memory views as diagnostic observations of their labeled scope. Samsung documents that the Dynamic Analyzer is unavailable for TV apps. [Web Inspector](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/web-inspector.html) · [Samsung TV testing Q&A](https://developer.samsung.com/smarttv/develop/faq/application-testing.html)
- Collect regular-run samples with the debugger detached. Use high-frame-rate video from a fixed camera to time remote input to visible focus and Smart Hub launch to usable Home, and to inspect dropped or repeated visible frames in an effect. Report median and p95 across repeated runs, with cold launches and warm scene switches labeled separately. A small debug-only ES5 `performance.now()` marker can isolate work within the input handler and scene commit. Report handler timings, Inspector events, and filmed response timings with their measured scope. Inspector attaches after launch, so use detached recordings for true cold-launch comparisons. [Samsung Web Inspector features](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/web-inspector/web-inspector-features.html)
