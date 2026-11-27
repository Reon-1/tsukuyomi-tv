#![forbid(unsafe_code)]

mod assets;
pub mod forge;
pub mod illusion;
mod project;

use assets::{issue, Asset, Issue, Severity};
use project::{Mode, Project};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

#[derive(Clone, Copy, Serialize)]
pub struct Budgets {
    pub max_texture_edge: u32,
    pub max_scene_rgba_bytes: u64,
}

impl Default for Budgets {
    fn default() -> Self {
        // The edge limit is a project invariant. The scene limit is a
        // configurable audit threshold that rounds up the current Full scene.
        Self {
            max_texture_edge: 2048,
            max_scene_rgba_bytes: 21 * 1024 * 1024,
        }
    }
}

#[derive(Debug, Default, Serialize)]
pub struct Totals {
    pub files: usize,
    pub images: usize,
    pub file_bytes: u64,
    pub rgba_bytes: u64,
}

#[derive(Serialize)]
pub struct Duplicate {
    pub sha256: String,
    pub paths: Vec<String>,
    pub extra_file_bytes: u64,
}

#[derive(Serialize)]
pub struct Opportunity {
    pub path: String,
    pub kind: &'static str,
    pub current_size: [u32; 2],
    pub candidate_size: [u32; 2],
    pub rgba_bytes_saved: u64,
    pub app_runtime_reference: bool,
}

#[derive(Serialize)]
pub struct SceneCost {
    pub continuous_rgba_bytes: u64,
    pub peak_with_one_event_rgba_bytes: u64,
    pub peak_preparing_another_scene_rgba_bytes: u64,
}

#[derive(Serialize)]
pub struct ThemeReport {
    pub id: String,
    pub name: String,
    pub saved_key: String,
    pub source_assets: Vec<String>,
    pub source: Totals,
    pub runtime_assets: Vec<String>,
    pub runtime_inventory: Totals,
    pub prepared_rgba_bytes: u64,
    pub static_rgba_bytes: u64,
    pub light: SceneCost,
    pub full: SceneCost,
}

#[derive(Serialize)]
pub struct AtlasReport {
    pub path: String,
    pub header_dimensions: Option<[u32; 2]>,
    pub specs: Vec<project::AtlasSpec>,
}

#[derive(Serialize)]
pub struct Report {
    pub schema_version: u32,
    pub budgets: Budgets,
    pub assumptions: &'static [&'static str],
    pub app_inventory: Totals,
    pub theme_source_inventory: Totals,
    pub known_runtime_inventory: Totals,
    pub assets: BTreeMap<String, Asset>,
    pub references: BTreeMap<String, BTreeSet<String>>,
    pub themes: Vec<ThemeReport>,
    pub atlases: Vec<AtlasReport>,
    pub duplicates: Vec<Duplicate>,
    pub opportunities: Vec<Opportunity>,
    pub unreferenced_candidates: Vec<String>,
    pub issues: Vec<Issue>,
}

impl Report {
    pub fn errors(&self) -> usize {
        self.issues
            .iter()
            .filter(|i| matches!(i.severity, Severity::Error))
            .count()
    }
}

fn metadata(path: &str) -> bool {
    matches!(
        Path::new(path).extension().and_then(|p| p.to_str()),
        Some("json" | "js" | "css" | "html" | "xml")
    )
}

fn runtime_reference(project: &Project, path: &str) -> bool {
    project
        .references
        .get(path)
        .is_some_and(|owners| owners.iter().any(|r| r.starts_with("app/")))
}

fn archival_reference(project: &Project, path: &str) -> bool {
    project.references.get(path).is_some_and(|owners| {
        owners
            .iter()
            .all(|r| r == "themes/theme_manifest.json" || r.starts_with("themes/legacy/"))
    })
}

fn totals<'a>(assets: impl IntoIterator<Item = &'a Asset>) -> Totals {
    let mut totals = Totals::default();
    for asset in assets {
        totals.files += 1;
        totals.file_bytes += asset.file_bytes;
        if let Some(texture) = &asset.image {
            totals.images += 1;
            totals.rgba_bytes += texture.rgba_bytes;
        }
    }
    totals
}

fn rgba(assets: &BTreeMap<String, Asset>, path: &str) -> u64 {
    assets
        .get(path)
        .and_then(|asset| asset.image.as_ref())
        .map_or(0, |image| image.rgba_bytes)
}

