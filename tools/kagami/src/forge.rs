//! Compile one effect texture or uniform wind atlas into a deterministic crop bundle.
use crate::{assets, project, scene, Budgets};
use image::{
    codecs::png::{CompressionType, FilterType, PngEncoder},
    DynamicImage, ExtendedColorType, ImageEncoder, ImageFormat,
};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

const GUTTER: u32 = 2;
pub const ECLIPSE_HAIR: &str = "assets/cinematic/eclipse/hair.png";

#[derive(Serialize)]
pub struct Raster {
    pub size: [u32; 2],
    pub file_bytes: usize,
    pub sha256: String,
}

impl Raster {
    fn new(size: [u32; 2], bytes: &[u8]) -> Self {
        Self {
            size,
            file_bytes: bytes.len(),
            sha256: assets::sha256(bytes),
        }
    }

    fn rgba_bytes(&self) -> u64 {
        u64::from(self.size[0]) * u64::from(self.size[1]) * 4
    }
}

#[derive(Serialize)]
pub struct Manifest {
    pub schema_version: u32,
    pub theme: String,
    pub source_path: String,
    pub output_file: &'static str,
    pub effect_ids: Vec<String>,
    pub original: Raster,
    pub output: Raster,
    pub alpha_bounds: [u32; 4],
    pub stored_rect: [u32; 4],
    pub gutter_px: u32,
    pub anchor: [f32; 2],
    pub placement: &'static str,
    pub rgba_bytes_saved: u64,
    pub light_peak_rgba_bytes: u64,
    pub full_peak_rgba_bytes: u64,
}

fn get(root: &Path, path: &str) -> Result<Vec<u8>, String> {
    assets::local_file(root, path)
        .and_then(|p| assets::read(&p))
        .map_err(|e| format!("{path}: {e}"))
}

