# TSUKUYOMI project state

## Public-source snapshot

This independent checkout starts from v1.15.1. Public development uses its
own `main` branch and local artwork stays outside the published tree. The
Blue Hour desktop demo provides a single redistributable scene. The signed
production widget and rollback evidence below remain private.

## v1.15.1 Shinobi Horizons R03

Eight paintings and thumbnails and 140 caption lines changed. The catalog
has 24 scenes and 520 captions. Manifest-based registration uses the existing
effect pool. Eighteen obsolete generated textures were removed after comparing
the allowlists and checking their verified rollback copies.

The ten Shinobi scenes account for 5,626,049 encoded artwork bytes. KAGAMI
v0.3.1 estimates 8.11–8.41 MiB during continuous effects, 8.22–8.66 MiB with one
signature event and 16.23–16.53 MiB while preparing an incoming scene. Light
and Full share these texture estimates for the ten scenes. Browser caches,
compositor surfaces and GPU costs are outside the model.

KAGAMI reported zero runtime errors. The eight edge-budget warnings refer to
archival hair and cloak sources for Amber Dusk, Deep Night, Eclipse and Konoha
Woods. Four grid mismatches refer to Deep Night and Eclipse source atlases.
The Deep Night source cloak is the unreadable legacy PNG. These source files
are outside the package; production uses registered derivatives. The Rust
tooling and production scheduler needed no changes.

The asset builder, Python, Rust, ES5 and Chromium checks use the commands
below. Desktop visual review uses Home and Idle captures at both supported
sizes. Actual television acceptance and frame pacing require physical review.
The signed v1.15.1 candidate has 162 payload entries and is 17,644,419 bytes.
The public-source artwork import reproduces all 162 files byte for byte.
The desktop suite captured 96 Home and Idle views for this revision. The
verified v1.15.0 widget is the immediate rollback, with v1.14.0 retained.
The SDK acknowledged installation and launch. The maintainer confirmed the
artwork, navigation, theme selection, captions and Idle display on the TV.
RAM usage and frame pacing remain unmeasured.

## v1.15.0 baseline evidence

Shinobi Horizons adds ten scenes, 200 captions, and 50 runtime images. All
24 scenes and 520 captions passed desktop checks. Chromium captured 96 Home
and Idle layouts across 720p and 1080p. The pack contains two painted portrait
crops and eight simpler scenic studies. Physical readability, motion and
performance remain open.

The ten additions account for 3,377,978 encoded artwork bytes. KAGAMI reports
no runtime errors, eight source size warnings, four legacy grid mismatches and
one pre-existing unreadable legacy source PNG. Its new-scene estimates are
8.20–8.48 MiB for continuous effects and 8.23–8.76 MiB with one event, in both
Light and Full. While preparing another scene the estimate rises to
16.32–16.60 MiB. These estimates exclude compositor, cache and GPU costs.
Full still needs physical review.

```sh
python -B tools/build-eternal-assets.py --check
npm --prefix tests run check:es5
npm --prefix tests test
npm --prefix tests test -- --scene-layouts
python -B -m unittest discover -s tests
python -B -m unittest tools.kagami.test_hardware tools.kagami.test_staging
cargo fmt --manifest-path tools/kagami/Cargo.toml --check
cargo clippy --locked --manifest-path tools/kagami/Cargo.toml --all-targets -- -D warnings
cargo test --locked --manifest-path tools/kagami/Cargo.toml
```

The signed candidate is 14,769,806 bytes. All 162 payload files matched the
working source byte for byte. Both widget signatures and the approved
v1.14.0 rollback were verified. Tizen acknowledged installation and launch
over the existing identity on the UA50MU6100. The production SDB log interface
closed without app-specific startup output. Visible startup, remote behavior
and frame pacing still require an on-screen check.

## v1.14.0 stable release and evidence

The approved stable rollback is **v1.14.0 Eternal Cycle**. Tizen acknowledged installation
over the existing identity and launch on the Samsung UA50MU6100 running firmware
T-KTMUABC-1410.1. The `itachi`-signed widget passed identity, signature, ZIP, and
byte-for-byte checks against all 112 production files.

