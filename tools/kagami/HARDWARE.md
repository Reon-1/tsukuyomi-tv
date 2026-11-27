# Hardware validation · v0.3.1

## Evidence recorded

The installed baseline is now v1.15.1 R03. Verify that unsigned staging
and read-only archive checks use matching artwork and widget versions.
Set `KAGAMI_ARTIFACT_ROOT` or pass `--artifact-root` to the directory containing
the documented release subdirectories. The default is `.tools/` in the
public checkout. The following checks only the existing v1.15.1 release and
v1.15.0 rollback.

```sh
python -B -m tools.kagami.hardware verify --release
```

Use the installed R03 app for a detached baseline recording. At native TV
resolution, collect cold and warm startup, focus response, settled scene
switch, first Idle wake and visible animation holds using the camera
procedure below. Use a separate CSV for each release baseline. The historical
Forge/Atlas candidates below belong to the v1.14.0 comparison only.

SDB reported one matching Samsung TV online. This is a connectivity check. The installed app was left in place. No panel recording, physical remote timing, or usable on-device Inspector trace was available in this session, so physical startup, input, transitions, frame pacing, sustained operation, and decoded texture residency have no measured values.

The local verifier checked the stable payload byte for byte against `app/`, both pilot payload deltas, and all 11 signed files against their recorded hashes and signatures. The immediate rollback is part of the eight archived releases. The stable v1.14.0 widget is the restore target for the comparisons. [Stable and rollback inventory](../../docs/PROJECT_STATE.md#signed-artifacts)

| Build | Local file |
| --- | --- |
| Stable | `.tools/release-tsukuyomi-1.14.0/TSUKUYOMI.wgt` |
| Forge | `.tools/kagami-forge-2yr0w5yk/TSUKUYOMI-KAGAMI.wgt` |
| Atlas | `.tools/kagami-forge-wzj1bc8k/TSUKUYOMI-KAGAMI.wgt` |

```sh
python -B -m tools.kagami.hardware verify
python -B -m unittest tools.kagami.test_hardware tools.kagami.test_staging
```

## Supported measurements

- Samsung documents Web Inspector for physical TVs from 2015. Its supported workflow uses **Debug As > Tizen Web Application**, which installs and launches the project. The local Web CLI has run and install commands and no debug command. Verify the tabs on this firmware before collecting diagnostic numbers. Use Timeline for event, script, layout and paint timing, and Profiles for JavaScript CPU or heap if exposed. Inspector attaches after launch. A debugger reload measures reload, while a detached recording can capture Smart Hub startup. [Samsung Web Inspector setup](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/web-inspector.html) · [Inspector features](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/web-inspector/web-inspector-features.html)
- The TV Dynamic Analyzer and SDB system logs are unavailable through Samsung's supported workflows. JavaScript heap, CSS references, and resource entries leave browser image cache and GPU residency unresolved. Keep raw traces private. [Samsung TV testing FAQ](https://developer.samsung.com/smarttv/develop/faq/application-testing.html)
- With an approved debug session already attached, paste `inspector-sample.js` once into Console. It samples animation callback intervals for ten seconds, cancels on hide, and prints only aggregate timings, viewport, and predefined texture roles. Callback intervals are instrumented browser timings. Use a separate detached pass for visible frame pacing and latency. Exclude the snippet from the widget, and share only the one-shot output after reviewing it.

## Manual baseline and A/B

1. Use the **currently installed stable** app for the first baseline. In a private room, frame the remote buttons and the display together with a fixed 120/240 fps camera. Keep the original capture with constant frame cadence. Review the effective capture rate before converting frame indices and avoid using playback FPS from a slow-motion export. Keep picture mode, smoothing, pin order, weather, caption/clock settings, and input sequence fixed. Select Manual theme and record Light and Full in separate sets. Static is a control. Record the actual widget viewport if Inspector is available. Compare 1920×1080 and 1280×720 separately only when the TV supplies both. Existing 720p and 1080p desktop captures are fidelity references.
2. Run stable versus Forge in **Crimson Moon** and stable versus Atlas in **Eclipse**. Use the same starting scene and alternate build order across paired runs. For Eclipse, include re-entry from Deep Night, the frame row boundary, and the 47→0 wrap. Its 48 frames are authored over 3,260 ms, about 68 ms per hair frame. Ordinary holds at that authored rate are expected. For Crimson Moon, film the continuous halo and capture a natural signature event on quiet Home. Stop counting when the effect becomes too subtle to classify.
3. For each mode and viewport, record at least ten matched samples per metric. Count from visible button depression to first visible focus change for input, and from the scene selection press to settled Home with the expected wallpaper for transitions. Time cold and warm launches separately from Smart Hub selection to visible usable Home. Record the first wake press separately. For pacing, count camera frames from one discernible pose change to the next and note conspicuous stalls or gaps alongside those indices. Camera timings have frame quantization and human annotation uncertainty.
4. Run each variant for at least 45 minutes in the same scene mix. Record observations at the start, middle and end, including natural events, several theme round trips and Home/Idle cycles, and a final input run. Log slips in focus, visible stutters, seams, missing art, late transitions or failed wakes using run numbers and relative times. Keep footage and raw notes local.
5. Obtain separate approval before any pilot or debug install, including approval for restoring stable in the same session. Verify the exact artifact first. The supported Tizen Web CLI can install the verified pilot path over the existing identity in a private terminal. Use the existing stable install procedure to restore v1.14.0 immediately after the test unless the user explicitly accepts a candidate. Verify visible Home and saved preferences after restoration. Keep the older rollback available for recovery. [Deployment and rollback procedure](../../docs/TROUBLESHOOTING.md#signing-and-recovery)

After approval, set `candidate` to the verified pilot path from the table and
use the private local target. The package name and directory must refer to the
same verified file. Run the test from Smart Hub, then restore using the stable
package. The commands are intended for a private terminal.

```sh
sdk="${TSUKUYOMI_TIZEN_SDK:-.tools/tizen-studio}"
"$sdk/tools/ide/bin/tizen" install -s "$TSUKUYOMI_TV_TARGET" \
  --name "$(basename "$candidate")" -- "$(dirname "$candidate")"
# After the approved measurements
python -B deploy.py --restore-stable-widget .tools/release-tsukuyomi-1.14.0/TSUKUYOMI.wgt
```

Store a private CSV with this header. Trial numbers identify matched stable/pilot observations within each grouping. Use separate trial numbers for each hold sample. A blank dataset should produce no results.

```text
trial,build,scene,motion,viewport,metric,fps,start_frame,end_frame
```

Accepted values for `build` are `stable`, `forge`, and `atlas`. Use `crimson_moon` or `eclipse` for `scene`, `light`, `full`, `static`, or `reduced` for `motion`, and `1920x1080` or `1280x720` for `viewport`. Metrics are `cold_start`, `warm_start`, `input`, `idle_wake`, `transition_in`, `transition_out`, and `visible_hold`. A sample is `(end_frame - start_frame) × 1000 / fps` ms. The reducer reports counts, median and nearest-rank p95, grouped by scene, motion, viewport, metric and capture rate. It reports paired deltas only for matched trials. At ten observations, p95 is the maximum, so retain the individual samples for follow-up.

```sh
python -B -m tools.kagami.hardware summarize /path/to/private-samples.csv
```

## Texture coexistence and budgets

Forge carries one halo at the same URL in each build. The original dimensions and the crop are supplied by separate widgets, and both roles in Forge share the cropped URL. Atlas ships both sheets on disk. Its successful setup selects the packed hair URL on the one hair node. Failure selects the original. This establishes package and runtime selection behavior. It leaves decoded coexistence in the browser or GPU unverified. On a clean diagnostic start, record a Timeline/Network trace through Eclipse entry, exit and re-entry. Look for either or both texture loads and check the active role. File resources may be absent from Timeline or Resource Timing. Keep any warm runs that exercised fallback separate. Avoid loading the fallback just to inspect its size.

Keep **2,048 px** as the texture-axis ceiling and retain Light as default. Until physical results exist, use **15 MiB Light**, the existing **21 MiB active-scene gate**, and **29 MiB modeled preparation overlap** as review thresholds based on rounded stable maxima. The latter uses Observatory's approximately 28.68 MiB modeled overlap. Those thresholds are RGBA arithmetic. Preserve the existing scene and effect caps. Grant higher budgets or change the default only after reviewing paired visual checks, recorded latency, and sustained operation. Desktop comparisons and theoretical savings remain in the [Forge report](FORGE.md) and [Atlas report](ATLAS.md).

## Privacy and remaining checks

The SDK check reported only the count of matching devices. The artifact verifier prints digests and sizes. The CSV accepts enumerated labels and frame indices, and the Inspector sampler exports aggregates and fixed roles. Keep target endpoints, raw SDK output, profile details, footage, and traces private. Earlier commits exposed a private endpoint, as recorded in the [Atlas review](ATLAS.md#security-review). History and credentials were left intact. No suitable local secret or dependency scanners or offline advisory database were available. The remaining full scans still require approved tooling.