fn scene(
    mut rgba_bytes: impl FnMut(&str) -> u64,
    prepared: &BTreeSet<String>,
    mode: &Mode,
    incoming: u64,
) -> SceneCost {
    let continuous: BTreeSet<_> = prepared.union(&mode.continuous).collect();
    let base = continuous.iter().map(|asset| rgba_bytes(asset)).sum();
    let event = mode
        .events
        .iter()
        .filter(|path| !continuous.contains(path))
        .map(|path| rgba_bytes(path))
        .max()
        .unwrap_or(0);
    SceneCost {
        continuous_rgba_bytes: base,
        peak_with_one_event_rgba_bytes: base + event,
        peak_preparing_another_scene_rgba_bytes: base + incoming,
    }
}

fn theme_reports(
    project: &Project,
    assets: &BTreeMap<String, Asset>,
    budgets: Budgets,
    issues: &mut Vec<Issue>,
) -> Vec<ThemeReport> {
    let load_costs: BTreeMap<_, _> = project
        .themes
        .iter()
        .map(|(id, theme)| {
            (
                id.as_str(),
                theme
                    .prepared
                    .iter()
                    .map(|path| rgba(assets, path))
                    .sum::<u64>(),
            )
        })
        .collect();
    project
        .themes
        .iter()
        .map(|(id, theme)| {
            let source_assets: Vec<_> = if theme.source_prefix.is_empty() {
                project::CLASSIC_INPUTS
                    .iter()
                    .filter(|path| assets.contains_key(**path))
                    .map(|s| (*s).to_owned())
                    .collect()
            } else {
                assets
                    .keys()
                    .filter(|path| path.starts_with(&theme.source_prefix))
                    .cloned()
                    .collect()
            };
            let runtime_assets: Vec<_> = theme
                .prepared
                .iter()
                .chain(&theme.full.continuous)
                .chain(&theme.full.events)
                .chain(std::iter::once(&theme.thumbnail))
                .cloned()
                .collect::<BTreeSet<_>>()
                .into_iter()
                .collect();
            let incoming = load_costs
                .iter()
                .filter(|(other, _)| **other != id)
                .map(|(_, bytes)| *bytes)
                .max()
                .unwrap_or(0);
            let light = scene(
                |path| rgba(assets, path),
                &theme.prepared,
                &theme.light,
                incoming,
            );
            let full = scene(
                |path| rgba(assets, path),
                &theme.prepared,
                &theme.full,
                incoming,
            );
            for (mode, cost) in [("Light", &light), ("Full", &full)] {
                if cost.peak_with_one_event_rgba_bytes > budgets.max_scene_rgba_bytes {
                    issue(
                        issues,
                        Severity::Error,
                        "scene_budget",
                        id,
                        format!(
                            "{mode} scene textures with one eligible event: {} bytes > {} bytes",
                            cost.peak_with_one_event_rgba_bytes, budgets.max_scene_rgba_bytes
                        ),
                    );
                }
            }
            ThemeReport {
                id: id.clone(),
                name: theme.name.clone(),
                saved_key: theme.key.clone(),
                source: totals(source_assets.iter().filter_map(|p| assets.get(p))),
                runtime_inventory: totals(runtime_assets.iter().filter_map(|p| assets.get(p))),
                source_assets,
                runtime_assets,
                prepared_rgba_bytes: load_costs[id.as_str()],
                static_rgba_bytes: theme
                    .prepared
                    .union(&theme.still)
                    .map(|path| rgba(assets, path))
                    .sum(),
                light,
                full,
            }
        })
        .collect()
}

fn duplicates(assets: &BTreeMap<String, Asset>) -> Vec<Duplicate> {
    let mut groups: BTreeMap<_, Vec<_>> = BTreeMap::new();
    for asset in assets.values() {
        groups.entry(&asset.sha256).or_default().push(asset);
    }
    let mut result: Vec<_> = groups
        .into_iter()
        .filter(|(_, list)| list.len() > 1)
        .map(|(sha256, list)| Duplicate {
            sha256: sha256.clone(),
            extra_file_bytes: list[0].file_bytes * (list.len() as u64 - 1),
            paths: list.iter().map(|asset| asset.path.clone()).collect(),
        })
        .collect();
    result.sort_by(|a, b| {
        b.extra_file_bytes
            .cmp(&a.extra_file_bytes)
            .then_with(|| a.paths.cmp(&b.paths))
    });
    result
}

