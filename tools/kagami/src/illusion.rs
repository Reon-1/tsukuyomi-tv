//! Illusion 1: bake a single, registered glow and atmospheric veil.
use crate::{assets, forge, project};
use image::{DynamicImage, Rgba, RgbaImage};
use serde::{Deserialize, Serialize};
use std::path::Path;

const SOURCE: &str = "assets/eternal/crimson_moon/moon_halo.png";
const OUTPUT: &str = "assets/eternal/crimson_moon/illusion-veil.png";
const STAGE_BOX: [u32; 4] = [1002, 15, 477, 516];
const CANVAS: [u32; 2] = [384, 384];
const GUTTER: u32 = 2;
const MIB: u64 = 1024 * 1024;
const MAX_DECODED: u64 = MIB / 2;
const MAX_ENCODED: usize = 256 * 1024;
const MAX_MASK: u64 = 512 * 1024;
const UNIT: u64 = 65535;
const SRGB: [u16; 256] = include!("illusion_srgb.in");

// These are the exact values from Observatory for the pinned R03 snapshot.
const WALL: u64 = 1920 * 1080 * 4;
const BASE_ACTIVE: u64 = WALL + 4 * (384 * 384 + 48 * 48);
const MAX_OTHER_PREPARED: u64 = 8_517_948;
const MAX_OUTGOING: u64 = 21_560_352;
const BASE_PREPARE: u64 = 30_078_300;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct Filter {
    radius_texels: u8,
    tint_srgb: [u8; 3],
    intensity_q16: u16,
}

const GLOW: Filter = Filter {
    radius_texels: 6,
    tint_srgb: [235, 85, 112],
    intensity_q16: 53_738,
};
const HAZE: Filter = Filter {
    radius_texels: 20,
    tint_srgb: [224, 125, 148],
    intensity_q16: 24_576,
};

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct Raster {
    size: [u32; 2],
    file_bytes: usize,
    rgba_bytes: u64,
    sha256: String,
}

