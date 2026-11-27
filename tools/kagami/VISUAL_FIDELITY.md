# KAGAMI visual fidelity audit and roadmap

## Physical feedback

The operator reported that the Illusion candidate appeared to work normally
during initial use. Some themes had good wind and character animations.
Other themes appeared largely static. The Crimson Moon glow was **not
noticeably different during ordinary viewing**. The feedback did not identify
individual themes in the first two groups. Home, Idle, signature events and
each motion profile were not separately confirmed on the panel. No camera,
latency, RAM or sustained-operation measurements were collected.

The desktop comparison established a bounded pixel difference and stable
callback timing on the host. The TV feedback found no meaningful visual
gain from this bake. Keep the Illusion candidate experimental and defer
promotion. The SDK confirmed that the digest-pinned stable v1.15.1 widget
was reinstalled and launched. Visible Home and saved preferences after
restore have not been independently confirmed. [Physical runbook](HARDWARE.md#physical-session-status)

## Stable R03 implementation

The audit reads the signed-release registries and runtime paths, and reuses
the [R03 Observatory report](BASELINE.md#reproduce-on-the-host). The visibility
column gives a **qualitative expectation from the effect size, travel, opacity
and placement**. The previous desktop runs establish scene layout and
renderer behavior. Ordinary-viewing visibility was not assessed per theme
on the TV. Crimson Moon's candidate observation is labeled separately.

The focused check matched the checked-out registries, scene code and CSS
against the signed stable widget. It checked 24 audit rows against the saved
Observatory estimates and confirmed the generated instance counts, event
durations and runtime texture membership. Host desktop tests were reused.

The four cinematic scenes use pre-baked hair sheets and a frame scheduler.
They animate the aura and near mist in Light. Full adds a second mist
instance from the same texture. The gaze plates move toward focus on
non-Idle Home with tracking enabled. They center on Idle, and the hair
loops continue. There is no registered blink or occasional signature event
in the five legacy scenes.

Each of the other 19 scenes has a flat character wallpaper and empty eye
registration. Its continuous roles are static RGBA textures animated through
transform and opacity on the atmosphere layer. The character slot is unused
by these registrations. Full generally increases instances of the same
textures, so active texture estimates can match Light while draw work grows.
River of Resolve uses the same instances in both. Continuous motion can run
on visible Home, Idle and internal menus with Ambient On. Signature events
use one pooled node on eligible Home, including Idle. The scheduler waits
randomly 4–10 minutes, requires at least 12 seconds of quiet, and dismisses
an active event on input. These events can easily go unseen on a short visit.

Static and Reduced Motion disable scene loops, signature events and gaze
tracking. The four cinematic scenes keep their stationary aura with
Ambient On and show their wallpaper's painted eyes. Classic keeps centered
eye plates. The other 19 show their wallpaper. Reduced Motion also disables
interface motion. Intro, exit, hide and native handoff suspend atmosphere.

### Legacy and cinematic themes

Estimated costs are MiB of decoded scene RGBA for **Static / Light / Full**,
including one eligible event. The final number is the modeled **outgoing Full
plus incoming preparation** estimate, with outgoing events stopped. The
footprint excludes shared UI, decoder buffers, browser cache retention, GPU
and compositor allocations. None of these figures measures TV RAM.

| Theme | Character assets and motion | Environment in Light → Full | Unused or archival animation inputs | Ordinary-viewing expectation and opportunity | Active / preparation MiB |
| --- | --- | --- | --- | --- | --- |
| Classic Interactive | Two packed eye plates. Irises track Home focus in both moving profiles. No scheduled loop. | No atmosphere loop in either profile. | Legacy blink, open/close and stylized eye frame sets exist outside the runtime. Their registration against this wallpaper is unverified. | Gaze is a small cue during D-pad use. Idle has centered eyes. Review existing blink frames against the aperture before proposing an authored blink. | 8.12 / 8.12 / 8.12 · 16.12 |
| Eclipse | Two eye plates, 48-frame hair over 3.26 s in both profiles, plus 50-frame cloak over 4.17 s in Full. | Breathing aura and drifting mist → second mist. No leaf layer. | Source wind sheets feed the derivatives. Historical hair and cloak edge lighting, eye halo and leaves are outside the current renderer. | Hair and Full cloak supply motion on the silhouette. Use as the character-motion reference and evaluate the existing packed hair experiment. | 8.39 / 14.68 / 20.56 · 28.68 |
| Deep Night | One eye plate, 48-frame hair over 3.43 s in both profiles. | Aura and mist → second mist. No leaves. | Source cloak is truncated and has no registered runtime slot. Older leaves and edge-light variants are outside the current renderer. | Look for hair against the dark palette. First review the hair crop and contrast. A new cloak would need a verified source replacement. | 8.18 / 12.85 / 12.85 · 20.98 |
| Konoha Woods | One eye plate, 48-frame hair over 3.69 s in both profiles. | Aura, mist, 2 drifting leaves → second mist and 3 leaves. | Source cloak sheet exists without a runtime slot. Historical edge-light and eye-halo rasters are outside the current renderer. | Hair and crossing leaves provide distinct cues. Prototype a registered cloak patch from the archive only if a bounded crop matches the painting. | 8.16 / 13.98 / 13.98 · 22.10 |
| Amber Dusk | Two eye plates, 48-frame hair over 3.47 s in both profiles. | Aura, mist, 2 leaves and 5 CSS rain streaks → second mist, 5 leaves and 8 streaks. | Source cloak sheet exists without a runtime slot. Historical edge-light and eye-halo rasters are outside the current renderer. | Hair, rain and leaves cue wind at different scales. Prioritize coherent wind direction and readable rain before another character layer. | 8.24 / 12.74 / 12.74 · 20.86 |

For the four cinematic themes the build inputs and historical alternatives
include `themes/<scene>/`, `themes/legacy/motion/` and the older
`app/assets/living/<scene>/` variants. The archival sheets can exceed the
axis limit or disagree with their declared grid. The packaged cinematic
derivatives are the implementation evidence. Classic still uses the
`app/assets/living/eclipse/` wallpaper. Archive-only files are potential
inputs and should remain preserved.

### Eternal Cycle and Shinobi Horizons

All rows have a still character, with neither a runtime character animation
asset nor a scheduled character event. The **Light → Full** column lists
continuous environment roles and instance counts when they differ. The event
column gives the single-play duration. An em dash in unused inputs means
the focused R03 inventory found no extra animation artwork under that
theme's source pack. Runtime effect rasters remain available for future
bakes and placement changes.

| Theme | Continuous atmosphere, Light → Full | Occasional signature | Unused animation inputs | Ordinary-viewing expectation and opportunity | Active / preparation MiB |
| --- | --- | --- | --- | --- | --- |
| Crimson Guardian | Aura pulse, drifting embers 3 → 5 | energy ring (3.1 s) | — | Embers are the clearest cue. Give the existing aura a narrower, directional sweep near a silhouette edge. | 7.91 / 8.88 / 8.88 · 16.61 |
| Violet Sovereign | Drifting aura fog, dust drift 2 → 4 | lightning (3.55 s), aura (4.1 s) | — | Slow vapor and small dust can recede. Reuse the lightning mask for a localized lit edge with a verified receiving matte. | 7.91 / 8.75 / 8.75 · 16.60 |
| Nine-Tailed Dawn | Halo pulse, ember drift 3 → 5, passing trail | halo (3.95 s) | — | The broad passing trail should read ahead of the halo. Align it with the ember flow before adding layers. | 7.91 / 8.73 / 8.73 · 16.85 |
| The Silent Copy | Drifting mist, tumbling leaves 2 → 4 | wisp (4.1 s) | — | Crossing leaves are easier to notice than mist. Try a nearer leaf trajectory using the existing sprite. | 7.91 / 8.47 / 8.47 · 16.35 |
| Crimson Moon | Halo pulse, dust drift 2 → 4 | moon halo (4.95 s) | — | Slow halo and tiny dust offer weak cues. On TV the candidate glow was indistinguishable in ordinary viewing. A readable pass across a cloud edge needs a separate matte. | 7.91 / 8.48 / 8.48 · 16.60 |
| Legacy of the Sannin | Drifting ink, tumbling leaves 2 → 4, dust drift 2 → 3 | ink (5.75 s) | — | Tumbling leaves should read before low-opacity ink. Let the existing ink move through a defined lower-plane path. | 7.91 / 8.33 / 8.33 · 16.45 |
| The Fourth Light | Passing trail, spark twinkle 2 → 4, tumbling leaves 2 → 3 | trail (3.66 s) | — | The long trail and brighter spark offer strong spatial cues. Use their existing textures to make the sweep direction coherent. | 7.91 / 8.23 / 8.23 · 16.35 |
| Lunar Sanctuary | Reflection shimmer, firefly twinkle 2 → 4, tumbling petals 2 → 3 | shimmer (5.3 s) | — | Lower-stage shimmer and fireflies may be missed while using the dock. Align the existing reflection with the visible water boundary. | 7.91 / 8.10 / 8.10 · 16.23 |
| Rinnegan Reckoning | Drifting mist, falling rain 5 → 8 | ring (4.55 s) | — | The fast rain has the strongest continuous cue. Use it as a reference for rain direction and contrast on dark art. | 7.91 / 8.76 / 8.76 · 16.34 |
| Roots of Peace | Canopy-ray pulse, tumbling maples 3 → 5 | seed glow (5.5 s) | — | Maple movement offers the clearest cue. Use existing leaves to lead into the slow canopy light rather than adding more instances. | 7.91 / 8.23 / 8.23 · 16.32 |
| River of Resolve | Drifting river mist, shimmering water sheen | water arc (5.1 s) | — | The paired mist and sheen are low in the frame and slow. Test a localized moving water highlight using the existing sheen. | 7.91 / 8.66 / 8.66 · 16.53 |
| Clouds of Thought | Drifting cloud wisp, grass-seed drift 2 → 4 | long shadow (6.5 s) | — | A low-opacity cloud and small grass seeds can read as mostly still. Use a more legible cloud pass and keep the caption side clear. | 7.91 / 8.22 / 8.22 · 16.23 |
| Sandbound Oath | Passing sand ribbon, drifting grains 4 → 7 | dune crest (5.4 s) | — | The long sand ribbon should lead the motion. Tune grain travel to match its direction and keep a clear foreground silhouette. | 7.91 / 8.45 / 8.45 · 16.32 |
| Quiet Courage | Tumbling petals 2 → 5, drifting moon haze | lantern glow (7.5 s) | — | Petals read sooner than faint moon haze. Use existing petal variation to mark a near pass. Separated hair would enable character motion. | 7.91 / 8.66 / 8.66 · 16.53 |
| Winter Mirrors | Drifting snowfall 4 → 8, drifting river mist | ice sheen (9 s) | — | Snowfall is the main cue. Vary nearer fall speed with the existing snow sprite before considering an ice surface mask. | 7.91 / 8.66 / 8.66 · 16.53 |
| Paper Horizon | Tumbling paper 2 → 5, drifting rain haze | paper flash (9 s) | — | Paper drift is the main cue. Move an existing sheet across a longer path and preserve the text-safe area. | 7.91 / 8.66 / 8.66 · 16.53 |
| Fractured Sky | Drifting vortex smoke, drifting rift fragments 2 → 4 | red ember (8 s) | — | Fragments should read before slow, faint smoke. Use the existing smoke in a more localized rift-edge pass. | 7.91 / 8.66 / 8.66 · 16.53 |
| Scarlet Legacy | Drifting haze, drifting embers 3 → 6 | aura pass (8 s) | — | Small embers are the faster cue. A localized haze or edge-light pass could separate the dark figure from the sky. | 7.91 / 8.66 / 8.66 · 16.53 |
| Rain Without End | Falling city rain 3 → 6, drifting harbor mist | water sheen (9 s) | Source-only `city_haze.png` (256²) and `window_glow.png` (96²). | Thin, fast rain should read sooner than faint harbor mist. Review the existing window glow for reflected light and keep the rain profile sparse. | 7.91 / 8.66 / 8.66 · 16.53 |

## Prioritized roadmap

1. **Use ordinary viewing as the visual gate.** Keep the current stable
   release as the control. Choose a focal effect that the operator can
   describe without looking for it during routine Home and Idle use.
   Compare with the same TV picture mode, distance, settings and input
   sequence. Use Eclipse as a character-motion reference and Rain Without
   End as an atmosphere candidate. Record separate subjective observations
   and paired camera results. The existing [hardware procedure](HARDWARE.md#approved-install-and-restore)
   covers latency, pacing, and the 45-minute run. The Crimson Moon bake
   stays an offline processing result until a stronger visual treatment is
   justified.
2. **Prioritize character movement using existing wind assets.** Begin with
   the proven Eclipse hair atlas crop and the current frame scheduler.
   Validate registration, frame order and the seam at loop wrap. Confirm
   whether fallback adds a decoded URL before claiming a memory saving.
   Explore a bounded Konoha or Amber cloak patch only after checking the
   archived sheet and alignment. Classic's archival blink frames are a
   smaller experiment if they register against its existing aperture.
   A new character loop in the 19 flat scenes requires an aligned
   character or feature matte, a clean backing plate beneath the moving
   edge, and separated hair, cloth or eye artwork. A flat wallpaper and
   atmosphere sprite cannot supply the missing pixels.
3. **Improve atmosphere with the existing rasters.** Choose one dominant
   movement pattern. Test a more readable path and contrast for Rain
   Without End's existing rain, then use its source-only window glow if
   the image registers to the painted lights. Reuse leaves, mist and
   particles for drift and parallax cues within their existing roles.
   Use Atlas frame baking only where silhouette, occlusion or brightness
   actually changes frame to frame. Keep ordinary translation and opacity
   on the existing transform path. Use Forge's alpha gutter rules and
   the Illusion fixed-point pipeline where filtering is required.
4. **Use dynamic light where it visibly changes the scene.** Compose light
   into a static opaque wallpaper only when the source and comparison
   justify it. Consider one registered light pass over water, cloud or a
   character edge with a clear bright/dim change. An existing effect
   raster can supply an emitter. Correctly lighting a figure or occluding
   the light requires an authored receiving matte or separated foreground
   plate. Preserve the still pose in Static and Reduced Motion. Use a
   deterministic cropped layer or a small uniform atlas. Keep the
   signature event on the quiet-time scheduler and avoid raising its
   frequency to compensate for subtle continuous motion.
5. **Prototype one foreground plane after the flat work passes.** Use a
   separated foreground matte and a clean backing image with confirmed
   overscan. Establish the stage anchor, maximum translation and required
   edge coverage offline. A smoke or rain plane can reuse an existing
   matte, but actual character/environment depth needs new separated
   source artwork and filled occluded areas. Begin with one bounded
   foreground transform in Light. Review edge seams, caption contrast,
   focus and transition residency before considering more layers.

Maintain the 2,048 px texture-axis cap and the 15 MiB Light, 21 MiB Full
and 29 MiB preparation gates. Eclipse Full already approaches both its
active and preparation gates. Preserve Light as the default, first-press
Idle wake, Reduced Motion, the base scene fallback, and the local
1920 × 1080 ES5/Tizen renderer. Treat encoded bytes, modeled decoded
residency, detached panel timing, and visual judgment as separate review
criteria. Prefer one approved comparison at a time and retain the signed
stable restore.
