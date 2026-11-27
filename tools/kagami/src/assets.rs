use image::{ImageFormat, ImageReader, Limits};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{Cursor, Read};
use std::path::{Path, PathBuf};

const MAX_FILE: u64 = 64 * 1024 * 1024;
const MAX_EDGE: u32 = 8192;
const MAX_PIXELS: u64 = 32 * 1024 * 1024;
const MAX_ENTRIES: usize = 50_000;

#[derive(Debug, Serialize)]
pub struct Asset {
    pub path: String,
    pub file_bytes: u64,
    pub sha256: String,
    pub image: Option<Texture>,
}

#[derive(Debug, Serialize)]
pub struct Texture {
    pub format: &'static str,
    pub width: u32,
    pub height: u32,
    pub rgba_bytes: u64,
    pub alpha: Option<Alpha>,
    pub atlases: Vec<Atlas>,
}

#[derive(Debug, Serialize)]
pub struct Alpha {
    /// Half-open bounds expressed as x, y, width, height.
    pub bounds: Option<[u32; 4]>,
    pub nonzero_pixels: u64,
    pub crop_savings_rgba_bytes: u64,
}

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub struct Grid {
    pub columns: u32,
    pub rows: u32,
}

#[derive(Debug, Serialize)]
pub struct Atlas {
    pub grid: [u32; 2],
    pub cell: [u32; 2],
    pub nonempty_cells: Option<u32>,
    pub nonzero_pixels_in_cells: Option<Vec<u64>>,
    pub cell_alpha_bounds: Option<Vec<Option<[u32; 4]>>>,
    /// The rectangular area required by tight cells before atlas padding and packing.
    pub tight_cell_rgba_bytes: Option<u64>,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    Error,
    Warning,
}

#[derive(Debug, Serialize)]
pub struct Issue {
    pub severity: Severity,
    pub code: &'static str,
    pub path: String,
    pub detail: String,
}

pub fn issue(
    issues: &mut Vec<Issue>,
    severity: Severity,
    code: &'static str,
    path: impl Into<String>,
    detail: impl Into<String>,
) {
    issues.push(Issue {
        severity,
        code,
        path: path.into(),
        detail: detail.into(),
    });
}

/// Uses repository-relative, UTF-8 paths with slash separators on every platform.
pub fn files(root: &Path, issues: &mut Vec<Issue>) -> std::io::Result<BTreeMap<String, PathBuf>> {
    let mut files = BTreeMap::new();
    let mut dirs = vec![root.join("themes"), root.join("app")];
    let mut entries = 0;
    while let Some(dir) = dirs.pop() {
        if !fs::symlink_metadata(&dir)?.is_dir() {
            return Err(std::io::Error::other(
                "expected a non-symlink asset directory",
            ));
        }
        for entry in fs::read_dir(dir)? {
            entries += 1;
            if entries > MAX_ENTRIES {
                return Err(std::io::Error::other(
                    "asset inventory exceeds 50,000 entries",
                ));
            }
            let entry = entry?;
            let path = entry.path();
            let Some(key) = path.strip_prefix(root).ok().and_then(Path::to_str) else {
                return Err(std::io::Error::other("non-UTF-8 asset path"));
            };
            let key = key.replace(std::path::MAIN_SEPARATOR, "/");
            let kind = entry.file_type()?;
            if kind.is_dir() {
                dirs.push(path);
            } else if kind.is_file() {
                files.insert(key, path);
            } else {
                issue(
                    issues,
                    Severity::Warning,
                    "skipped_special_file",
                    key,
                    "only regular files are inventoried",
                );
            }
        }
    }
    Ok(files)
}

pub fn read(path: &Path) -> std::io::Result<Vec<u8>> {
    read_bounded(path, MAX_FILE)
}

pub(crate) fn read_bounded(path: &Path, limit: u64) -> std::io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    let file = File::open(path)?;
    if file.metadata()?.len() > limit
        || file.take(limit + 1).read_to_end(&mut bytes)? as u64 > limit
    {
        return Err(std::io::Error::other(format!(
            "file exceeds the {limit} byte inspection limit"
        )));
    }
    Ok(bytes)
}

#[derive(Clone, Copy)]
struct Bounds {
    left: u32,
    top: u32,
    right: u32,
    bottom: u32,
    count: u64,
}

impl Default for Bounds {
    fn default() -> Self {
        Self {
            left: u32::MAX,
            top: u32::MAX,
            right: 0,
            bottom: 0,
            count: 0,
        }
    }
}

impl Bounds {
    fn mark(&mut self, x: u32, y: u32) {
        self.left = self.left.min(x);
        self.top = self.top.min(y);
        self.right = self.right.max(x + 1);
        self.bottom = self.bottom.max(y + 1);
        self.count += 1;
    }

