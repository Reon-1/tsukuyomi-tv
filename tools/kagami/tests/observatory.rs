use image::{Rgba, RgbaImage};
use kagami::{inspect, Budgets};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};

struct Fixture(PathBuf);

impl Fixture {
    fn new() -> Self {
        static COUNTER: AtomicUsize = AtomicUsize::new(0);
        let base = std::env::temp_dir();
        loop {
            let root = base.join(format!(
                "kagami-tests-{}-{}",
                std::process::id(),
                COUNTER.fetch_add(1, Ordering::Relaxed)
            ));
            match fs::create_dir(&root) {
                Ok(()) => {
                    fs::create_dir_all(root.join("app/assets")).unwrap();
                    fs::create_dir(root.join("themes")).unwrap();
                    return Self(root);
                }
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
                Err(e) => panic!("cannot create fixture: {e}"),
            }
        }
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn artwork_root() -> PathBuf {
    std::env::var_os("KAGAMI_ROOT")
        .filter(|path| !path.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| Path::new(env!("CARGO_MANIFEST_DIR")).join("../.."))
}

#[test]
fn image_metadata_duplicates_and_transparent_bounds() {
    let fixture = Fixture::new();
    let a = fixture.0.join("app/assets/a.png");
    let mut sprite = RgbaImage::new(8, 8);
    sprite.put_pixel(2, 3, Rgba([255, 0, 0, 1]));
    sprite.put_pixel(4, 4, Rgba([255, 0, 0, 255]));
    sprite.save(&a).unwrap();
    fs::copy(&a, fixture.0.join("themes/copy.png")).unwrap();
    RgbaImage::new(2, 2)
        .save(fixture.0.join("app/assets/blank.png"))
        .unwrap();
    image::RgbImage::new(5, 6)
        .save(fixture.0.join("app/assets/photo.jpg"))
        .unwrap();
    let report = inspect(&fixture.0, Budgets::default()).unwrap();
    let asset = &report.assets["app/assets/a.png"];
    assert_eq!(asset.file_bytes, a.metadata().unwrap().len());
    let texture = asset.image.as_ref().unwrap();
    assert_eq!(
        (
            texture.format,
            texture.width,
            texture.height,
            texture.rgba_bytes
        ),
        ("png", 8, 8, 256)
    );
    let alpha = texture.alpha.as_ref().unwrap();
    assert_eq!(alpha.bounds, Some([2, 3, 3, 2]));
    assert_eq!(alpha.nonzero_pixels, 2);
    assert_eq!(alpha.crop_savings_rgba_bytes, 232);
    let blank = report.assets["app/assets/blank.png"]
        .image
        .as_ref()
        .unwrap();
    assert_eq!(blank.alpha.as_ref().unwrap().bounds, None);
    let jpeg = report.assets["app/assets/photo.jpg"]
        .image
        .as_ref()
        .unwrap();
    assert_eq!((jpeg.format, jpeg.rgba_bytes), ("jpeg", 120));
    assert!(jpeg.alpha.is_none());
    assert_eq!(report.duplicates.len(), 1);
    assert_eq!(report.duplicates[0].extra_file_bytes, asset.file_bytes);
    assert_eq!(
        report.duplicates[0].paths,
        ["app/assets/a.png", "themes/copy.png"]
    );
}

#[test]
fn preserves_low_nonzero_alpha_and_rejects_oversized_metadata() {
    let fixture = Fixture::new();
    let mut pixels = image::ImageBuffer::<image::Rgba<u16>, _>::new(4, 4);
    pixels.put_pixel(2, 1, Rgba([0, 0, 0, 1]));
    pixels.save(fixture.0.join("app/assets/alpha.png")).unwrap();
    fs::File::create(fixture.0.join("app/oversized.js"))
        .unwrap()
        .set_len(4 * 1024 * 1024 + 1)
        .unwrap();
    let report = inspect(&fixture.0, Budgets::default()).unwrap();
    let alpha = report.assets["app/assets/alpha.png"]
        .image
        .as_ref()
        .unwrap()
        .alpha
        .as_ref()
        .unwrap();
    assert_eq!(alpha.bounds, Some([2, 1, 1, 1]));
    assert_eq!(alpha.nonzero_pixels, 1);
    assert!(report
        .issues
        .iter()
        .any(|issue| issue.path == "app/oversized.js" && issue.code == "read_failed"));
}

#[test]
fn invalid_files_missing_references_and_budgets_have_structured_diagnostics() {
    let fixture = Fixture::new();
    fs::write(
        fixture.0.join("app/index.html"),
        r#"<img src="assets/missing.png"><img src="assets/big.png"><img src="../../outside.png">"#,
    )
    .unwrap();
    fs::write(fixture.0.join("app/assets/invalid.png"), b"corrupt").unwrap();
    fs::write(fixture.0.join("app/assets/unsupported.webp"), b"fake").unwrap();
    RgbaImage::new(8, 3)
        .save(fixture.0.join("app/assets/big.png"))
        .unwrap();
    let budgets = Budgets {
        max_texture_edge: 4,
        ..Budgets::default()
    };
    let report = inspect(&fixture.0, budgets).unwrap();
    for (path, code) in [
        ("app/assets/missing.png", "missing_reference"),
        ("app/assets/invalid.png", "invalid_image"),
        ("app/assets/unsupported.webp", "invalid_image"),
        ("app/assets/big.png", "texture_budget"),
        ("app/index.html", "manifest_consistency"),
    ] {
        assert!(
            report
                .issues
                .iter()
                .any(|i| i.path == path && i.code == code),
            "{path}: {code}"
        );
    }
    assert!(report.errors() > 0);
}

#[cfg(unix)]
#[test]
fn inventory_does_not_follow_symlinks() {
    let fixture = Fixture::new();
    std::os::unix::fs::symlink("/etc/passwd", fixture.0.join("app/assets/link.png")).unwrap();
    let report = inspect(&fixture.0, Budgets::default()).unwrap();
    assert!(!report.assets.contains_key("app/assets/link.png"));
    assert!(report
        .issues
        .iter()
        .any(|issue| issue.code == "skipped_special_file"));
}

#[test]
fn actual_repository_has_all_themes_and_expected_scene_costs() {
    let root = artwork_root();
    let report = inspect(&root, Budgets::default()).unwrap();
    assert_eq!(report.errors(), 0, "{:?}", report.issues);
    assert_eq!(report.themes.len(), 24);
    let eclipse = report.themes.iter().find(|t| t.id == "eclipse").unwrap();
    assert_eq!(eclipse.saved_key, "normal");
    assert_eq!(
        eclipse.full.continuous_rgba_bytes - eclipse.light.continuous_rgba_bytes,
        1285 * 1200 * 4
    );
    let crimson = report
        .themes
        .iter()
        .find(|t| t.id == "crimson_moon")
        .unwrap();
    assert_eq!(crimson.prepared_rgba_bytes, 1920 * 1080 * 4);
    assert_eq!(
        crimson.light.continuous_rgba_bytes,
        crimson.light.peak_with_one_event_rgba_bytes
    );
    let wind = &report.assets["app/assets/cinematic/eclipse/hair.png"]
        .image
        .as_ref()
        .unwrap()
        .atlases[0];
    assert_eq!(wind.grid, [8, 6]);
    assert_eq!(wind.nonempty_cells, Some(48));
    let classic = &report.assets["app/assets/cinematic/classic/eye-0.png"]
        .image
        .as_ref()
        .unwrap()
        .atlases[0];
    assert_eq!(classic.nonempty_cells, Some(2));
    assert_eq!(classic.cell_alpha_bounds.as_ref().unwrap()[0], None);
    assert!(classic.tight_cell_rgba_bytes.unwrap() < 429 * 73 * 4);
    assert!(report
        .issues
        .iter()
        .any(|i| i.path == "themes/deep_night/cloak-atlas.png" && i.code == "invalid_image"));

    let result = Command::new(env!("CARGO_BIN_EXE_kagami"))
        .args(["validate", "--json", "--max-scene-mib", "8", "--root"])
        .arg(&root)
        .output()
        .unwrap();
    assert_eq!(result.status.code(), Some(1));
    let json: serde_json::Value = serde_json::from_slice(&result.stdout).unwrap();
    assert!(json["issues"]
        .as_array()
        .unwrap()
        .iter()
        .any(|issue| issue["code"] == "scene_budget"));
}

#[test]
fn cli_json_is_deterministic_and_read_only() {
    let fixture = Fixture::new();
    let path = fixture.0.join("app/assets/test.png");
    RgbaImage::new(2, 2).save(&path).unwrap();
    let bytes = fs::read(&path).unwrap();
    let run = |verb| {
        Command::new(env!("CARGO_BIN_EXE_kagami"))
            .args([verb, "--json", "--root"])
            .arg(&fixture.0)
            .output()
            .unwrap()
    };
    let scan = run("scan");
    let analyze = run("analyze");
    assert!(scan.status.success() && analyze.status.success());
    assert_eq!(scan.stdout, analyze.stdout);
    assert_eq!(analyze.stdout, run("analyze").stdout);
    assert_eq!(fs::read(&path).unwrap(), bytes);
}

#[test]
fn forge_pilot_is_deterministic_and_reconstructs_visible_rgba() {
    let repo = artwork_root();
    let target = "assets/eternal/crimson_moon/moon_halo.png";
    let original_path = repo.join("app").join(target);
    let original_bytes = fs::read(&original_path).unwrap();
    let original = image::load_from_memory(&original_bytes)
        .unwrap()
        .into_rgba8();
    let fixture = Fixture::new();
    let run = |out: &Path, extra: &[&str]| {
        Command::new(env!("CARGO_BIN_EXE_kagami"))
            .args(["compile", "--json", "--root"])
            .arg(&repo)
            .args(["--asset", target, "--out-dir"])
            .arg(out)
            .args(extra)
            .output()
            .unwrap()
    };
    let a = fixture.0.join("a");
    let b = fixture.0.join("b");
    let dry = run(&a, &["--dry-run"]);
    assert!(dry.status.success() && !a.exists());
    let first = run(&a, &[]);
    let second = run(&b, &[]);
    assert!(first.status.success() && second.status.success());
    assert_eq!(dry.stdout, first.stdout);
    assert_eq!(first.stdout, second.stdout);
    assert_eq!(first.stdout, fs::read(a.join("manifest.json")).unwrap());
    assert_eq!(first.stdout, fs::read(b.join("manifest.json")).unwrap());

    let png = fs::read(a.join("texture.png")).unwrap();
    assert_eq!(png, fs::read(b.join("texture.png")).unwrap());
    let manifest: serde_json::Value = serde_json::from_slice(&first.stdout).unwrap();
    assert_eq!(manifest["original"]["size"], serde_json::json!([384, 384]));
    assert_eq!(
        manifest["alpha_bounds"],
        serde_json::json!([42, 42, 300, 300])
    );
    assert_eq!(
        manifest["stored_rect"],
        serde_json::json!([40, 40, 304, 304])
    );
    assert_eq!(manifest["anchor"], serde_json::json!([0.5, 0.5]));
    assert_eq!(manifest["rgba_bytes_saved"], 220_160);
    let cropped = image::load_from_memory(&png).unwrap().into_rgba8();
    assert_eq!(cropped.dimensions(), (304, 304));
    for (x, y, pixel) in cropped.enumerate_pixels() {
        assert_eq!(pixel, original.get_pixel(x + 40, y + 40));
        if !(2..302).contains(&x) || !(2..302).contains(&y) {
            assert_eq!(pixel[3], 0);
        }
    }
    let mut reconstructed = RgbaImage::new(384, 384);
    image::imageops::replace(&mut reconstructed, &cropped, 40, 40);
    for (before, after) in original.pixels().zip(reconstructed.pixels()) {
        assert_eq!(before[3], after[3]);
        if before[3] != 0 {
            assert_eq!(before, after);
        }
    }

    assert_eq!(run(&a, &[]).status.code(), Some(2));
    assert_eq!(png, fs::read(a.join("texture.png")).unwrap());
    let too_small = fixture.0.join("budget-fail");
    for flags in [["--max-scene-mib", "8"], ["--max-texture-edge", "303"]] {
        assert_eq!(run(&too_small, &flags).status.code(), Some(2));
        assert!(!too_small.exists());
    }
    assert_eq!(
        run(&repo.join("app/assets/forge-output"), &["--dry-run"])
            .status
            .code(),
        Some(2)
    );
    assert_eq!(original_bytes, fs::read(original_path).unwrap());
}

#[test]
fn forge_rejects_paths_without_an_enabled_effect_reference() {
    let repo = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let fixture = Fixture::new();
    let out = fixture.0.join("bundle");
    for path in [
        "../app/assets/eternal/crimson_moon/moon_halo.png",
        "assets/eternal/crimson_moon/not-referenced.png",
        "assets/cinematic/eclipse/hair.png",
    ] {
        assert!(
            kagami::forge::compile(&repo, path, &out, false, Budgets::default()).is_err(),
            "{path}"
        );
    }
    assert!(!out.exists());
}

#[test]
fn eclipse_atlas_round_trips_every_frame_with_isolation() {
    let repo = artwork_root();
    let original_path = repo.join("app").join(kagami::forge::ECLIPSE_HAIR);
    let original = image::open(&original_path).unwrap().into_rgba8();
    let fixture = Fixture::new();
    let compile = |name: &str, dry_run| {
        let out = fixture.0.join(name);
        let manifest =
            kagami::forge::compile_atlas(&repo, &out, dry_run, Budgets::default()).unwrap();
        (out, serde_json::to_vec(&manifest).unwrap())
    };
    let (a, ma) = compile("first", false);
    let (b, mb) = compile("second", false);
    let (dry, md) = compile("dry", true);
    assert!(!dry.exists());
    assert_eq!(ma, mb);
    assert_eq!(ma, md);
    let manifest: serde_json::Value = serde_json::from_slice(&ma).unwrap();
    assert_eq!(manifest["rgba_bytes_saved"], 984960);
    assert_eq!(manifest["period_ms"], 3260);
    assert_eq!(
        manifest["stored_rect"],
        serde_json::json!([6, 18, 157, 179])
    );
    let bytes = fs::read(a.join("texture.png")).unwrap();
    assert_eq!(bytes, fs::read(b.join("texture.png")).unwrap());
    let packed = image::load_from_memory(&bytes).unwrap().into_rgba8();
    assert_eq!(packed.dimensions(), (1256, 1074));
    for row in 0..6 {
        for col in 0..8 {
            let mut frame = RgbaImage::new(167, 199);
            for y in 0..179 {
                for x in 0..157 {
                    let pixel = *packed.get_pixel(col * 157 + x, row * 179 + y);
                    if !(2..155).contains(&x) || !(2..177).contains(&y) {
                        assert_eq!(pixel[3], 0);
                    }
                    frame.put_pixel(x + 6, y + 18, pixel);
                }
            }
            for (x, y, pixel) in frame.enumerate_pixels() {
                let before = original.get_pixel(col * 167 + x, row * 199 + y);
                assert_eq!(pixel[3], before[3]);
                if pixel[3] != 0 {
                    assert_eq!(pixel, before);
                }
            }
        }
    }
}

#[test]
fn eclipse_atlas_rejects_one_nonconforming_frame() {
    let repo = artwork_root();
    let fixture = Fixture::new();
    fs::copy(
        repo.join("app/scene-art.js"),
        fixture.0.join("app/scene-art.js"),
    )
    .unwrap();
    let source = fixture.0.join("app").join(kagami::forge::ECLIPSE_HAIR);
    fs::create_dir_all(source.parent().unwrap()).unwrap();
    let mut raster = image::open(repo.join("app").join(kagami::forge::ECLIPSE_HAIR))
        .unwrap()
        .into_rgba8();
    raster.put_pixel(0, 0, Rgba([0, 0, 0, 255]));
    raster.save(&source).unwrap();
    let output = fixture.0.join("compiled");
    let result = kagami::forge::compile_atlas(&fixture.0, &output, false, Budgets::default());
    assert!(result.err().unwrap().contains("identical nonempty"));
    assert!(!output.exists());
}

#[cfg(unix)]
#[test]
fn forge_refuses_symlinked_metadata_and_output_aliases() {
    use std::os::unix::fs::symlink;
    let repo = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .unwrap();
    let fixture = Fixture::new();
    symlink(
        repo.join("app/scene-art.js"),
        fixture.0.join("app/scene-art.js"),
    )
    .unwrap();
    let result = kagami::forge::compile_atlas(
        &fixture.0,
        &fixture.0.join("out"),
        false,
        Budgets::default(),
    );
    assert!(result.err().unwrap().contains("regular file"));
    symlink(repo.join("app"), fixture.0.join("alias")).unwrap();
    let result = kagami::forge::compile_atlas(
        &repo,
        &fixture.0.join("alias/new"),
        false,
        Budgets::default(),
    );
    assert!(result.err().unwrap().contains("outside app/"));
}
