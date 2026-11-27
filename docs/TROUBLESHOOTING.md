# Build, test, and deployment troubleshooting

Run commands from the repository root. The SDK and signed artifacts live in
the ignored `.tools/` directory. Restore those local artifacts from trusted
copies for a new checkout. Use the [local artwork importer](INSTALL.md#import-local-artwork)
for an asset-free source checkout.

## SDB and installation

Set `TSUKUYOMI_TV_TARGET` to the authorized SDB endpoint in a private local
environment. Use a private terminal for device lists and signing diagnostics.
The deploy command reports SDK status without echoing its raw output.


1. Source the ignored `.env` from the checkout root. Set
   `sdk="${TSUKUYOMI_TIZEN_SDK:-.tools/tizen-studio}"` and
   `sdb="${TSUKUYOMI_SDB:-$sdk/tools/sdb}"`. Use that exact SDB client
   for `"$sdb" devices` and `"$sdb" connect "$TSUKUYOMI_TV_TARGET"`.
   Expect the configured endpoint to report `device` and `UA50MU6100`
   before installing. If the TV address changes, update the ignored
   `.env` and recheck the model.
2. If direct SDB commands see the TV but the sandboxed deployment reports
   `fatal: server listener(26099) cannot bind`, `Server is not running`, or a
   serial error, retry the same deployment command with approved execution
   outside the sandbox. This fixed the observed launcher deployment failure.
   Keep the existing SDB server and TV settings in place.
3. Use `python -B deploy.py --install-widget <signed-widget-path>` for an
   approved current-version widget. It validates before transfer and requires
   explicit install and launch success messages. A platform `install completed`,
   `cmd_ret:0`, and `launched` establish SDK success. Inspect the TV to establish
   actual Home display, focus, motion, or foreground app handoff.

If routing and the target TCP port work but both clients fail to register the
TV, the connection is failing at SDB registration. Check the TV's Developer
Mode host setting against the computer actually running the SDB server.
A reachable port is not proof of the device model or authorization.

A read-only SDB `dlog -d` attempt on this device returned `closed` without
app-specific diagnostics. About shows the existing YouTube request trace.
For an accepted request without a visible handoff, check the TV and try the
next explicit OK. The launcher may arm its direct fallback. The historical
v1.6 RGB/text screen remains unidentified. The desktop mock diagnostic entry
only exercises filtering and the launch guard.

## Signing and recovery

- Use `python -B deploy.py --build-only`. It stages the allowlist under
  `.tools/remote-check-*/`, uses the installed SDK profile, validates the
  result locally, and prints the signed widget path. It requires OpenSSL.
- A sandboxed build that printed `Author password:` and exited was resolved
  by rerunning the standard build-only command with approved access to the
  existing signing environment. If the prompt persists in that environment,
  have the user check the installed profile privately. Keep signing paths,
  credentials, and certificate material out of shared logs and Git.
- Validation checks ZIP CRC and duplicate entries, exact allowlist membership,
  manifest identity/version/profile and network access, approved Smart Hub
  icon bytes, and both signature files and references. For a release, also
  compare every packaged production entry against the current `app/` bytes.
  The current final artifact and its hash are listed in [project state](PROJECT_STATE.md).
- Preserve and hash the immediately previous widget before installing.
  Roll back only with authorization. Choose its directory from the
  [rollback inventory](PROJECT_STATE.md#signed-artifacts) and verify its hash.
  Use `python -B deploy.py --restore-stable-widget "$stable_widget"` for
  the approved v1.15.1, v1.15.0 or v1.14.0 restore artifact. The command pins its SHA-256 and verifies
  signatures before transfer. Use the SDK CLI for other approved older packages.
  Install over the existing identity without uninstalling or resetting the TV.

```sh
"$sdk/tools/ide/bin/tizen" install -s "$TSUKUYOMI_TV_TARGET" --name TSUKUYOMI.wgt -- <rollback-directory>
"$sdk/tools/ide/bin/tizen" run -s "$TSUKUYOMI_TV_TARGET" -p h3R7p2N8vQ.RemoteCheck
```

## Desktop regression

The suite loads production HTML in Chromium with mocked Tizen, weather,
visibility, and clocks. Follow the [host setup](INSTALL.md#host-checks).
Run without screenshot capture for the release gate. Focused runs remain
available through the same command.

```sh
npm --prefix tests test
npm --prefix tests test -- --captions
npm --prefix tests test -- --home-usability
```

- Chrome exited in the sandbox with a Crashpad `setsockopt: Operation not
  permitted` error. An approved headless run outside the sandbox worked.
  Chrome also closed late in a screenshot-heavy run. A full run without
  `QA_DIR` passed, with representative captures produced separately.
- When advancing the mocked clock during a local image load, yield to the
  browser before advancing past the scene loader watchdog. Advancing through
  the watchdog in one step caused a misleading rotation failure. Wait for
  the intended CSS opacity or finish the finite CSS transition when taking a
  settled Idle capture. To test font failure on a file URL, the suite changes
  the stylesheet source to a missing local file, then restores it and checks
  readout geometry. This replaced unreliable protocol URL blocking.
- Run `npm --prefix tests run check:es5` to parse the widget scripts and Inspector sampler with Acorn.

## Asset ingestion

- Install the pinned host dependencies and verify Eternal Cycle output with
  `python -B tools/build-eternal-assets.py --check`.
- If the check fails, fix the manifest or asset input first. Run without
  `--check` only when regenerating approved outputs, then review the generated
  index, scene budgets, and visual placement. Keep the extracted source
  directories and generated outputs available. Keep downloaded source ZIPs
  and private files out of the widget.
- If a legacy wallpaper hash fails, recover the approved source or
  re-register the eye and wind geometry against the replacement before
  changing the hash. The original Deep Night cloak PNG is truncated and
  should stay outside the runtime. See the [asset pipeline](ARCHITECTURE.md#artwork-pipeline).