    fn rect(self) -> Option<[u32; 4]> {
        (self.count != 0).then(|| {
            [
                self.left,
                self.top,
                self.right - self.left,
                self.bottom - self.top,
            ]
        })
    }
}

fn rgba_area([_, _, w, h]: [u32; 4]) -> u64 {
    u64::from(w) * u64::from(h) * 4
}

pub(crate) fn alpha_and_atlases(
    image: &image::DynamicImage,
    grids: &[Grid],
) -> (Option<Alpha>, Vec<Atlas>) {
    let width = image.width();
    let height = image.height();
    let mut atlases: Vec<_> = grids
        .iter()
        .filter(|g| {
            g.columns > 0
                && g.rows > 0
                && g.columns <= width
                && g.rows <= height
                && u64::from(g.columns) * u64::from(g.rows) <= 4096
                && width.is_multiple_of(g.columns)
                && height.is_multiple_of(g.rows)
        })
        .map(|g| Atlas {
            grid: [g.columns, g.rows],
            cell: [width / g.columns, height / g.rows],
            nonempty_cells: None,
            nonzero_pixels_in_cells: None,
            cell_alpha_bounds: None,
            tight_cell_rgba_bytes: None,
        })
        .collect();
    if !image.color().has_alpha() {
        return (None, atlases);
    }

    let mut bounds = Bounds::default();
    let mut cell_bounds: Vec<_> = atlases
        .iter()
        .map(|a| vec![Bounds::default(); (a.grid[0] * a.grid[1]) as usize])
        .collect();
    let mark = |x, y| {
        bounds.mark(x, y);
        for (atlas, cells) in atlases.iter().zip(&mut cell_bounds) {
            let [cw, ch] = atlas.cell;
            let index = (y / ch) * atlas.grid[0] + x / cw;
            cells[index as usize].mark(x % cw, y % ch);
        }
    };
    // Dispatch once per raster while retaining native alpha precision.
    use image::DynamicImage::*;
    match image {
        ImageRgba8(p) => scan_alpha::<_, 4>(p.as_raw(), width, mark),
        ImageRgba16(p) => scan_alpha::<_, 4>(p.as_raw(), width, mark),
        ImageLumaA8(p) => scan_alpha::<_, 2>(p.as_raw(), width, mark),
        ImageLumaA16(p) => scan_alpha::<_, 2>(p.as_raw(), width, mark),
        ImageRgba32F(p) => scan_alpha::<_, 4>(p.as_raw(), width, mark),
        _ => unreachable!("alpha color type is covered"),
    }
    for (atlas, cells) in atlases.iter_mut().zip(cell_bounds) {
        let rects: Vec<_> = cells.iter().map(|cell| cell.rect()).collect();
        atlas.nonempty_cells = Some(rects.iter().flatten().count() as u32);
        atlas.nonzero_pixels_in_cells = Some(cells.iter().map(|cell| cell.count).collect());
        atlas.tight_cell_rgba_bytes = Some(rects.iter().flatten().copied().map(rgba_area).sum());
        atlas.cell_alpha_bounds = Some(rects);
    }
    let rect = bounds.rect();
    (
        Some(Alpha {
            bounds: rect,
            nonzero_pixels: bounds.count,
            crop_savings_rgba_bytes: rgba_area([0, 0, width, height]) - rect.map_or(0, rgba_area),
        }),
        atlases,
    )
}

fn scan_alpha<T: Copy + Default + PartialEq, const CHANNELS: usize>(
    samples: &[T],
    width: u32,
    mut mark: impl FnMut(u32, u32),
) {
    for (y, row) in samples.chunks_exact(width as usize * CHANNELS).enumerate() {
        for (x, pixel) in row.chunks_exact(CHANNELS).enumerate() {
            if pixel[CHANNELS - 1] != T::default() {
                mark(x as u32, y as u32);
            }
        }
    }
}

fn validate_png_chunks(bytes: &[u8], for_crop: bool, plain: bool) -> Result<(), &'static str> {
    let mut data = bytes
        .get(if plain { 33.. } else { 8.. })
        .ok_or("truncated PNG header")?;
    while let (Some(length), Some(kind)) = (data.get(..4), data.get(4..8)) {
        let length = u32::from_be_bytes(length.try_into().expect("four-byte slice"));
        let Some(next) = (length as usize)
            .checked_add(12)
            .and_then(|end| data.get(end..))
        else {
            break;
        };
        match kind {
            b"acTL" | b"fcTL" | b"fdAT" => {
                return Err("animated PNG is outside the supported format")
            }
            b"iCCP" | b"sRGB" | b"gAMA" | b"cHRM" | b"cICP" | b"sBIT" | b"eXIf" if for_crop => {
                return Err("Forge requires PNG without color or orientation metadata");
            }
            b"IEND" if data == b"\0\0\0\0IEND\xaeB\x60\x82" => return Ok(()),
            b"IDAT" => data = next,
            _ if plain => return Err("expected a PNG without ancillary chunks"),
            _ => data = next,
        }
    }
    Err("PNG lacks a terminal IEND chunk or has a truncated chunk")
}