fn opportunities(assets: &BTreeMap<String, Asset>, project: &Project) -> Vec<Opportunity> {
    let mut result = Vec::new();
    for asset in assets.values() {
        let Some(image) = &asset.image else { continue };
        let runtime = runtime_reference(project, &asset.path);
        let kind = |name, size: [u32; 2], saved| Opportunity {
            path: asset.path.clone(),
            kind: name,
            current_size: [image.width, image.height],
            candidate_size: size,
            rgba_bytes_saved: saved,
            app_runtime_reference: runtime,
        };
        // A sheet-wide crop changes grid offsets. Preserve its per-cell metadata
        // as evidence, and leave frame-aware cropping for the next phase.
        if !project.atlases.contains_key(&asset.path) {
            if let Some(alpha) = &image.alpha {
                if let Some([_, _, w, h]) = alpha.bounds {
                    if alpha.crop_savings_rgba_bytes > 0 {
                        result.push(kind(
                            "transparent_border",
                            [w, h],
                            alpha.crop_savings_rgba_bytes,
                        ));
                    }
                }
            }
        }
        if let Some(&[w, h]) = project.render_sizes.get(&asset.path) {
            // Preserve aspect ratio. Require a generous margin on both axes and
            // never suggest resizing registered art or a sheet using this rule.
            if u64::from(image.width) * 2 >= u64::from(w) * 3
                && u64::from(image.height) * 2 >= u64::from(h) * 3
            {
                let (nw, nh) = if u64::from(w) * u64::from(image.height)
                    >= u64::from(h) * u64::from(image.width)
                {
                    (
                        w,
                        (u64::from(w) * u64::from(image.height)).div_ceil(u64::from(image.width))
                            as u32,
                    )
                } else {
                    (
                        (u64::from(h) * u64::from(image.width)).div_ceil(u64::from(image.height))
                            as u32,
                        h,
                    )
                };
                result.push(kind(
                    "above_authored_display_size",
                    [nw, nh],
                    image.rgba_bytes - u64::from(nw) * u64::from(nh) * 4,
                ));
            }
        }
    }
    result.sort_by(|a, b| {
        b.rgba_bytes_saved
            .cmp(&a.rgba_bytes_saved)
            .then_with(|| a.path.cmp(&b.path))
            .then_with(|| a.kind.cmp(b.kind))
    });
    result
}

fn png_header(bytes: &[u8]) -> Option<[u32; 2]> {
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR") {
        return None;
    }
    Some([
        u32::from_be_bytes(bytes.get(16..20)?.try_into().ok()?),
        u32::from_be_bytes(bytes.get(20..24)?.try_into().ok()?),
    ])
}

fn atlas_sizes(
    path: &str,
    specs: &mut [project::AtlasSpec],
    dimensions: [u32; 2],
    issues: &mut Vec<Issue>,
) {
    let historical = path.starts_with("themes/");
    let severity = if historical {
        Severity::Warning
    } else {
        Severity::Error
    };
    for spec in specs {
        let [w, h] = dimensions;
        let [columns, rows] = spec.grid;
        if let Some([cw, ch]) = spec.cell {
            if cw.checked_mul(columns) != Some(w) || ch.checked_mul(rows) != Some(h) {
                issue(
                    issues,
                    severity,
                    "atlas_grid_mismatch",
                    path,
                    format!(
                        "{} declares {columns}×{rows} cells at {cw}×{ch}, texture is {w}×{h}",
                        spec.origin
                    ),
                );
                // Archived source atlases can have extra padding cells. Use the
                // geometry visible in the header when cells divide the sheet.
                if historical && w > 0 && h > 0 && w.is_multiple_of(cw) && h.is_multiple_of(ch) {
                    spec.grid = [w / cw, h / ch];
                }
            }
        }
        if spec.grid.contains(&0)
            || u64::from(spec.grid[0]) * u64::from(spec.grid[1]) > 4096
            || !w.is_multiple_of(spec.grid[0])
            || !h.is_multiple_of(spec.grid[1])
        {
            issue(
                issues,
                severity,
                "atlas_cell_size",
                path,
                "sheet dimensions do not divide into equal cells",
            );
        }
    }
}