impl Raster {
    fn new(size: [u32; 2], data: &[u8]) -> Self {
        Self {
            size,
            file_bytes: data.len(),
            rgba_bytes: u64::from(size[0]) * u64::from(size[1]) * 4,
            sha256: assets::sha256(data),
        }
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct Costs {
    static_rgba_bytes: u64,
    light_rgba_bytes: u64,
    full_rgba_bytes: u64,
    preparation_rgba_bytes: u64,
}

impl Costs {
    fn with_veil(veil: u64) -> Self {
        Self {
            static_rgba_bytes: WALL,
            light_rgba_bytes: BASE_ACTIVE + veil,
            full_rgba_bytes: BASE_ACTIVE + veil,
            preparation_rgba_bytes: BASE_PREPARE
                .max((MAX_OUTGOING + WALL + veil).max(BASE_ACTIVE + veil + MAX_OTHER_PREPARED)),
        }
    }
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Manifest {
    schema_version: u32,
    kind: String,
    scene: String,
    profiles: [String; 2],
    role: String,
    source_path: String,
    output_path: String,
    original: Raster,
    output: Raster,
    stored_rect: [u32; 4],
    stage_box: [u32; 4],
    anchor_q16: [u32; 2],
    gutter_px: u32,
    srgb_lut_version: u32,
    kernel: String,
    encoder: String,
    glow: Filter,
    haze: Filter,
    opacity_permille: [u32; 2],
    translation_px: [i32; 2],
    period_ms: u32,
    costs: Costs,
}

impl Manifest {
    fn new(source: &[u8], rect: [u32; 4], png: &[u8]) -> Self {
        let output = Raster::new([rect[2], rect[3]], png);
        let costs = Costs::with_veil(output.rgba_bytes);
        Self {
            schema_version: 1,
            kind: "illusion-scene".into(),
            scene: "crimson_moon".into(),
            profiles: ["light".into(), "full".into()],
            role: "moon_halo".into(),
            source_path: SOURCE.into(),
            output_path: OUTPUT.into(),
            original: Raster::new(CANVAS, source),
            output,
            stored_rect: rect,
            stage_box: STAGE_BOX,
            anchor_q16: [32768, 32768],
            gutter_px: GUTTER,
            srgb_lut_version: 1,
            kernel: "tent-clamp-half-up-v1".into(),
            encoder: "png-rgba8-best-adaptive".into(),
            glow: GLOW,
            haze: HAZE,
            opacity_permille: [105, 360],
            translation_px: [-6, 3],
            period_ms: 25_200,
            costs,
        }
    }
}

fn round(n: u64, d: u64) -> u64 {
    (n + d / 2) / d
}

fn mul(a: u64, b: u64) -> u64 {
    round(a * b, UNIT)
}

// A separable tent, clamped at the input canvas. Each pass retains 16-bit
// alpha and rounds half up. Total weight per pass is (radius + 1)^2.
fn blur(mask: &[u16], size: [u32; 2], radius: u8) -> Vec<u16> {
    let [width, height] = size.map(|n| n as usize);
    let mut result = mask.to_vec();
    let mut scratch = vec![0; mask.len()];
    let radius = isize::from(radius);
    let divisor = ((radius + 1) * (radius + 1)) as u64;
    for horizontal in [true, false] {
        for y in 0..height {
            for x in 0..width {
                let mut sum = 0;
                for offset in -radius..=radius {
                    let (sx, sy) = if horizontal {
                        (x.saturating_add_signed(offset).min(width - 1), y)
                    } else {
                        (x, y.saturating_add_signed(offset).min(height - 1))
                    };
                    let weight = (radius + 1 - offset.abs()) as u64;
                    sum += u64::from(result[sy * width + sx]) * weight;
                }
                scratch[y * width + x] = round(sum, divisor) as u16;
            }
        }
        std::mem::swap(&mut result, &mut scratch);
    }
    result
}

fn encode_srgb(linear: u16) -> u8 {
    match SRGB.binary_search(&linear) {
        Ok(i) => i as u8,
        Err(i) => {
            if linear - SRGB[i - 1] < SRGB[i] - linear {
                (i - 1) as u8
            } else {
                i as u8
            }
        }
    }
}

// Constant tint commutes with mask filtering. Multiply the filtered coverage
// by the LUT color, composite glow over haze in linear premultiplied space,
// then unpremultiply once. Keep the color products wide through composition.
fn shade(glow: u16, haze: u16) -> Rgba<u8> {
    let top = mul(u64::from(glow), u64::from(GLOW.intensity_q16));
    let bottom = mul(
        mul(u64::from(haze), u64::from(HAZE.intensity_q16)),
        UNIT - top,
    );
    let alpha = top + bottom;
    let coverage = round(alpha * 255, UNIT) as u8;
    if coverage == 0 {
        return Rgba([0; 4]);
    }
    let color = std::array::from_fn::<_, 3, _>(|i| {
        let a = u64::from(SRGB[GLOW.tint_srgb[i] as usize]);
        let b = u64::from(SRGB[HAZE.tint_srgb[i] as usize]);
        encode_srgb(round(a * top + b * bottom, alpha) as u16)
    });
    Rgba([color[0], color[1], color[2], coverage])
}

fn check_header(bytes: &[u8]) -> Result<(), String> {
    let header = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];
    if !bytes.starts_with(&header) || bytes.len() < 33 {
        return Err("expected a PNG with a complete IHDR".into());
    }
    let dimensions = std::array::from_fn(|i| {
        u32::from_be_bytes(bytes[16 + i * 4..20 + i * 4].try_into().unwrap())
    });
    if dimensions != CANVAS || !matches!(bytes[24], 8 | 16) || bytes[25] != 6 {
        return Err("expected a 384×384 8-bit or 16-bit RGBA matte".into());
    }
    Ok(())
}

fn validate_rect(rect: [u32; 4]) -> Result<(), String> {
    let [x, y, w, h] = rect;
    if w <= GUTTER * 2
        || h <= GUTTER * 2
        || x.checked_add(w).is_none_or(|end| end > CANVAS[0])
        || y.checked_add(h).is_none_or(|end| end > CANVAS[1])
        || u64::from(w) * u64::from(h) * 4 > MAX_DECODED
    {
        return Err(
            "veil lacks room for its isolation gutter or exceeds the decoded budget".into(),
        );
    }
    Ok(())
}

fn bake(source: &[u8]) -> Result<([u32; 4], Vec<u8>), String> {
    if source.len() as u64 > MAX_MASK {
        return Err("matte exceeds the encoded input limit".into());
    }
    check_header(source)?;
    let matte = match assets::decode_plain_png(source, CANVAS[0], 4 * MIB)? {
        DynamicImage::ImageRgba8(image) => image
            .pixels()
            .map(|p| u16::from(p[3]) * 257)
            .collect::<Vec<_>>(),
        DynamicImage::ImageRgba16(image) => image.pixels().map(|p| p[3]).collect(),
        _ => return Err("expected RGBA coverage".into()),
    };
    let glow = blur(&matte, CANVAS, GLOW.radius_texels);
    let haze = blur(&matte, CANVAS, HAZE.radius_texels);
    let mut pixels = RgbaImage::new(CANVAS[0], CANVAS[1]);
    for ((pixel, a), b) in pixels.pixels_mut().zip(glow).zip(haze) {
        *pixel = shade(a, b);
    }

    let raster = DynamicImage::ImageRgba8(pixels);
    let (alpha, _) = assets::alpha_and_atlases(&raster, &[]);
    let [x, y, w, h] = alpha
        .and_then(|a| a.bounds)
        .ok_or("veil is entirely transparent")?;
    let rect = [
        x.checked_sub(GUTTER)
            .ok_or("visible veil reaches the left canvas edge")?,
        y.checked_sub(GUTTER)
            .ok_or("visible veil reaches the top canvas edge")?,
        w + GUTTER * 2,
        h + GUTTER * 2,
    ];
    validate_rect(rect)?;
    let [x, y, w, h] = rect;
    let crop = image::imageops::crop_imm(raster.as_rgba8().unwrap(), x, y, w, h).to_image();
    let png = forge::encode(&crop)?;
    if png.len() > MAX_ENCODED {
        return Err("veil exceeds the encoded budget".into());
    }
    Ok((rect, png))
}

/// Validate a serialized manifest against the source and reproducible bake.
pub fn validate(json: &[u8], source: &[u8], png: &[u8]) -> Result<(), String> {
    if json.len() > 16 * 1024 || png.len() > MAX_ENCODED {
        return Err("Illusion bundle exceeds the encoded limits".into());
    }
    let manifest: Manifest = serde_json::from_slice(json).map_err(|e| e.to_string())?;
    validate_rect(manifest.stored_rect)?;
    let (rect, baked) = bake(source)?;
    if png != baked || manifest != Manifest::new(source, rect, png) {
        return Err("Illusion manifest or texture disagrees with the pinned bake".into());
    }
    Ok(())
}

fn registered_source(root: &Path) -> Result<Vec<u8>, String> {
    let (scene, _, roles) = project::forge_scene(root, SOURCE)?;
    if scene != "crimson_moon" || roles != ["moon_halo", "moon_halo-event"] {
        return Err("Crimson Moon halo registration has changed".into());
    }
    assets::local_file(root, &format!("app/{SOURCE}"))
        .and_then(|p| assets::read_bounded(&p, MAX_MASK))
        .map_err(|e| format!("{SOURCE}: {e}"))
}

/// Verify an existing bundle against the registered matte and deterministic bake.
pub fn verify_bundle(root: &Path, bundle: &Path) -> Result<(), String> {
    if !bundle.symlink_metadata().is_ok_and(|info| info.is_dir()) {
        return Err("expected a real Illusion bundle directory".into());
    }
    let get = |name, limit| {
        assets::local_file(bundle, name)
            .and_then(|p| assets::read_bounded(&p, limit))
            .map_err(|e| format!("{name}: {e}"))
    };
    let json = get("manifest.json", 16 * 1024)?;
    let png = get("texture.png", MAX_ENCODED as u64)?;
    validate(&json, &registered_source(root)?, &png)
}

/// Compile the registered Crimson Moon matte in an asset-bearing checkout.
pub fn compile(root: &Path, output: &Path, dry_run: bool) -> Result<Manifest, String> {
    let output = forge::output_path(root, output)?;
    let source = registered_source(root)?;
    let (rect, png) = bake(&source).map_err(|e| format!("{SOURCE}: {e}"))?;
    let manifest = Manifest::new(&source, rect, &png);
    let cost = &manifest.costs;
    if cost.light_rgba_bytes > 15 * MIB
        || cost.full_rgba_bytes > 21 * MIB
        || cost.preparation_rgba_bytes > 29 * MIB
    {
        return Err("Illusion exceeds a scene residency budget".into());
    }
    if !dry_run {
        forge::write_bundle(&output, &manifest, &png)?;
    }
    Ok(manifest)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageEncoder, RgbaImage};

    // An original procedural fixture. Hidden RGB varies intentionally.
    fn matte(rgb: [u8; 3], shape: [u32; 4]) -> Vec<u8> {
        let [left, top, w, h] = shape;
        let image = RgbaImage::from_fn(CANVAS[0], CANVAS[1], |x, y| {
            let a = if (left..left + w).contains(&x) && (top..top + h).contains(&y) {
                160
            } else {
                0
            };
            Rgba([rgb[0], rgb[1], rgb[2], a])
        });
        forge::encode(&image).unwrap()
    }

    #[test]
    fn deterministic_bake_ignores_hidden_rgb_and_isolates_odd_mattes() {
        let shape = [190, 181, 7, 15];
        let source = matte([0, 0, 0], shape);
        let (rect, png) = bake(&source).unwrap();
        assert_eq!(bake(&source).unwrap(), (rect, png.clone()));
        assert_eq!(
            bake(&matte([251, 20, 220], shape)).unwrap(),
            (rect, png.clone())
        );
        assert!(rect[2] > shape[2] && rect[3] > shape[3]);
        let raster = assets::decode_plain_png(&png, CANVAS[0], 4 * MIB).unwrap();
        let (alpha, _) = assets::alpha_and_atlases(&raster, &[]);
        assert_eq!(
            alpha.unwrap().bounds,
            Some([2, 2, rect[2] - 4, rect[3] - 4])
        );
        let pixels = raster.as_rgba8().unwrap();
        assert!(pixels.pixels().any(|p| p[3] == 1));
        assert!(pixels.pixels().all(|p| p[3] != 0 || p.0 == [0; 4]));
    }

    #[test]
    fn filter_clamps_rounds_and_preserves_constant_coverage() {
        assert_eq!(blur(&[1, 1, 1, 1, 1, 1], [3, 2], 20), [1; 6]);
        assert_eq!(blur(&[0, 65535, 0], [3, 1], 1), [16384, 32768, 16384]);
        assert_eq!(blur(&[65535, 0, 0], [1, 3], 1), [49151, 16384, 0]);
        assert_eq!(shade(0, 0).0, [0, 0, 0, 0]);
        assert_eq!(shade(0, 400).0, [224, 125, 148, 1]);
        assert_eq!(shade(u16::MAX, 0).0, [235, 85, 112, 209]);
        assert_eq!(shade(u16::MAX, u16::MAX).0, [234, 89, 115, 226]);
    }

    #[test]
    fn decodes_sixteen_bit_coverage_without_intermediate_eight_bit_rounding() {
        let mut bytes = Vec::new();
        let mut samples = vec![0u16; 384 * 384 * 4];
        for y in 70..310 {
            for x in 70..310 {
                samples[(y * 384 + x) * 4 + 3] = 115;
            }
        }
        let samples: Vec<_> = samples.into_iter().flat_map(u16::to_ne_bytes).collect();
        image::codecs::png::PngEncoder::new(&mut bytes)
            .write_image(&samples, 384, 384, image::ExtendedColorType::Rgba16)
            .unwrap();
        // 115 would round to zero at 8-bit input precision. The combined
        // tints preserve it until the final coverage quantization.
        assert!(bake(&bytes).is_ok());
    }

    #[test]
    fn rejects_malformed_and_unbounded_inputs() {
        assert!(bake(b"not png").is_err());
        assert!(bake(&vec![0; MAX_MASK as usize + 1]).is_err());
        let source = matte([0; 3], [0, 0, 1, 1]);
        assert!(bake(&source[..source.len() - 1]).is_err());
        assert!(bake(&source).is_err());
        let mut forged = source;
        forged[16..20].copy_from_slice(&4096u32.to_be_bytes());
        assert!(check_header(&forged).is_err());
        assert!(bake(&matte([0; 3], [0, 0, 0, 0])).is_err());
        assert!(validate_rect([0, 0, 384, 384]).is_err());
        assert!(validate_rect([u32::MAX, 0, 12, 12]).is_err());
    }

    #[test]
    fn manifest_pins_roles_geometry_and_both_hashes() {
        let source = matte([0; 3], [180, 172, 25, 25]);
        let (rect, png) = bake(&source).unwrap();
        let manifest = Manifest::new(&source, rect, &png);
        let original = serde_json::to_vec(&manifest).unwrap();
        assert!(validate(&original, &source, &png).is_ok());
        let mut wrong_png = png.clone();
        wrong_png[32] ^= 1;
        assert!(validate(&original, &source, &wrong_png).is_err());
        assert!(validate(&original, &matte([1; 3], [180, 172, 25, 25]), &png).is_err());
        for (key, value) in [
            ("role", serde_json::json!("unknown")),
            ("output_path", serde_json::json!("../outside.png")),
            ("stage_box", serde_json::json!([0, 0, 477, 516])),
            ("costs", serde_json::json!({"preparation_rgba_bytes": 0})),
            ("unknown", serde_json::json!(1)),
        ] {
            let mut m = serde_json::to_value(&manifest).unwrap();
            m[key] = value;
            assert!(validate(&serde_json::to_vec(&m).unwrap(), &source, &png).is_err());
        }
        let duplicate = format!(
            "{{\"schema_version\":1,{}",
            std::str::from_utf8(&original[1..]).unwrap()
        );
        assert!(validate(duplicate.as_bytes(), &source, &png).is_err());
    }
}