pub(crate) fn decode_texture(
    path: &str,
    bytes: &[u8],
) -> Result<Option<(image::DynamicImage, &'static str)>, String> {
    let ext = Path::new(path)
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let (format, label) = match ext.as_str() {
        "jpg" | "jpeg" => (ImageFormat::Jpeg, "jpeg"),
        "png" => (ImageFormat::Png, "png"),
        "gif" | "webp" | "avif" | "bmp" | "svg" | "tif" | "tiff" | "ico" | "apng" | "jxl"
        | "heic" => {
            return Err(format!(
                "unsupported image extension .{ext}; supported formats are PNG and JPEG"
            ));
        }
        _ => return Ok(None),
    };
    Ok(Some((decode(bytes, format, false)?, label)))
}

pub fn texture(path: &str, bytes: &[u8], grids: &[Grid]) -> Result<Option<Texture>, String> {
    let Some((decoded, label)) = decode_texture(path, bytes)? else {
        return Ok(None);
    };
    let (width, height) = (decoded.width(), decoded.height());
    let pixels = u64::from(width) * u64::from(height);
    let (alpha, atlases) = alpha_and_atlases(&decoded, grids);
    Ok(Some(Texture {
        format: label,
        width,
        height,
        rgba_bytes: pixels * 4,
        alpha,
        atlases,
    }))
}

pub(crate) fn decode(
    bytes: &[u8],
    format: ImageFormat,
    for_crop: bool,
) -> Result<image::DynamicImage, String> {
    decode_limited(bytes, format, for_crop, false, MAX_EDGE, 256 * 1024 * 1024)
}

pub(crate) fn decode_plain_png(
    bytes: &[u8],
    edge: u32,
    alloc: u64,
) -> Result<image::DynamicImage, String> {
    decode_limited(bytes, ImageFormat::Png, true, true, edge, alloc)
}

fn decode_limited(
    bytes: &[u8],
    format: ImageFormat,
    for_crop: bool,
    plain: bool,
    edge: u32,
    alloc: u64,
) -> Result<image::DynamicImage, String> {
    if image::guess_format(bytes).ok() != Some(format) {
        return Err(format!("content does not match {format:?} extension"));
    }
    if format == ImageFormat::Png {
        validate_png_chunks(bytes, for_crop, plain).map_err(str::to_owned)?;
    } else if !bytes.ends_with(b"\xff\xd9") {
        return Err("JPEG lacks a terminal EOI marker".to_owned());
    }
    let mut limits = Limits::default();
    limits.max_image_width = Some(edge);
    limits.max_image_height = Some(edge);
    limits.max_alloc = Some(alloc);
    let mut reader = ImageReader::with_format(Cursor::new(bytes), format);
    reader.limits(limits);
    let decoder = reader.into_decoder().map_err(|e| e.to_string())?;
    use image::ImageDecoder;
    let (width, height) = decoder.dimensions();
    let pixels = u64::from(width) * u64::from(height);
    if pixels == 0 || pixels > MAX_PIXELS {
        return Err(format!(
            "{width}×{height} exceeds the 32 Mi-pixel decode limit or is empty"
        ));
    }
    image::DynamicImage::from_decoder(decoder).map_err(|e| e.to_string())
}

pub(crate) fn sha256(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

/// Resolve a repository file without accepting symlinks or special files.
pub(crate) fn local_file(root: &Path, relative: &str) -> std::io::Result<PathBuf> {
    let mut path = root.to_owned();
    let mut parts = Path::new(relative).components().peekable();
    while let Some(part) = parts.next() {
        let std::path::Component::Normal(name) = part else {
            return Err(std::io::Error::other("expected a repository-relative path"));
        };
        path.push(name);
        let kind = fs::symlink_metadata(&path)?.file_type();
        if (parts.peek().is_some() && !kind.is_dir()) || (parts.peek().is_none() && !kind.is_file())
        {
            return Err(std::io::Error::other(
                "path must lead to a regular file through real directories",
            ));
        }
    }
    Ok(path)
}

pub fn asset(path: String, bytes: &[u8], image: Option<Texture>) -> Asset {
    Asset {
        path,
        file_bytes: bytes.len() as u64,
        sha256: sha256(bytes),
        image,
    }
}
