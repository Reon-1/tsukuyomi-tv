# TSUKUYOMI · Shinobi Horizons R03

TSUKUYOMI is a sideloaded launcher for the 2017 Samsung UA50MU6100. It uses a
1920 × 1080 stage that scales with the screen and targets Tizen 3.0 and
Chromium M47. It keeps pins, settings, captions, artwork, and app integrations
local. Optional Home weather is the widget's only network feature. Version
1.15.1 finishes the Shinobi Horizons visual refresh with eight replacement
paintings and scene-specific atmosphere.

## Using the launcher

- **Home** shows pinned apps. Use Left/Right to select, OK to open, Down for
  pin options, and Up for Apps, Sources, and Settings. Move on Home saves on OK
  and cancels on Return.
- **Installed Apps** discovers eligible TV apps and lets you pin or unpin
  them. **Sources** previews supported HDMI inputs. Return closes the preview
  first and restores focus to the opening control.
- **Settings → Choose scene** opens the thumbnail picker. Choosing a theme
  switches to Manual. In Idle, the artwork and enabled readout remain visible.
  The first remote press wakes Home and restores focus.

## 24 scenes and 520 captions

| Collection | Scenes |
| --- | --- |
| Legacy | Eclipse, Deep Night, Konoha Woods, Amber Dusk, Classic Interactive |
| Eternal Cycle | Crimson Guardian, Violet Sovereign, Nine-Tailed Dawn, The Silent Copy, Crimson Moon, Legacy of the Sannin, The Fourth Light, Lunar Sanctuary, Rinnegan Reckoning |
| Shinobi Horizons | Roots of Peace, River of Resolve, Clouds of Thought, Sandbound Oath, Quiet Courage, Winter Mirrors, Paper Horizon, Fractured Sky, Scarlet Legacy, Rain Without End |

Adaptive uses 23 scenes and weights them by the TV's local time. Each stay
lasts 30–75 minutes, recent scenes are less likely to repeat, and changes wait
for eligible Home or Idle. Band boundaries apply at the next eligible choice.
Shuffle gives all candidates equal base weights. Manual includes Classic.
Saved settings retain their behavior across updates.

| Local band | Fixed Schedule scene |
| --- | --- |
| 06:00–11:59 | Konoha Woods |
| 12:00–17:59 | Amber Dusk |
| 18:00–21:59 | Eclipse |
| 22:00–05:59 | Deep Night |

Light is the default motion profile. Full adds effect density where supported.
Static and Reduced Motion suppress decorative motion in Eternal Cycle and
Shinobi Horizons. Captions follow the active scene and carry through Home and Idle.

## How TSUKUYOMI and KAGAMI fit together

The widget in `app/` uses classic ES5 scripts and the DOM, with a bounded
thumbnail window and one incoming scene preparation at a time. The Python
builder validates theme source manifests and produces the runtime registry and
deployment allowlist. KAGAMI is an offline Rust toolkit. Observatory inspects
image dimensions, references, duplicate files, and estimated texture costs.
Forge compiles optional experimental crops and frame atlases. The standard
build uses the validated production assets. [Architecture](docs/ARCHITECTURE.md) · [KAGAMI](tools/kagami/README.md)

The KAGAMI foundation branch adds private workspace setup, a reproducible
performance baseline and the plan for a one-theme Illusion slice.
[Baseline](tools/kagami/BASELINE.md) · [Illusion specification](tools/kagami/ILLUSION.md)

## Try the Blue Hour desktop demo

From a checkout with Python and Pillow installed, stage the offline demo in a
new temporary directory and open its `index.html` in Chromium.

```sh
python -m pip install -r requirements-dev.txt
demo_root="$(mktemp -d)"
python -B tools/stage-desktop-demo.py "$demo_root/blue-hour"
```

Use the arrow keys, Enter and Escape to explore Home, Settings and the scene
picker. Leave Home idle to see the caption layout. The demo has one original
scene, in-memory preferences, and a desktop browser entry point.
[Demo and TV build requirements](docs/INSTALL.md)

## Build and install locally

Use Python 3.11+, Node 22+ and a Chromium browser for host checks. KAGAMI uses
Rust 1.88+. TV signing and installation additionally require Tizen Studio,
OpenSSL and a locally configured Samsung signing profile. The source checkout
requires private artwork inputs for a full build.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements-dev.txt
python -B tools/import-local-art.py "$asset_checkout"
npm --prefix tests ci --ignore-scripts
npm --prefix tests exec -- playwright install chromium
npm --prefix tests run check:es5
npm --prefix tests test
python -B tools/build-eternal-assets.py --check
stage_root="$(mktemp -d)"
python -B deploy.py --stage-only "$stage_root/app"
```

Set `asset_checkout` to a private local copy containing the matching art and
generated derivatives. Set SDK and target values privately in `.env` before
signing. The installation guide covers build-only signing, SDB and the known
stable rollback. [Installation](docs/INSTALL.md) · [Troubleshooting](docs/TROUBLESHOOTING.md)

## Art, privacy and contribution

TSUKUYOMI is an independent fan project with AI-assisted development and art.
Keep the original paintings, sprites, app icons, preview captures, and signed
widgets private unless you hold redistribution rights. The source checkout
includes registries and contracts for the local artwork import. Home and Idle
preview captures stay with the private asset-bearing checkout. Eligible first-party code
is MIT-licensed. The four Horizon font subsets retain their OFL notices.
[License scope](LICENSE-SCOPE.md) [Provenance](docs/PUBLIC_RELEASE.md) · [Font notices](app/assets/eternal/fonts/SOURCE.txt)

Weather is off by default. When enabled, Open-Meteo receives the selected
city-center coordinates and the request IP. The launcher has no telemetry.
Keep SDB endpoints, signing material and device identifiers in private
settings. [Weather data licence](https://open-meteo.com/en/licence) · [Security reporting](SECURITY.md)

[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Release evidence and rollback](docs/PROJECT_STATE.md)
