# Install and verify locally

Use a Linux host with Python 3.11 or newer (including venv and pip), Node.js 22 or newer with npm, and stable Rust 1.88 or newer for the tools you need. The shipped widget runs ES5 on the TV. Rust is optional for the Python widget build.

## Offline desktop demo

Install the pinned development dependencies in a venv. Use a Chromium-based
desktop browser and stage the demo in a new directory outside the checkout.

```sh
demo_root="$(mktemp -d)"
python -B tools/stage-desktop-demo.py "$demo_root/blue-hour"
```

Open the generated `index.html` and use arrows, Enter and Escape. The script
copies the launcher into a desktop stage, generates one CC0 moonlit landscape
and a thumbnail, and seeds in-memory preferences. The desktop stage has no
Tizen manifest or network connections. It covers Home, Settings, the scene
picker and Idle. The full catalog, native launches, HDMI and weather require
the production setup.

## Import local artwork

The public source checkout omits unverified artwork and app icons. Use a
private asset-bearing checkout matching this release or a verified snapshot
of it. The importer accepts a directory, validates the inventory by path and
SHA-256, and imports only the expected artwork. It leaves existing matching
files in place. An unexpected digest, link or conflicting destination aborts
the import. Keep the imported files out of Git and public widget packages.

```sh
python -B tools/import-local-art.py "$asset_checkout"
```

Use `--check` to verify all source files without copying. The optional
`TSUKUYOMI_ART_ROOT` sets the default source. Import only into a disposable
working copy when an in-place generator needs the full inputs. For production
staging from the clean public checkout, pass `--artwork-root "$asset_checkout"`.
Staging reads missing allowlisted images by hash and copies them directly to
the unsigned output directory.

The inventory covers 579 exact v1.15.1 artwork files and derivatives, including the Smart Hub
icon required for a compatible update. Owners with different art must review
registration, rendering and rights before creating a separate build. The ES5
and targeted publication checks can run before art is imported.

## Host checks

From the checkout root, use an isolated Python environment and the pinned host
dependency versions. Choose a Python version for which all pinned packages have
wheels for your platform. The npm lockfile controls desktop test dependencies.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements-dev.txt
npm --prefix tests ci --ignore-scripts
npm --prefix tests exec -- playwright install chromium
npm --prefix tests run check:es5
npm --prefix tests test
python -B tools/build-eternal-assets.py --check
python -B -m unittest tools.kagami.test_hardware tools.kagami.test_staging
cargo fmt --manifest-path tools/kagami/Cargo.toml --check
cargo clippy --locked --manifest-path tools/kagami/Cargo.toml --all-targets -- -D warnings
cargo test --locked --manifest-path tools/kagami/Cargo.toml
npm --prefix tests test -- --scene-layouts
```

For an existing Chrome or Chromium, export `CHROME` as its executable path.
Set `TSUKUYOMI_TEST_ROOT` for the full desktop suite and `KAGAMI_ROOT` for the
Rust artwork tests to the matching private checkout or verified snapshot.
The asset generator check runs inside that snapshot.
Playwright may need OS libraries on a new host. The asset check verifies
the generated Eternal outputs from an asset-bearing checkout. The signed
artifact verifier requires the maintainer’s ignored historical files.

The [Illusion workflow](../tools/kagami/README.md#bake-and-stage-crimson-moon-illusion)
adds the Crimson Moon experiment to an unsigned stage with
`--stage-only --kagami-illusion BUNDLE`. Use the ordinary staging command for
the v1.15.1 baseline and keep both output trees private.

## Stage, sign and install

Copy `.env.example` to ignored `.env`, fill in values privately, and load it
from a trusted local shell. Configure the SDK root and a signing profile
created for your own authorized Samsung TV. The repo-local SDK fallback is
`.tools/tizen-studio`. For a public checkout nested inside an existing private
workspace, reuse its SDK, installed profile, SDB client, and archive root.
Use absolute paths for `TSUKUYOMI_TIZEN_SDK`, `TSUKUYOMI_SDB`,
`TSUKUYOMI_ART_ROOT`, and `KAGAMI_ARTIFACT_ROOT`. Before recording
the target, verify `git check-ignore --quiet -- .env` and confirm
`git ls-files -- .env` returns no entries. Create the file under
`umask 077` and keep the profile secrets in the SDK's private store.

Obtain the SDK and certificate components from Samsung
or Tizen and install OpenSSL for signature checks. `--sdb` or
`TSUKUYOMI_SDB` can select a separate SDB executable. Use `--build-dir` or
`TSUKUYOMI_BUILD_DIR` to place signed builds in a private output directory.

```sh
. ./.env
stage_root="$(mktemp -d)"
python -B deploy.py --stage-only "$stage_root/app"
python -B deploy.py --build-only
```

Staging uses the production allowlist and requires neither credentials nor a TV.
The build-only command signs a new local widget. Stage and build commands finish
on the host. Signatures and ZIP metadata can vary with SDK and signing profile,
so compare the extracted application payload for reproducibility.

For a separately authorized install, set `TSUKUYOMI_TV_TARGET` privately, verify the
widget and preserve the previous signed copy. Run `python -B deploy.py --install-widget "$widget"`
with the approved widget path. Use the [rollback procedure](TROUBLESHOOTING.md#signing-and-recovery)
for the verified v1.15.1, v1.15.0 or v1.14.0 package. Use a private terminal for direct SDK diagnostics.
