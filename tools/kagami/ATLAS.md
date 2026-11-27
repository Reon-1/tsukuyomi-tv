# Atlas & Runtime Foundations · v0.3.0

Forge now compiles Eclipse hair as a schema 2 uniform wind atlas. It keeps row-major frame order, the 8×6 grid, the 3,260 ms period and the original 246×293 stage box. It derives exact alpha bounds per frame and requires all frames to agree. Each packed cell retains two original transparent texels on every side. A blank frame, differing bounds or alpha inside an isolation gutter fails compilation. Crimson Moon continues to use schema 1.

The foundation releases the original encoded and decoded buffers as soon
as their pixels and digest have been consumed. See the [same-input timing
and identical-output comparison](BASELINE.md).

## Contract and results

Schema 2 records the source path, original and packed dimensions and hashes, frame grid and count, period, source cell size, shared alpha bounds and stored rectangle, and original stage box. Rectangles are `[x,y,width,height]`. Each packed frame is placed at the original top-left stage anchor plus the stored offset scaled by the original stage box divided by the original cell size. The packed stride uses the same scale. The existing frame scheduler still determines the ordinal.

The staging validator independently checks every cell's alpha bounds and cropped bytes against the source. It adds the packed PNG alongside the original and adapts only the staged scene script. The optional PNG is prepared under the existing scene request identity and timeout. An error, wrong dimensions or timeout uses the original sheet and original geometry. The adapter can prepare the packed sheet while Eclipse is selected in Static or Reduced Motion, although those modes leave the wind layers hidden.

| Eclipse hair | Production | Atlas |
| --- | ---: | ---: |
| Atlas dimensions | 1336×1194 | 1256×1074 |
| Cell dimensions | 167×199 | 157×179 |
| PNG bytes | 1,471,880 | 1,467,786 |
| Decoded RGBA estimate | 6,380,736 B | 5,395,776 B |

The **984,960-byte estimate** matches Observatory's target, a 15.4% reduction for the selected raster. The PNG itself is **4,094 bytes smaller**. The signed candidate is **13,470,059 bytes**, with both sheets available on disk. Its only payload differences are the staged scene script and the added packed PNG. Its SHA-256 is `ab17d7308077e0c85f39162d1e80d7aedf8f3bdbbc8d352242fbdbc62c253e0b`. The baseline and prior signed Forge pilot were verified, along with the immediate rollback signatures and hashes for all documented rollbacks.

All 48 frames reconstruct with identical alpha and visible RGBA. Ten desktop screenshot pairs cover ordinals 0, 7, 8, 47 and the wrap to 0 at 1080p and 720p. Differences are confined to the original hair box with a two-pixel allowance. The peak RGB-channel delta is **24/255** and the worst full-frame mean largest-channel delta is **0.015219/255**. Fractional CSS resampling accounts for desktop pixel differences. Launcher checks covered Light, Full, Static, Reduced Motion, switching out and back, and fallback after missing or wrong-sized assets. Actual TV memory, cadence and timing are still unmeasured.

## Reproduce

Run from the repository root with Pillow for staging and image comparison. Set the local Playwright and Chrome paths as described in the [desktop regression notes](../../docs/TROUBLESHOOTING.md#desktop-regression).

```sh
cargo fmt --manifest-path tools/kagami/Cargo.toml -- --check
cargo clippy --locked --manifest-path tools/kagami/Cargo.toml --all-targets -- -D warnings
cargo test --locked --manifest-path tools/kagami/Cargo.toml
cargo build --release --locked --manifest-path tools/kagami/Cargo.toml
python -B -m unittest tools.kagami.test_staging
python -B tools/build-eternal-assets.py --check

qa="$(mktemp -d /tmp/kagami-atlas.XXXXXX)"
tools/kagami/target/release/kagami compile --asset assets/cinematic/eclipse/hair.png --out-dir "$qa/bundle"
python -B deploy.py --stage-only "$qa/baseline"
python -B deploy.py --stage-only "$qa/pilot" --kagami-atlas "$qa/bundle"
mkdir "$qa/captures"
KAGAMI_BASELINE_DIR="$qa/baseline" KAGAMI_PILOT_DIR="$qa/pilot" \
  QA_DIR="$qa/captures" node tests/launcher.cjs --kagami-atlas
python -B tools/kagami/compare_atlas.py "$qa/captures"
node tests/launcher.cjs
python -B deploy.py --build-only --kagami-atlas "$qa/bundle"
```

## Security review

- A private endpoint was tracked in deployment defaults and setup examples. The current tree takes the target from private local configuration. Deployment validates SDK status without relaying SDK output, listing device identifiers, or exposing certificate paths. Count-only checks found endpoint references in reachable history. The earlier signing-material incident remains documented in [AGENTS.md](../../AGENTS.md). History and credentials stayed intact. Current source and selected signed payloads passed targeted address and credential-pattern checks. ZIP signature XML contains the SDK's required signature metadata.
- Bundle reads now use a held directory descriptor, refuse direct symlinks and special files, and cap reads. Duplicate JSON fields and invalid crop data fail closed. Staging requires a new directory outside the source trees and rejects linked production assets. Rust continues to use bounded PNG/JPEG decoding and exclusive output creation. Source paths and their parents still rely on a trusted, stable checkout. These checks do not provide isolation from concurrent modifications by the same user.
- Widget validation checks exact archive membership, declared expansion bounds, member types, encryption, CRCs, signatures and digests. Its embedded-certificate check verifies local integrity. Samsung's trust and install checks remain on-device. The original four Tizen privileges and sole weather origin are checked, including the packaged CSP. Weather remains opt-in. Native icons remain local, and KAGAMI adds no widget network traffic.
- The Rust lockfile adds no dependencies. A targeted RustSec review checked the image decoder crate names and applicable published ranges. Full lockfile and Python environment advisory scans remain open because Cargo Audit and a local advisory database were unavailable. Gitleaks, Trivy and OSV-Scanner were also unavailable. Pattern checks cover selected markers and are not proof of absence of private data or undisclosed vulnerabilities. [RustSec package index](https://rustsec.org/packages/) · [Image advisories](https://rustsec.org/packages/image.html)

## Physical validation and next phase

The [hardware runbook](HARDWARE.md#manual-baseline-and-ab) defines the Eclipse
paired trials, including controls for Light and Full, the wrap, re-entry, and
the stable restore. Physical results and texture residency remain pending.

Cloak inspection found alpha bounds `[11,1,224,119]` in a 257×120 cell. Alpha reaches the bottom edge, so the hair contract cannot provide the required original transparent gutter. Retain the existing cloak. After device review, prototype explicit edge isolation and verify the resulting loops and sampling before enabling cloak packing.
