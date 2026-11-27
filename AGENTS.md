# TSUKUYOMI engineering rules

## Standing requirements

- Treat security, privacy, stability, performance and visual fidelity as release requirements. Keep tooling local-first with no telemetry, external services or unnecessary network permissions. Preserve the existing opt-in weather exception.
- Maintain documentation and focused tests alongside implementation. Record reproducible commands, results and limitations. Label resource estimates, desktop observations and physical device measurements separately.
- Preserve stable releases, original assets and rollback artifacts. Keep credentials, network addresses, per-device identifiers, certificates, tokens and personal information out of tracked files and shared logs. Keep target endpoints in private local environment settings.

## Target and invariants

- Production is the local Tizen Web widget in `app/`. Target Samsung UA50MU6100 (2017), firmware T-KTMUABC-1410.1, Tizen 3.0, Chromium M47.
- Use classic scripts and ES5. Keep the vanilla DOM and 1920 × 1080 stage, uniformly scaled to the viewport. Use stage pixels for artwork, focus, and clipping. Avoid CSS custom properties, Grid, flex gap, animated filters, new runtime dependencies, and oversized textures. Keep texture axes at or below 2048 px. Light is the default and Full requires device review.
- Preserve widget ID `https://example.org/tv/remote-check`, application ID `h3R7p2N8vQ.RemoteCheck`, package `h3R7p2N8vQ`, `tv-samsung` profile, the Smart Hub icon bytes, and the installed `itachi` signing profile. Preserve legacy preference and pin storage compatibility.
- Keep DOM focus aligned with selection and visible in clipped lists. Return restores the opener and closes an active HDMI preview first. OK/Return are discrete presses until keyup. Held arrows repeat except the key that woke Idle. The first wake press only restores Home. Leave system keys to Tizen.
- Scope asynchronous callbacks to their requests. Keep external launch serialized until failure, timeout, or foreground handoff. Preserve immediate YouTube dispatch on OK and the Netflix front-door app-control path. Exclude hidden apps, the launcher itself, diagnostic entries, and paired services. See the [integration notes](docs/ARCHITECTURE.md#tizen-apps-and-weather).
- Keep atmosphere active in internal menus and suspend it while hidden or during intro, exit, and native handoff. Keep clock, captions, weather, idle, and automatic scene changes scoped to their existing eligible states. A Home move uses draft order, saves only on OK, and discards on Return or suspend.
- The widget's only network origin is `https://api.open-meteo.com`, in both widget access and CSP `connect-src`. Weather stays opt-in with existing cache, cadence, and attribution. All themes, fonts, and app branding are local.

## Repository map

- `app/` holds the Tizen widget and generated runtime assets. Start at `app/index.html` for script order, `remote.js` for view, focus, settings, and lifecycle, `scene.js` for scene commits and timers, and `tv.js` for native integration.
- `themes/` holds the Eternal Cycle and Shinobi Horizons packs and registered legacy metadata. Restore artwork in a source-only checkout with the [local artwork importer](docs/INSTALL.md#import-local-artwork). See [adding a theme](docs/ARCHITECTURE.md#adding-an-eternal-cycle-theme).
- `tools/` holds the offline asset builders. `tests/launcher.cjs` drives production HTML with mocked Tizen APIs. `deploy.py` stages the production allowlist, signs, validates, installs, and launches.
- `docs/` holds [architecture](docs/ARCHITECTURE.md), [project state](docs/PROJECT_STATE.md), and [troubleshooting](docs/TROUBLESHOOTING.md).

## Validation and deployment

Run from the repository root. Rebuild generated assets only when their inputs change.

```sh
python -B tools/build-eternal-assets.py --check
npm --prefix tests run check:es5
npm --prefix tests test
python -B tools/check-public-tree.py
python -B deploy.py --build-only
python -B deploy.py --install-widget <signed-widget-path>
```

- Parse all production JS as ES5. Check widget XML, assets, exact archive membership, signatures, and package size. Preserve and hash the previous signed widget before an authorized install. Use the existing signed candidate if it already matches the approved source. See [testing, SDK recovery, and rollback commands](docs/TROUBLESHOOTING.md).
- Run the public tree check with `--public-source` on publication refs. Keep the private asset-bearing checkout and signed widgets outside those refs.
- Test rapid D-pad input, OK/Return, empty and overflowing docks, move confirm/cancel, discovery, app options, Sources, theme persistence, and repeated idle/resume. Review changed art at 1080p and 720p. SDK acknowledgements and desktop tests establish neither visible TV behavior nor frame pacing. See [current evidence and outstanding checks](docs/PROJECT_STATE.md).
- Keep signing profile files, certificates, passwords, keys, SDK files, and private backups out of version control and the widget. Signing material appeared in earlier Git history. Do not print or inspect secret material to diagnose routine build failures. Never push automatically or rewrite history. Install or launch on the TV only with explicit authorization.
