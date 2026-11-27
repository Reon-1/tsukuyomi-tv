# TSUKUYOMI architecture and asset integration

## Repository layout

| Path | Contents |
| --- | --- |
| `app/` | Tizen widget, scripts, CSS, and generated assets. The allowlist in `deploy.py` determines the packaged subset. |
| `themes/<theme-id>/` | Nine Eternal Cycle packs, ten Shinobi Horizons packs, and four registered Cinematic Living Themes directories. |
| `themes/legacy/` | Shared artwork, registration inputs, original manifests, and the [v1.9 preview](../themes/legacy/preview.html). |
| `tools/` and `tests/` | Offline asset builders and desktop regression suite. |
| `docs/` | Architecture, [project state](PROJECT_STATE.md), and [troubleshooting](TROUBLESHOOTING.md). |

The offline [desktop demo](INSTALL.md#offline-desktop-demo) stages a separate
copy of the launcher and an original one-scene registry. Its output has no
effect on production registry generation, signing or the deployment allowlist.

## Runtime and registry

`app/config.xml` starts `app/index.html` as a fullscreen `tv-samsung` widget.
Classic scripts load the Tizen bridge, pins, icons, generated legacy and
Eternal Cycle art, palettes, weather, portrait and effect modules, scheduler,
scene owner, and finally the remote controller. `remote.js` wires controls,
scales the fixed stage, shows Home, applies saved settings, starts discovery,
and conditionally runs the intro. The scene owner loads artwork asynchronously.

`scene.js` joins `TsukuyomiSceneArt` from `scene-art.js` with the legacy and
Eternal Cycle records in `TsukuyomiEternalArt` from `eternal-art.js`.
Legacy saved keys are `normal` for Eclipse, `night` for Deep Night, `forest` for
Konoha Woods, `dusk` for Amber Dusk, and `classic` for Classic Interactive.
The 19 Eternal Cycle and Shinobi Horizons IDs match source directories under `themes/`.
Legacy records retain separate registered artwork and caption sets. Eternal
Cycle records carry wallpaper,
thumbnail, palette, typography, captions, idle shade, transition, rotation
weights, and normalized effects. New paintings use zero registered eyes.

The scene owner prepares one incoming wallpaper and its required eye textures
with a bounded load timeout. A request identity guards the commit. Automatic
requests cancel when Home becomes ineligible. Optional missing cinematic eye
layers leave the corresponding painting visible. A failed candidate leaves
an existing scene in place, with a legacy fallback used at startup when needed.
The tinted curtain transitions the backdrop without creating a second animated
scene or changing focus. `scene-content.js` emits ordinary palette CSS scoped
to the stage's `data-theme`. All panels share the active palette.

## Artwork pipeline

| Input | Builder | Production outputs |
| --- | --- | --- |
| `themes/theme_manifest.json`, its sibling theme directories, and registered art under `themes/legacy/` | `python -B tools/build-theme-assets.py` with Pillow and NumPy | `app/assets/cinematic/`, `app/scene-art.js`, and the weather sprite |
| Eternal Cycle and Shinobi Horizons packs under `themes/` and selected legacy derivatives in `app/` | `python -B tools/build-eternal-assets.py` with Pillow | `app/assets/eternal/` scene art and picker thumbnails, `app/eternal-art.js`, `app/eternal-assets.json` |
| Approved static Noto inputs | `python -B tools/build-eternal-fonts.py <static-font-directory>` with FontTools | Four local WOFF 1.0 faces under `app/assets/eternal/fonts/` |

The Eternal Cycle importer validates manifests and local references, exact
1920 × 1080 baseline RGB JPEGs, 320 × 180 JPEG thumbnails, caption uniqueness,
palette contrast, effect geometry and travel, and texture and concurrency
budgets. It copies new wallpaper and thumbnail bytes intact. The creative
source specifications are inputs. The Eternal Cycle `DESIGN` table retains
its reviewed corrections. The Shinobi builder uses the manifest's effect IDs,
texture paths, geometry, counts, focal point and idle shade, with
`SHINOBI_DESIGN` supplying the local font identity and targeted registration
overrides. R03 aligns the effects to specific scene features. Signature
events use the existing 4–10 minute timing and quiet window across themes.
The registry reuses the Light/Full sprite pool and supplies the picker label.
It corrects mismatches including
Violet Sovereign's supplied crimson aura, Lunar Sanctuary's reflection alignment,
and the bright Sannin palette. `--check` compares generated output without
writing. Keep original ZIPs, source atlases, masters, and preview exports out
of the production widget.

Manifest paths resolve relative to the manifest directory. The older
`themes/legacy/asset-manifest.json` also points to portrait references in
`app/`. The packaged paths in the generated Eternal Cycle registry and the
deployment allowlist are relative to `app/`. Regenerate legacy outputs first
when changing inputs shared with Eternal Cycle.

The legacy importer checks painting hashes because the art is pixel-registered.
Do fresh registration before replacing a painting. Eclipse and Amber Dusk
track two eyes. Deep Night and Konoha Woods track the near eye and keep the
painted far eye. Classic uses the original v1.7 boxes `1368,338,143,73` and
`1630,342,117,70`. Baked eyelids clip moving irises. The original v1.9 atlas grids
and anchors are reference inputs. Eclipse and Deep Night atlas headers show
6 × 3 grids, Woods and Dusk use 4 × 3, and the Deep Night source cloak PNG is
truncated. Generated small wind patches replace those source motion sheets.

Compose on the fixed stage. Keep the left caption and Home UI zones calm and
review the less shaded Idle view. Keep key portrait details on the right and
check crops, feathers, loops, skin, and headband at 1080p and 720p. Legacy scene
texture estimates are 12.74–14.68 MiB in Light, with Eclipse reaching 20.56 MiB
in Full. Eternal Cycle scenes estimate 8.10–8.88 MiB each. These estimates use
four bytes per texture pixel and exclude browser caches and compositor surfaces.

### Optional KAGAMI staging

Observatory and Forge take an explicit asset-bearing root independent of the
public tools checkout. Deployment can source missing, hash-checked allowlisted
images from that root directly into an unsigned stage. Keep benchmark and
staging output in ignored or private directories. [Workspace setup](INSTALL.md#import-local-artwork)

The unsigned Crimson Moon Illusion stage adds a cropped RGBA glow and haze
texture and classic generated data. The stage-only adapter uses the existing
scene request and deadline to check the optional texture’s dimensions.
The atmosphere pool substitutes one continuous halo after a successful
commit. Its signature event still uses the original PNG. Static and Reduced
Motion use the original opaque wallpaper, and failed requests keep the
baseline halo. The default stage copies the unmodified production files.
[Illusion contract and desktop results](../tools/kagami/ILLUSION.md)

The production build continues to stage the generated production files. The
build-only Eclipse experiment adds a validated packed hair texture and a
staged ES5 adapter. The adapter prepares the optional texture using the
existing scene request and draws the original sheet if preparation fails.
It uses the same frame clock and ordinal, with scale and offset derived from
the original stage frame box. Bundles and compiler code stay on the build host.
See the [atlas contract and tests](../tools/kagami/ATLAS.md).

Hardware comparisons use the existing signed widgets. Host-only tools verify
artifacts and summarize frame-index measurements. An optional one-shot sampler
runs only in an attached Inspector console. See the
[measurement methods and budgets](../tools/kagami/HARDWARE.md).

### Adding an Eternal Cycle theme

1. Use an existing pack under `themes/` as a template. Give the new pack a
   unique lowercase ID with underscores and use it for both the directory and
   `manifest.json`. Include the 1920 × 1080 wallpaper, 320 × 180 thumbnail,
   effect textures, 20 unique English captions with the opener first, art notes,
   credits, and font directions. Keep references relative to the pack.
2. Register the ID in the appropriate builder table. Eternal Cycle registers
   production geometry in `DESIGN`. Shinobi Horizons reads it from the manifest
   and applies reviewed per-effect overrides in `SHINOBI_DESIGN`. Choose an
   existing font identity and use the manifest for palette and rotation weights.
3. Run `python -B tools/build-eternal-assets.py` followed by the same command
   with `--check`. Review the generated registry, asset list, and budget
   report. Preserve the source pack and generated outputs in the private
   asset-bearing checkout. Review redistribution rights before publishing art.
4. Update release theme and caption totals in the regression suite and docs as
   applicable. Verify the picker, scheduling, captions, and Home and Idle at
   1080p and 720p. Run the [desktop regression and build checks](TROUBLESHOOTING.md).

## Animation, scheduling, and typography

- `scene.js` uses one elapsed-time wind timeout, wakes at the next frame
  boundary, and skips late frames. Legacy CSS handles rim light, mist, foliage,
  and Dusk rain. Full adds the Eclipse cloak edge and density where defined.
  `portrait-eyes.js` mounts registered apertures and moves the irises.
- `eternal-effects.js` reuses a bounded DOM sprite pool with transform/opacity
  keyframes and one randomized 4–10 minute signature-event scheduler. Events
  require quiet Home. Atmosphere continues through internal menus and stops on
  hide/suspend, intro/exit, and native handoff. Static and Reduced Motion
  suppress decorative motion. The move draft keeps Home visible and pauses
  automatic switching, signature events, and the idle timeout.
- `scene-content.js` supplies the fixed schedule in TV local time. `rotation.js`
  selects from 23 cinematic candidates. Adaptive applies time-band weights.
  Zero-weight scenes are skipped when positive alternatives exist. A local band
  change applies at the next eligible decision. Shuffle assigns equal base weights. Both exclude the current scene, penalize
  the last three, and choose 30–75 minute dwell periods. The scene owner uses an
  eight-second input quiet period for Adaptive and Shuffle, a shared minute wake,
  and foreground/idle reevaluation. Rotation decisions use monotonic elapsed time
  where available. Validated wall timestamps support restart and missed deadlines
  while suspended. Failed candidates are temporarily skipped.
- Caption time advances only on visible Home and Idle, with 52 and 36 seconds
  of stable reading respectively. Each scene keeps a shuffled deck for the
  session, with the authored opener first and the last five reads protected
  across refills. The entrance style is drawn independently. Soft reveals rise
  five stage pixels, and the staggered style delays the natural second line by
  400 ms. The exit fade is 600 ms. Switching between Home and Idle retains the
  line and provides at least 20 seconds of stable reading. Static and Reduced
  Motion use 240 ms opacity fades.
- `eternal.css` applies local Horizon Serif, Serif Italic, Sans, and Light faces
  to theme-specific display, clock, and caption roles. They are Latin and
  punctuation subsets of static Noto, with system fallbacks and local OFL notices
  in `app/assets/eternal/fonts/`. The five legacy scenes keep their system font
  stacks. Functional navigation uses Arial/system sans. Preserve fixed readout
  geometry, tabular clock digits, and two-line caption fit with either face.

## Navigation and persistence

`remote.js` owns the view trail, selected index, actual DOM focus, scrolling,
key suppression, and home/idle lifecycle. Return restores the opening button.
Installed Apps remembers the selected key and loads only visible icons plus
a buffer. The picker loads bounded static thumbnails. Home is a pinned-only
dock. `home-apps.js` owns ordered keys, consumer-app metadata for cached pins,
first discovery baseline, and manual removals. Its existing neighbor swap
operates on draft order during a Home move. Discovery results wait until the
draft ends, so they cannot mutate or persist a preview. OK commits, Return
discards, and suspension discards. Selection follows the moved app key.

| Storage key | Data |
| --- | --- |
| `tsukuyomi.preferences.v1` | Rollback-compatible preferences. The old wallpaper boolean, legacy keys, and Manual/Automatic semantics are still read. |
| `tsukuyomi.eternal.preferences.v1` | New scene and rotation mode, anchored to the legacy values to avoid applying stale choices after rollback changes. |
| `tsukuyomi.eternal.rotation.v1` | Last committed automatic scene, start/deadline timestamps, and recent history. |
| `tsukuyomi.home-apps.v1` | Committed pins, cached pinned metadata, known keys, manual removals, and discovery baseline. |
| `tsukuyomi.weather.v1` | One validated cached city reading. |
| `tsukuyomi.youtube.v132` | Local launch trace summarized in About. |

## Tizen apps and weather

`tv.js` filters hidden, diagnostic, companion, and self entries from both
discovery and launch. YouTube uses stock ID `9Ur5IzDKqV.TizenYouTube` even when
discovery omits it. Send default app control immediately on explicit OK.
Unsupported control uses the direct fallback. `UnknownError` or an acknowledged
default request without foreground handoff can arm a direct attempt on the
next OK. Netflix prefers `org.tizen.netflix-app` and excludes the low-memory
companion. Sources uses the native HDMI preview window and Return closes it
first. `app-icons.js` resolves native paths with letter fallbacks. The exact
Spotify launcher ID `rJeHak5zRg.Spotify` uses the bundled green mark on both
views. `rJeHak5zRg.SpotifyService` is filtered out.

`weather.js` uses one bounded XHR to `https://api.open-meteo.com`, driven by the
scene owner's Home minute wake. It aborts on hide or departure from Home. The
clock is independent. Keep the 7-second timeout, 45-minute refresh/retry and
Cached threshold, 75-minute expiry, and attribution in the readout and About.
Desktop and device verification are tracked in [project state](PROJECT_STATE.md).

## Public distribution boundary

The package allowlist keeps host tools, SDK files, signed backups, and local
configuration out of the widget. Asset-containing builds currently use the
maintainer’s original and generated art. The MIT grant covers eligible first-party code. The fonts and
other materials follow the [license scope](../LICENSE-SCOPE.md). See the [asset and history review](PUBLIC_RELEASE.md).

## Future maintenance

- `remote.js` coordinates input, view state, focus, and lifecycle. If a future
  feature changes several of those responsibilities, first add coverage for
  their interactions, then consider moving focus restoration behind the
  existing view-navigation interface.
- Review which older files in `app/` are still used by offline tools before
  relocating them. Use the package allowlist and preview dependencies to
  distinguish runtime art from reproducibility inputs.
- Optionally evaluate Rust for offline asset verification if profiling shows
  that the current checks are a bottleneck.