/// Collect one deterministic, read-only snapshot of the application and source trees.
pub fn inspect(root: &Path, budgets: Budgets) -> std::io::Result<Report> {
    let mut issues = Vec::new();
    let files = assets::files(root, &mut issues)?;
    let mut texts = BTreeMap::new();
    let mut metadata_left = 32 * 1024 * 1024;
    for (path, absolute) in &files {
        if metadata(path) {
            match assets::read_bounded(absolute, metadata_left.min(4 * 1024 * 1024)) {
                Ok(bytes) => {
                    metadata_left -= bytes.len() as u64;
                    texts.insert(path.clone(), bytes);
                }
                Err(e) => issue(
                    &mut issues,
                    Severity::Error,
                    "read_failed",
                    path,
                    e.to_string(),
                ),
            }
        }
    }
    let mut project = project::load(&texts);
    issues.append(&mut project.issues);
    for (path, owners) in &project.references {
        if !files.contains_key(path) {
            let severity = if archival_reference(&project, path) {
                Severity::Warning
            } else {
                Severity::Error
            };
            issue(
                &mut issues,
                severity,
                "missing_reference",
                path,
                owners.iter().cloned().collect::<Vec<_>>().join(", "),
            );
        }
    }

    let mut inventory = BTreeMap::new();
    let mut atlases = Vec::new();
    for (path, absolute) in files {
        let bytes = if metadata(&path) {
            let Some(bytes) = texts.remove(&path) else {
                continue;
            };
            bytes
        } else {
            match assets::read(&absolute) {
                Ok(bytes) => bytes,
                Err(e) => {
                    issue(
                        &mut issues,
                        Severity::Error,
                        "read_failed",
                        path,
                        e.to_string(),
                    );
                    continue;
                }
            }
        };
        let runtime = runtime_reference(&project, &path);
        let header = png_header(&bytes);
        let grids = if let Some(specs) = project.atlases.get_mut(&path) {
            if let Some(dimensions) = header {
                atlas_sizes(&path, specs, dimensions, &mut issues);
            }
            atlases.push(AtlasReport {
                path: path.clone(),
                header_dimensions: header,
                specs: specs.clone(),
            });
            specs
                .iter()
                .map(project::AtlasSpec::grid)
                .collect::<BTreeSet<_>>()
                .into_iter()
                .collect()
        } else {
            Vec::new()
        };
        let image = match assets::texture(&path, &bytes, &grids) {
            Ok(image) => image,
            Err(e) => {
                let severity = if archival_reference(&project, &path)
                    && !runtime
                    && !project.dimensions.contains_key(&path)
                {
                    Severity::Warning
                } else {
                    Severity::Error
                };
                issue(&mut issues, severity, "invalid_image", &path, e);
                None
            }
        };
        if let Some([w, h]) = image.as_ref().map(|i| [i.width, i.height]).or(header) {
            if w.max(h) > budgets.max_texture_edge {
                let severity = if runtime {
                    Severity::Error
                } else {
                    Severity::Warning
                };
                issue(
                    &mut issues,
                    severity,
                    "texture_budget",
                    &path,
                    format!(
                        "{w}×{h} exceeds the {} px edge limit",
                        budgets.max_texture_edge
                    ),
                );
            }
        }
        if let Some(expected) = project.dimensions.get(&path) {
            if image.as_ref().map(|i| [i.width, i.height]).as_ref() != Some(expected) {
                issue(
                    &mut issues,
                    Severity::Error,
                    "image_dimensions",
                    &path,
                    format!("expected a valid {}×{} image", expected[0], expected[1]),
                );
            }
        }
        inventory.insert(path.clone(), assets::asset(path, &bytes, image));
    }
    for (a, b) in &project.equal_files {
        if let (Some(source), Some(generated)) = (inventory.get(a), inventory.get(b)) {
            if source.sha256 != generated.sha256 {
                issue(
                    &mut issues,
                    Severity::Error,
                    "stale_generated_art",
                    b,
                    format!("expected byte-for-byte copy of {a}"),
                );
            }
        }
    }
    let themes = theme_reports(&project, &inventory, budgets, &mut issues);
    issues.sort_by(|a, b| (&a.path, a.code, &a.detail).cmp(&(&b.path, b.code, &b.detail)));

    Ok(Report {
        schema_version: 1, budgets,
        assumptions: &[
            "Inventory sums every successfully read file. Decoded inventory sums only successfully decoded images, once per path, including duplicates.",
            "Scene estimates use width × height × four bytes per unique URL. Invalid or missing assets contribute zero; estimates with validation errors can be incomplete.",
            "Static includes wallpaper, registered eyes and stationary legacy aura with ambient effects enabled. Light and Full include eligible continuous scene textures and up to one Eternal Cycle event.",
            "Prepare overlap adds the largest other scene's wallpaper and registered eyes to the active continuous textures. It is a modeled scenario, not a validated process peak.",
            "Scene estimates exclude picker, UI, fonts, weather, intro/exit, caches, staging buffers and compositor surfaces. No TV telemetry is used.",
            "App runtime references are based on current registries, known dynamic families and local literals. The production package allowlist remains owned by deploy.py.",
            "Source atlas header dimensions are available even if decode fails. Alpha utilization counts exact nonzero pixels; crop and downsample estimates overlap and require visual verification.",
        ],
        app_inventory: totals(inventory.values().filter(|asset| asset.path.starts_with("app/"))),
        theme_source_inventory: totals(inventory.values().filter(|asset| asset.path.starts_with("themes/"))),
        known_runtime_inventory: totals(inventory.values().filter(|asset| runtime_reference(&project, &asset.path))),
        duplicates: duplicates(&inventory),
        opportunities: opportunities(&inventory, &project),
        unreferenced_candidates: inventory.values().filter(|a| a.image.is_some() && !project.references.contains_key(&a.path))
            .map(|a| a.path.clone()).collect(),
        assets: inventory, themes, atlases, references: project.references, issues,
    })
}