The full launcher suite, focused caption checks, Eternal Cycle asset check,
and Acorn ES5 checks passed. Desktop Home and Idle caption checks covered all
14 scenes at 1080p and 720p. Captures are under `.tools/v1.14-caption-qa/`.
Physical caption readability and frame pacing remain open.

## KAGAMI v0.4 Illusion

The Crimson Moon slice is available through unsigned local staging. The
candidate substitutes a single 334 × 334 glow and haze texture in the
continuous halo slot for Light and Full. Static, Reduced Motion, and the
signature event keep their baseline behavior. The original wallpaper and halo
remain in the stage for the base scene and fallback.

The incremental texture estimate is 446,224 bytes of decoded RGBA. The
global modeled preparation peak is 30,300,976 bytes. These are resource
estimates. The [Illusion evidence and QA commands](../tools/kagami/ILLUSION.md)
cover paired desktop captures and host timing. The operator reported normal
initial candidate use and no noticeable glow difference in ordinary TV
viewing. No camera, latency, RAM or sustained-operation measurements were
collected. The SDK confirmed stable v1.15.1 restoration and launch. The
immediate v1.15.0 rollback remains verified. Defer promotion of the Illusion
glow. [Physical record](../tools/kagami/HARDWARE.md#physical-session-status) ·
[24-theme audit and roadmap](../tools/kagami/VISUAL_FIDELITY.md)

## KAGAMI hardware validation

The foundation branch reverified the existing v1.15.1 archive and immediate
v1.15.0 rollback locally. See the [foundation baseline](../tools/kagami/BASELINE.md)
for host processing, texture estimates and desktop timing. Physical TV
timing and memory remain open. [Illusion implementation specification](../tools/kagami/ILLUSION.md)

The stable release, both experimental widgets and all eight documented
rollback archives passed local verification. SDB reported the target online.
The installed application was left in place. Physical startup, frame pacing,
input latency, scene transitions, sustained operation and texture residency
remain unmeasured. See the [hardware runbook](../tools/kagami/HARDWARE.md).

## v1.13.0 baseline

The v1.13.0 Final Home Usability refinement consolidated source artwork
under `themes/`. Generated production assets live under `app/`.
Signed releases and SDK files are local. See the
[asset pipeline](ARCHITECTURE.md#artwork-pipeline) and
[engineering rules](../AGENTS.md).

- The focused Home usability checks and full Playwright suite passed,
  including move/cancel/save, overflow and focus, persistence, discovery,
  Spotify, Idle, all 14 scenes, scheduler, weather, and Tizen mocks.
- All 12 production scripts passed Acorn ES5 parsing. Desktop Home and
  move-mode captures were reviewed under `.tools/home-usability-qa/`.
  The preceding visual pass captured Home, Idle, Settings, picker, and
  Installed Apps under `.tools/ui-refinement-qa/`.
- The deployed v1.13.0 release was visually accepted on the TV. The earlier
  v1.6 YouTube cold-start and Netflix launches were physically confirmed at
  the time.
- Desktop TLS 1.2/CORS behavior and mocked weather were checked. Device trust
  for the Open-Meteo connection remains unverified.

## Repository layout verification

The refactor's build-only candidate matched all 112 application payload entries
in the signed v1.13.0 release. All 200 files under `app/` matched the pre-refactor
SHA-256 inventory. Eternal Cycle's `--check`, a scratch rebuild of the legacy
scene assets, ES5 parsing, and the full desktop regression suite passed.

## Signed artifacts

Paths are relative to the repository root and stored outside Git.

| Build | Widget path | SHA-256 |
| --- | --- | --- |
| Current v1.14.0 Eternal Cycle, 12,004,771 bytes (11.45 MiB) | `.tools/release-tsukuyomi-1.14.0/TSUKUYOMI.wgt` | `75699391a3f686ea0ab057d59417e17cd56d29cbfbb6166c7c47ec9f43b94f9f` |
| R03 candidate (v1.15.1) | `.tools/release-tsukuyomi-1.15.1/TSUKUYOMI.wgt` | `bf5698d2207daa232f59080c16d13fbd65c85f0c5529ef55d7a3a5a6e2b21fdd` |
| Shinobi immediate rollback (v1.15.0) | `.tools/release-tsukuyomi-1.15.0/TSUKUYOMI.wgt` | `0a568a97f38c7a75d16f85f566c2bbc8739481b88da26058d9c225f2db320434` |
| Immediate rollback, v1.13.0 final Home usability | `.tools/release-tsukuyomi-1.13.0-home-usability/TSUKUYOMI.wgt` | `30f8578347e99f7611609dbc182be00a07db9442491f538a44acda6a71033076` |
| v1.13.0 UI refinement | `.tools/rollback-tsukuyomi-1.13.0-ui-refinement/TSUKUYOMI.wgt` | `b1b8dc1a9524bec45b58b3ad4fc5cb5c32cd635b651b54a8a61d7f258dcc0857` |
| Original v1.13.0 Eternal Cycle | `.tools/rollback-tsukuyomi-1.13.0-pre-refinement/TSUKUYOMI.wgt` | `8f0af1f5d9475f44e135fdfc5831d65390c7838afc4377f4f66796b7e97dbf7b` |
| v1.12.2 Living Horizon | `.tools/rollback-tsukuyomi-1.12.2/TSUKUYOMI.wgt` | `62720dd8155368999e3bbea8899d25cc4dccd7613d86f756cc224f79d2e758a3` |
| v1.12.1 | `.tools/rollback-tsukuyomi-1.12.1/TSUKUYOMI.wgt` | `74875a94387ead7fc8820236e200bdb24ccdd936332b9ff6ecf5ee69bed5cde0` |
| v1.12.0 | `.tools/rollback-tsukuyomi-1.12.0/TSUKUYOMI.wgt` | `2432b411df7a30acfbe8ed4742b1beef788de8f7957ac44e479a4ac169d8bee4` |
| v1.12.0 pre-final | `.tools/rollback-tsukuyomi-1.12.0-pre-final/TSUKUYOMI.wgt` | `842c5000a6c520fcefd41835919eb81b63f83c56fd560f745124a871a5aae244` |
| v1.10.0 | `.tools/rollback-tsukuyomi-1.10.0/TSUKUYOMI.wgt` | `fb272aa6c4a7b796e21d4dc134ed6b2d2367ebbaed5eb4eb57e8d4b3be1fdb09` |

Earlier snapshots are also retained under `.tools/rollback-tsukuyomi-*/`.
Use the [rollback workflow](TROUBLESHOOTING.md#signing-and-recovery).

## Remaining physical checks

- Confirm Home after cold launch and resume, saved pins and preferences,
  rapid D-pad response, held OK, and Return focus restoration.
- Open a Home pin's options. Move left and right in an overflowing dock,
  cancel one draft, save another, and confirm restart persistence. Check
  normal OK-to-launch and the green Spotify mark in both app surfaces.
- Review bright and dark themes at couch distance. Check clock, font
  fallback and caption contrast in Home and Idle, first-press wake,
  Settings motion continuity, Static and Reduced Motion, and Light/Full
  frame pacing.
- Observe YouTube and Netflix entering the foreground, Return, native HDMI
  preview and closure, and real HTTPS weather if enabled. Observe Adaptive
  or Shuffle deferral while using the UI and while moving pins.

## Proposed v1.13.1 investigation

**Future work.** The proposed investigation has not been implemented.
Current code disables widget background support and handles visibility,
page hide/show, application handoff, and launcher Idle. Firmware startup,
resume, and power policy require device observation.

- Establish a repeatable baseline for cold power-on, opening from Smart Hub,
  standby/wake, and returning from a native app or input. Record the source
  or app displayed, time to usable Home, visibility events available to the
  widget, focus restoration, and whether the previous process resumed or a
  new launch occurred.
- Check which startup, resume, auto-power, and screen-protection behaviors are
  exposed by this model and firmware. Distinguish TV policy from the launcher
  Idle timer. Keep tests observational until a specific change is authorized.
- Use the installed v1.13.0 and adjacent rollback as comparison points.
  Consider a minimal launcher change only after identifying a reproducible
  issue and validating the supported Tizen 3.0 behavior. The investigation
  makes no promise of auto-start, background operation, or standby control.