pub(crate) fn output_path(root: &Path, output: &Path) -> Result<PathBuf, String> {
    let name = output
        .file_name()
        .ok_or("output needs a new directory name")?;
    let parent = output
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let parent = parent
        .canonicalize()
        .map_err(|e| format!("output parent {}: {e}", parent.display()))?;
    let output = parent.join(name);
    if ["app", "themes", ".git"]
        .iter()
        .any(|dir| output.starts_with(root.join(dir)))
    {
        return Err("output must be outside app/, themes/ and .git/".into());
    }
    match fs::symlink_metadata(&output) {
        Ok(_) => Err(format!("output already exists: {}", output.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(output),
        Err(e) => Err(format!("{}: {e}", output.display())),
    }
}

fn write_new(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let mut file = OpenOptions::new().write(true).create_new(true).open(path)?;
    file.write_all(bytes)
}

fn crop_png(bytes: &[u8], edge: u32) -> Result<(ManifestCrop, Vec<u8>), String> {
    let decoded = assets::decode(bytes, ImageFormat::Png, true)?;
    let DynamicImage::ImageRgba8(image) = &decoded else {
        return Err("expected an 8-bit RGBA PNG".to_owned());
    };
    let size = [image.width(), image.height()];
    let (alpha, _) = assets::alpha_and_atlases(&decoded, &[]);
    let alpha_bounds = alpha
        .and_then(|alpha| alpha.bounds)
        .ok_or("texture is entirely transparent")?;
    let [x, y, w, h] = alpha_bounds;
    let left = x.saturating_sub(GUTTER);
    let top = y.saturating_sub(GUTTER);
    let width = (x + w + GUTTER).min(size[0]) - left;
    let height = (y + h + GUTTER).min(size[1]) - top;
    if [width, height] == size {
        return Err(
            "there is no removable transparent border after retaining the gutter".to_owned(),
        );
    }
    if width.max(height) > edge {
        return Err("compiled crop exceeds the texture edge budget".into());
    }
    let pixels = image::imageops::crop_imm(image, left, top, width, height).to_image();
    let png = encode(&pixels)?;
    Ok((
        ManifestCrop {
            original_size: size,
            alpha_bounds,
            stored_rect: [left, top, width, height],
        },
        png,
    ))
}

struct ManifestCrop {
    original_size: [u32; 2],
    alpha_bounds: [u32; 4],
    stored_rect: [u32; 4],
}

/// Compile an enabled Eternal Cycle texture. Output is relative to the caller;
/// `asset` is a widget-relative reference from the generated Eternal registry.
pub fn compile(
    root: &Path,
    asset: &str,
    out_dir: &Path,
    dry_run: bool,
    budgets: Budgets,
) -> Result<Manifest, String> {
    let root = root.canonicalize().map_err(|e| e.to_string())?;
    let out_dir = output_path(&root, out_dir)?;
    let (id, theme, effect_ids) = project::forge_scene(&root, asset)?;
    let source = format!("app/{asset}");
    let original = get(&root, &source)?;
    let (crop, png) = crop_png(&original, budgets.max_texture_edge.min(2048))
        .map_err(|e| format!("{asset}: {e}"))?;
    let [_, _, w, h] = crop.stored_rect;
    let output = Raster::new([w, h], &png);

    let input = Raster::new(crop.original_size, &original);
    drop(original);
    let [light, full] = scene_costs(&root, &source, output.size, &id, &theme, budgets)?;
    let manifest = Manifest {
        schema_version: 1,
        theme: id,
        source_path: asset.to_owned(),
        output_file: "texture.png",
        effect_ids,
        rgba_bytes_saved: input.rgba_bytes() - output.rgba_bytes(),
        original: input,
        output,
        alpha_bounds: crop.alpha_bounds,
        stored_rect: crop.stored_rect,
        gutter_px: GUTTER,
        anchor: [0.5, 0.5],
        placement: "preserve-canvas",
        light_peak_rgba_bytes: light,
        full_peak_rgba_bytes: full,
    };

    if !dry_run {
        write_bundle(&out_dir, &manifest, &png)?;
    }
    Ok(manifest)
}

pub(crate) fn encode(pixels: &image::RgbaImage) -> Result<Vec<u8>, String> {
    let mut png = Vec::new();
    PngEncoder::new_with_quality(&mut png, CompressionType::Best, FilterType::Adaptive)
        .write_image(
            pixels.as_raw(),
            pixels.width(),
            pixels.height(),
            ExtendedColorType::Rgba8,
        )
        .map_err(|e| e.to_string())?;
    Ok(png)
}

pub(crate) fn write_bundle(
    out_dir: &Path,
    manifest: &impl Serialize,
    png: &[u8],
) -> Result<(), String> {
    let mut json = serde_json::to_vec_pretty(manifest).map_err(|e| e.to_string())?;
    json.push(b'\n');
    fs::create_dir(out_dir).map_err(|e| format!("{}: {e}", out_dir.display()))?;
    write_new(&out_dir.join("texture.png"), png)
        .and_then(|()| write_new(&out_dir.join("manifest.json"), &json))
        .map_err(|e| format!("{}: {e}", out_dir.display()))
}

fn scene_costs(
    root: &Path,
    source: &str,
    replacement_size: [u32; 2],
    id: &str,
    theme: &project::Theme,
    budgets: Budgets,
) -> Result<[u64; 2], String> {
    // Reuse Observatory's active-texture model, substituting only this raster.
    let mut inventory = BTreeMap::new();
    let paths: BTreeSet<_> = theme
        .prepared
        .iter()
        .chain(&theme.full.continuous)
        .chain(&theme.full.events)
        .collect();
    for path in paths {
        let size = if path == source {
            replacement_size
        } else {
            let bytes = get(root, path)?;
            let (decoded, _) = assets::decode_texture(path, &bytes)
                .map_err(|e| format!("{path}: {e}"))?
                .ok_or_else(|| format!("{path}: expected a texture"))?;
            [decoded.width(), decoded.height()]
        };
        let [width, height] = size;
        if width.max(height) > budgets.max_texture_edge.min(2048)
            || (theme.prepared.contains(path) && path.ends_with(".jpg") && size != [1920, 1080])
        {
            return Err(format!(
                "{path}: invalid scene dimensions or texture edge budget exceeded"
            ));
        }
        inventory.insert(path.as_str(), u64::from(width) * u64::from(height) * 4);
    }
    let rgba = |path: &str| inventory.get(path).copied().unwrap_or(0);
    let light = scene(rgba, &theme.prepared, &theme.light, 0).peak_with_one_event_rgba_bytes;
    let full = scene(rgba, &theme.prepared, &theme.full, 0).peak_with_one_event_rgba_bytes;
    if light.max(full) > budgets.max_scene_rgba_bytes {
        return Err(format!(
            "{id}: runnable scene exceeds the {} byte RGBA budget",
            budgets.max_scene_rgba_bytes
        ));
    }

    Ok([light, full])
}

#[derive(Serialize)]
pub struct AtlasManifest {
    schema_version: u32,
    kind: &'static str,
    source_path: &'static str,
    output_file: &'static str,
    pub original: Raster,
    pub output: Raster,
    grid: [u32; 2],
    frame_count: u32,
    period_ms: u32,
    original_cell: [u32; 2],
    alpha_bounds: [u32; 4],
    stored_rect: [u32; 4],
    stage_box: [u32; 4],
    gutter_px: u32,
    anchor: [u32; 2],
    placement: &'static str,
    pub rgba_bytes_saved: u64,
    light_peak_rgba_bytes: u64,
    full_peak_rgba_bytes: u64,
}

pub fn compile_atlas(
    root: &Path,
    out_dir: &Path,
    dry_run: bool,
    budgets: Budgets,
) -> Result<AtlasManifest, String> {
    let root = root.canonicalize().map_err(|e| e.to_string())?;
    let out_dir = output_path(&root, out_dir)?;
    let (theme, [x, y, w, h, columns, frames, period_ms]) = project::eclipse_atlas(&root)?;
    let rows = frames / columns;
    let source = format!("app/{ECLIPSE_HAIR}");
    let bytes = get(&root, &source)?;
    let decoded = assets::decode(&bytes, ImageFormat::Png, true)?;
    let DynamicImage::ImageRgba8(pixels) = &decoded else {
        return Err("expected an 8-bit RGBA wind atlas".into());
    };
    let original = Raster::new([pixels.width(), pixels.height()], &bytes);
    drop(bytes);
    let (_, atlases) = assets::alpha_and_atlases(&decoded, &[assets::Grid { columns, rows }]);
    let atlas = atlases
        .first()
        .ok_or("atlas does not divide into a supported frame grid")?;
    let bounds = atlas
        .cell_alpha_bounds
        .as_ref()
        .ok_or("atlas lacks alpha bounds")?;
    let alpha = bounds
        .first()
        .copied()
        .flatten()
        .ok_or("first frame is empty")?;
    if !bounds.iter().all(|bound| *bound == Some(alpha)) {
        return Err("frames must have identical nonempty alpha bounds".into());
    }
    let [ax, ay, aw, ah] = alpha;
    let [cw, ch] = atlas.cell;
    // Require original transparent texels on every side. A frame touching
    // an edge needs a different isolation policy (for example the cloak).
    if ax < GUTTER || ay < GUTTER || ax + aw + GUTTER > cw || ay + ah + GUTTER > ch {
        return Err("a frame lacks a two-texel transparent isolation gutter".into());
    }
    let [left, top, pw, ph] = [ax - GUTTER, ay - GUTTER, aw + GUTTER * 2, ah + GUTTER * 2];
    if [pw, ph] == [cw, ch] {
        return Err("no removable atlas border".into());
    }
    if (pw * columns).max(ph * rows) > budgets.max_texture_edge.min(2048) {
        return Err("compiled atlas exceeds the texture edge budget".into());
    }
    let mut packed = image::RgbaImage::new(pw * columns, ph * rows);
    for row in 0..rows {
        for col in 0..columns {
            let cell = image::imageops::crop_imm(pixels, col * cw + left, row * ch + top, pw, ph);
            use image::GenericImage;
            packed
                .copy_from(&*cell, col * pw, row * ph)
                .map_err(|e| e.to_string())?;
        }
    }
    drop(decoded);
    let png = encode(&packed)?;
    let output = Raster::new([packed.width(), packed.height()], &png);
    drop(packed);
    let [light, full] = scene_costs(&root, &source, output.size, "eclipse", &theme, budgets)?;
    let manifest = AtlasManifest {
        schema_version: 2,
        kind: "uniform-wind-atlas",
        source_path: ECLIPSE_HAIR,
        output_file: "texture.png",
        rgba_bytes_saved: original.rgba_bytes() - output.rgba_bytes(),
        original,
        output,
        grid: [columns, rows],
        frame_count: frames,
        period_ms,
        original_cell: atlas.cell,
        alpha_bounds: alpha,
        stored_rect: [left, top, pw, ph],
        stage_box: [x, y, w, h],
        gutter_px: GUTTER,
        anchor: [0, 0],
        placement: "preserve-frame-box",
        light_peak_rgba_bytes: light,
        full_peak_rgba_bytes: full,
    };
    if !dry_run {
        write_bundle(&out_dir, &manifest, &png)?;
    }
    Ok(manifest)
}
