//! Read TSUKUYOMI's generated registries and source manifests.
use crate::assets::{issue, Grid, Issue, Severity};
use regex::Regex;
use serde::Serialize;
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

pub const CLASSIC_INPUTS: [&str; 5] = [
    "app/assets/living/eclipse/wallpaper.jpg",
    "app/assets/portrait/iris-left.png",
    "app/assets/portrait/iris-right.png",
    "themes/legacy/eyes/aperture-left.png",
    "themes/legacy/eyes/aperture-right.png",
];
pub const ETERNAL: &str = "app/eternal-art.js";
const SCENE: &str = "app/scene-art.js";
const ALLOW: &str = "app/eternal-assets.json";
const LEGACY: &str = "themes/theme_manifest.json";

#[derive(Default)]
pub struct Project {
    pub references: BTreeMap<String, BTreeSet<String>>,
    pub themes: BTreeMap<String, Theme>,
    pub atlases: BTreeMap<String, Vec<AtlasSpec>>,
    pub dimensions: BTreeMap<String, [u32; 2]>,
    pub render_sizes: BTreeMap<String, [u32; 2]>,
    pub equal_files: Vec<(String, String)>,
    pub issues: Vec<Issue>,
}

#[derive(Default)]
pub struct Theme {
    pub name: String,
    pub key: String,
    pub source_prefix: String,
    pub thumbnail: String,
    pub prepared: BTreeSet<String>,
    pub light: Mode,
    pub full: Mode,
    pub still: BTreeSet<String>,
}

#[derive(Default)]
pub struct Mode {
    pub continuous: BTreeSet<String>,
    pub events: BTreeSet<String>,
}

#[derive(Clone, Serialize)]
pub struct AtlasSpec {
    pub origin: String,
    pub frames: u32,
    pub period_ms: Option<u32>,
    pub declared_grid: [u32; 2],
    pub grid: [u32; 2],
    pub cell: Option<[u32; 2]>,
}

impl AtlasSpec {
    pub fn grid(&self) -> Grid {
        Grid {
            columns: self.grid[0],
            rows: self.grid[1],
        }
    }
}

fn numbers<const N: usize>(value: &Value) -> Option<[u32; N]> {
    let list = value.as_array()?;
    if list.len() != N {
        return None;
    }
    let mut result = [0; N];
    for (slot, value) in result.iter_mut().zip(list) {
        *slot = value.as_u64()?.try_into().ok()?;
    }
    Some(result)
}

fn positive(value: &Value) -> Option<u32> {
    let n: u32 = value.as_u64()?.try_into().ok()?;
    (n > 0).then_some(n)
}

fn id_ok(id: &str) -> bool {
    !id.is_empty()
        && id
            .bytes()
            .all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'_'))
}

fn relative(owner: &str, value: &str) -> Option<String> {
    if value.is_empty() || value.contains(['\\', ':', '\0']) || value.starts_with('/') {
        return None;
    }
    let (parent, _) = owner.rsplit_once('/')?;
    let mut parts: Vec<_> = parent.split('/').collect();
    for part in value.split('/') {
        match part {
            "" => return None,
            "." => {}
            ".." => {
                parts.pop()?;
            }
            part => parts.push(part),
        }
    }
    (parts.len() > 1 && matches!(parts[0], "themes" | "app")).then(|| parts.join("/"))
}

fn parse(texts: &BTreeMap<String, Vec<u8>>, file: &str, js: Option<&str>) -> Result<Value, String> {
    let bytes = texts.get(file).ok_or("metadata file is missing")?;
    let text = std::str::from_utf8(bytes).map_err(|e| e.to_string())?;
    let payload = if let Some(global) = js {
        let marker = format!("window.{global} = ");
        let (_, rest) = text
            .split_once(&marker)
            .ok_or("generated assignment is missing")?;
        rest.trim()
            .strip_suffix(';')
            .ok_or("generated assignment has no terminator")?
    } else {
        text
    };
    serde_json::from_str(payload).map_err(|e| e.to_string())
}

impl Project {
    fn problem(&mut self, path: &str, detail: impl Into<String>) {
        issue(
            &mut self.issues,
            Severity::Error,
            "manifest_consistency",
            path,
            detail,
        );
    }

    fn required(
        &mut self,
        texts: &BTreeMap<String, Vec<u8>>,
        path: &str,
        global: Option<&str>,
    ) -> Value {
        match parse(texts, path, global) {
            Ok(v) => v,
            Err(e) => {
                self.problem(path, e);
                Value::Null
            }
        }
    }

    fn reference(&mut self, owner: &str, path: &str) {
        self.references
            .entry(path.to_owned())
            .or_default()
            .insert(owner.to_owned());
    }

    fn add_path(&mut self, owner: &str, value: &str) -> Option<String> {
        match relative(owner, value) {
            Some(path) => {
                self.reference(owner, &path);
                Some(path)
            }
            None => {
                self.problem(owner, format!("invalid local reference {value:?}"));
                None
            }
        }
    }

    fn field_path(&mut self, owner: &str, value: &Value, field: &str) -> Option<String> {
        match value.as_str() {
            Some(value) => self.add_path(owner, value),
            None => {
                self.problem(owner, format!("{field} must be a local path"));
                None
            }
        }
    }

    fn atlas(
        &mut self,
        path: String,
        owner: &str,
        grid: [u32; 2],
        frames: u32,
        period_ms: Option<u32>,
        cell: Option<[u32; 2]>,
    ) {
        self.atlases.entry(path).or_default().push(AtlasSpec {
            origin: owner.to_owned(),
            frames,
            period_ms,
            grid,
            declared_grid: grid,
            cell,
        });
    }

    fn legacy(&mut self, id: &str, record: &Value, theme: &mut Theme) {
        let root = format!("app/assets/cinematic/{id}");
        let wallpaper = if id == "classic" {
            "app/assets/living/eclipse/wallpaper.jpg".to_owned()
        } else {
            format!("{root}/wallpaper.jpg")
        };
        theme.prepared.insert(wallpaper.clone());
        self.dimensions.insert(wallpaper, [1920, 1080]);
        if let Some(eyes) = record["eyes"].as_array() {
            for (index, eye) in eyes.iter().enumerate() {
                let path = format!("{root}/eye-{index}.png");
                match (positive(&eye[2]), positive(&eye[3])) {
                    (Some(w), Some(h)) => {
                        self.atlas(path.clone(), SCENE, [3, 1], 3, None, Some([w, h]))
                    }
                    _ => self.problem(SCENE, format!("{id} has an invalid eye layout")),
                }
                theme.prepared.insert(path);
            }
        } else {
            self.problem(SCENE, format!("{id} is missing its eye layout"));
        }
        for role in ["aura", "mist", "hair", "cloak"] {
            if record[role].is_null() {
                continue;
            }
            let path = format!("{root}/{role}.png");
            if matches!(role, "hair" | "cloak") {
                match numbers::<7>(&record[role]) {
                    Some([_, _, w, h, columns, frames, period])
                        if w > 0
                            && h > 0
                            && columns > 0
                            && frames >= columns
                            && frames.is_multiple_of(columns)
                            && period > 0 =>
                    {
                        self.atlas(
                            path.clone(),
                            SCENE,
                            [columns, frames / columns],
                            frames,
                            Some(period),
                            None,
                        );
                    }
                    _ => self.problem(SCENE, format!("{id}/{role} has invalid wind metadata")),
                }
            } else if let Some([_, _, w, h]) =
                numbers(&record[role]).filter(|b: &[u32; 4]| b[2] > 0 && b[3] > 0)
            {
                self.render_sizes.insert(path.clone(), [w, h]);
            } else {
                self.problem(SCENE, format!("{id}/{role} has an invalid rectangle"));
            }
            if role == "aura" {
                theme.still.insert(path.clone());
            }
            if role != "cloak" {
                theme.light.continuous.insert(path.clone());
            }
            theme.full.continuous.insert(path);
        }
        // scene.js shares these two texture URLs across all foliage nodes.
        if matches!(id, "konoha_woods" | "amber_dusk") {
            for role in ["leaf", "maple"] {
                let path = format!("{root}/{role}.png");
                theme.light.continuous.insert(path.clone());
                theme.full.continuous.insert(path);
            }
        }
    }

    fn eternal(&mut self, id: &str, record: &Value, theme: &mut Theme) {
        if record["eyes"]
            .as_array()
            .is_none_or(|eyes| !eyes.is_empty())
        {
            self.problem(
                ETERNAL,
                format!("{id} must use the current eye-free Eternal Cycle format"),
            );
        }
        if let Some(path) = self.field_path(ETERNAL, &record["wallpaper"], "wallpaper") {
            self.dimensions.insert(path.clone(), [1920, 1080]);
            theme.prepared.insert(path);
        }
        let Some(effects) = record["effects"].as_array() else {
            self.problem(ETERNAL, format!("{id} has no effects array"));
            return;
        };
        let mut ids = BTreeSet::new();
        for effect in effects {
            let Some(path) = self.field_path(ETERNAL, &effect["texture"], "texture") else {
                continue;
            };
            let Some([light, full]) =
                numbers::<2>(&effect["counts"]).filter(|c| c[0] <= c[1] && c[1] <= 8)
            else {
                self.problem(ETERNAL, format!("{id} has an invalid effect count"));
                continue;
            };
            let Some(event) = effect["event"].as_bool() else {
                self.problem(ETERNAL, format!("{id} effect requires an event flag"));
                continue;
            };
            if effect["id"]
                .as_str()
                .is_none_or(|id| id.is_empty() || !ids.insert(id))
            {
                self.problem(ETERNAL, format!("{id} has an empty or duplicate effect ID"));
            }
            if !path.starts_with(&format!("app/assets/eternal/{id}/")) || !path.ends_with(".png") {
                self.problem(
                    ETERNAL,
                    format!("{id} effect texture must stay in its production pack as PNG"),
                );
            }
            let size = [&effect["box"][2], &effect["box"][3]].map(Value::as_f64);
            if let [Some(w), Some(h)] = size {
                let mut scale: f64 = if effect["preset"] == "leaf-drift" {
                    1.07
                } else {
                    1.0
                };
                if let Some(values) = effect["scale"].as_array() {
                    scale = values
                        .iter()
                        .filter_map(Value::as_f64)
                        .fold(scale, f64::max);
                }
                // Match the largest slot multiplier in eternal-effects.js,
                // keeping at least the authored box as a conservative floor.
                let slot = (0..full)
                    .map(|index| 0.82 + f64::from(index * 3 % 5) * 0.08)
                    .fold(1.0_f64, f64::max);
                let w = (w * slot).ceil();
                let h = (h * slot).ceil();
                if w > 0.0 && h > 0.0 && (w * scale).max(h * scale) <= 16_384.0 {
                    let size = [(w * scale).ceil() as u32, (h * scale).ceil() as u32];
                    let maximum = self.render_sizes.entry(path.clone()).or_default();
                    *maximum = [maximum[0].max(size[0]), maximum[1].max(size[1])];
                } else {
                    self.problem(ETERNAL, format!("{id} has an invalid effect size"));
                }
            } else {
                self.problem(ETERNAL, format!("{id} has an invalid effect box"));
            }
            for (count, mode) in [(light, &mut theme.light), (full, &mut theme.full)] {
                if count > 0 {
                    if event {
                        &mut mode.events
                    } else {
                        &mut mode.continuous
                    }
                    .insert(path.clone());
                }
            }
        }
    }

    fn source_pack(
        &mut self,
        id: &str,
        theme: &Theme,
        record: &Value,
        texts: &BTreeMap<String, Vec<u8>>,
    ) {
        let owner = format!("themes/{id}/manifest.json");
        let data = self.required(texts, &owner, None);
        if data["schemaVersion"] != 1
            || data["id"] != id
            || data["name"] != theme.name
            || numbers(&data["stage"]) != Some([1920, 1080])
            || positive(&data["revision"]).is_none()
        {
            self.problem(
                &owner,
                "schema, pack ID, name, revision or stage disagrees with the registry",
            );
        }
        for (role, expected) in [("wallpaper", [1920, 1080]), ("thumbnail", [320, 180])] {
            if let Some(path) = self.field_path(&owner, &data["art"][role], role) {
                if !path.starts_with(&theme.source_prefix) || !path.ends_with(".jpg") {
                    self.problem(&owner, format!("{role} must stay inside the pack as JPEG"));
                }
                self.dimensions.insert(path.clone(), expected);
                let target = if role == "thumbnail" {
                    Some(&theme.thumbnail)
                } else {
                    theme.prepared.first()
                };
                if let Some(target) = target {
                    self.equal_files.push((path, target.clone()));
                }
            }
        }
        if let Some(path) =
            self.field_path(&owner, &data["captions"]["files"]["en"], "English captions")
        {
            if !path.starts_with(&theme.source_prefix) {
                self.problem(&owner, "English captions must stay inside the pack");
            }
            let captions = self.required(texts, &path, None);
            if captions != record["captions"]
                || captions.as_array().is_none_or(|lines| {
                    let unique: BTreeSet<_> = lines
                        .iter()
                        .filter_map(Value::as_str)
                        .filter(|s| !s.trim().is_empty())
                        .collect();
                    lines.len() != 20 || unique.len() != 20
                })
            {
                self.problem(
                    &owner,
                    "English captions must contain 20 unique lines and match generated captions",
                );
            }
        }
        for role in ["credits", "artNotes"] {
            if let Some(path) = self.field_path(&owner, &data["documentation"][role], role) {
                if !path.starts_with(&theme.source_prefix) {
                    self.problem(&owner, format!("{role} must stay inside the pack"));
                }
            }
        }
        let Some(effects) = data["effects"].as_array() else {
            self.problem(&owner, "effects must be an array");
            return;
        };
        let mut ids = BTreeSet::new();
        for effect in effects {
            if effect["id"]
                .as_str()
                .is_none_or(|id| !id_ok(id) || !ids.insert(id))
            {
                self.problem(&owner, "invalid or duplicate source effect ID");
            }
            if let Some(path) = self.field_path(&owner, &effect["texture"], "effect texture") {
                if !path.starts_with(&theme.source_prefix) || !path.ends_with(".png") {
                    self.problem(&owner, "effect texture must stay inside the pack as PNG");
                }
            }
        }
        // Production may add an event for an existing source effect and adjust
        // its composition. Match IDs, without equating authored and generated motion.
        if let Some(effects) = record["effects"].as_array() {
            let generated: BTreeSet<_> = effects
                .iter()
                .filter_map(|effect| effect["id"].as_str())
                .map(|id| id.strip_suffix("-event").unwrap_or(id))
                .collect();
            if ids != generated {
                self.problem(&owner, "source and generated effect IDs differ");
            }
        }
    }

    fn source_atlases(&mut self, texts: &BTreeMap<String, Vec<u8>>) {
        let data = self.required(texts, LEGACY, None);
        if data["schema_version"] != 3 || numbers(&data["stage"]) != Some([1920, 1080]) {
            self.problem(LEGACY, "expected schema version 3 and the 1920×1080 stage");
        }
        let Some(themes) = data["themes"].as_object() else {
            self.problem(LEGACY, "themes must be a map");
            return;
        };
        let expected: BTreeSet<_> = self
            .themes
            .iter()
            .filter(|(id, theme)| *id != &theme.key)
            .map(|(id, _)| id.as_str())
            .collect();
        if !expected
            .iter()
            .copied()
            .eq(themes.keys().map(String::as_str))
        {
            self.problem(
                LEGACY,
                "source theme IDs differ from the four cinematic legacy registrations",
            );
        }
        for (id, scene) in themes {
            if let Some(path) = self.field_path(LEGACY, &scene["wallpaper"], "wallpaper") {
                self.dimensions.insert(path, [1920, 1080]);
            }
            for role in ["hair", "cloak"] {
                let spec = &scene[role];
                let Some(path) = self.field_path(LEGACY, &spec["atlas"], "source atlas") else {
                    continue;
                };
                match (
                    numbers(&spec["grid"]),
                    numbers(&spec["rect"]),
                    positive(&spec["frame_count"]),
                    positive(&spec["period_ms"]),
                ) {
                    (Some([columns, rows]), Some([_, _, w, h]), Some(frames), Some(period))
                        if columns > 0
                            && rows > 0
                            && w > 0
                            && h > 0
                            && u64::from(columns) * u64::from(rows) >= u64::from(frames) =>
                    {
                        self.atlas(
                            path,
                            LEGACY,
                            [columns, rows],
                            frames,
                            Some(period),
                            Some([w, h]),
                        );
                    }
                    _ => self.problem(LEGACY, format!("{id}/{role} has invalid frame metadata")),
                }
            }
        }
    }

    fn generated_allowlist(
        &mut self,
        texts: &BTreeMap<String, Vec<u8>>,
        expected: &BTreeSet<String>,
    ) {
        let data = self.required(texts, ALLOW, None);
        let Some(paths) = data.as_array() else {
            self.problem(ALLOW, "expected an array of generated paths");
            return;
        };
        let mut actual = BTreeSet::new();
        for value in paths {
            if let Some(path) = self.field_path(ALLOW, value, "allowlist entry") {
                if !actual.insert(path.clone()) {
                    self.problem(ALLOW, format!("duplicate generated path {path}"));
                }
            }
        }
        for path in expected.difference(&actual) {
            self.problem(ALLOW, format!("missing generated path {path}"));
        }
        for path in actual.difference(expected) {
            self.problem(ALLOW, format!("unexpected generated path {path}"));
        }
    }

    fn registries(&mut self, texts: &BTreeMap<String, Vec<u8>>) {
        let registry = self.required(texts, ETERNAL, Some("TsukuyomiEternalArt"));
        let layouts = self.required(texts, SCENE, Some("TsukuyomiSceneArt"));
        let mut generated = BTreeSet::from([ETERNAL.to_owned()]);
        let mut ids = BTreeSet::new();
        for (group, legacy) in [("legacy", true), ("themes", false)] {
            let Some(records) = registry[group].as_object() else {
                self.problem(ETERNAL, format!("missing {group} registry"));
                continue;
            };
            if legacy && records.len() != 5 {
                self.problem(ETERNAL, "expected five legacy records");
            }
            if records.is_empty() {
                self.problem(ETERNAL, format!("empty {group} registry"));
            }
            for (key, record) in records {
                let (Some(id), Some(name)) = (record["id"].as_str(), record["name"].as_str())
                else {
                    self.problem(ETERNAL, format!("{key} requires an ID and name"));
                    continue;
                };
                if !id_ok(id)
                    || !ids.insert(id)
                    || (!legacy && id != key)
                    || (legacy
                        && !matches!(
                            (key.as_str(), id),
                            ("normal", "eclipse")
                                | ("night", "deep_night")
                                | ("forest", "konoha_woods")
                                | ("dusk", "amber_dusk")
                                | ("classic", "classic")
                        ))
                {
                    self.problem(ETERNAL, format!("{key} has an invalid or duplicate ID"));
                    continue;
                }
                let mut theme = Theme {
                    name: name.to_owned(),
                    key: key.clone(),
                    source_prefix: if id == "classic" {
                        String::new()
                    } else {
                        format!("themes/{id}/")
                    },
                    ..Theme::default()
                };
                if let Some(path) = self.field_path(ETERNAL, &record["thumbnail"], "thumbnail") {
                    let pack = if legacy { "legacy" } else { id };
                    if !path.starts_with(&format!("app/assets/eternal/{pack}/"))
                        || !path.ends_with(".jpg")
                    {
                        self.problem(
                            ETERNAL,
                            format!("{id} thumbnail is outside its production pack or is not JPEG"),
                        );
                    }
                    self.dimensions.insert(path.clone(), [320, 180]);
                    generated.insert(path.clone());
                    theme.thumbnail = path;
                }
                if legacy {
                    self.legacy(id, &layouts[id], &mut theme);
                } else {
                    self.eternal(id, record, &mut theme);
                    for path in &theme.prepared {
                        if !path.starts_with(&format!("app/assets/eternal/{id}/"))
                            || !path.ends_with(".jpg")
                        {
                            self.problem(
                                ETERNAL,
                                format!(
                                    "{id} wallpaper is outside its production pack or is not JPEG"
                                ),
                            );
                        }
                    }
                    self.source_pack(id, &theme, record, texts);
                    generated.extend(
                        theme
                            .prepared
                            .iter()
                            .chain(&theme.full.continuous)
                            .chain(&theme.full.events)
                            .cloned(),
                    );
                }
                for path in theme
                    .prepared
                    .iter()
                    .chain(&theme.full.continuous)
                    .chain(&theme.full.events)
                {
                    self.reference(if legacy { SCENE } else { ETERNAL }, path);
                }
                self.themes.insert(id.to_owned(), theme);
            }
        }
        for path in texts
            .keys()
            .filter(|p| p.starts_with("themes/") && p.ends_with("/manifest.json"))
        {
            if let Some(id) = path
                .strip_prefix("themes/")
                .and_then(|p| p.strip_suffix("/manifest.json"))
            {
                if !registry["themes"]
                    .as_object()
                    .is_some_and(|items| items.contains_key(id))
                {
                    self.problem(
                        path,
                        "source manifest has no generated Eternal Cycle record",
                    );
                }
            }
        }
        self.generated_allowlist(texts, &generated);
    }
}

/// Restrict literal discovery to well-known local file types and owners. Dynamic
/// runtime image families are accounted for by registries and the explicit rules.
fn json_paths(value: &Value, out: &mut Vec<String>) {
    match value {
        Value::Object(fields) => fields.values().for_each(|v| json_paths(v, out)),
        Value::Array(items) => items.iter().for_each(|v| json_paths(v, out)),
        Value::String(value)
            if !value.contains([' ', '{', '}', ':'])
                && matches!(
                    value.rsplit_once('.').map(|(_, ext)| ext),
                    Some("png" | "jpg" | "jpeg" | "woff" | "json" | "md" | "txt")
                ) =>
        {
            out.push(value.clone())
        }
        _ => {}
    }
}

pub fn load(texts: &BTreeMap<String, Vec<u8>>) -> Project {
    let mut project = Project::default();
    project.registries(texts);
    project.source_atlases(texts);
    for owner in [
        LEGACY,
        "themes/legacy/asset-manifest.json",
        "themes/legacy/asset_manifest.json",
        "themes/legacy/assets.json",
        "themes/legacy/layer_manifest.json",
    ] {
        if let Ok(data) = parse(texts, owner, None) {
            let mut paths = Vec::new();
            json_paths(&data, &mut paths);
            for value in paths {
                project.add_path(owner, &value);
            }
        } else if owner != LEGACY {
            project.problem(owner, "missing or invalid legacy source manifest");
        }
    }

    // Quoted app-relative asset paths and document resource attributes. This
    // deliberately avoids interpreting or executing HTML, CSS, JS or Python.
    let assets = Regex::new(r#"["']((?:assets/)[a-zA-Z0-9_./-]+\.[a-zA-Z0-9]+)["']"#).unwrap();
    let attributes =
        Regex::new(r#"\b(?:src|href)="([^"]+\.(?:js|css|png|jpg|jpeg|woff|html))""#).unwrap();
    for (owner, bytes) in texts {
        if !owner.starts_with("app/")
            || owner[4..].contains('/')
            || owner == ALLOW
            || owner == ETERNAL
        {
            continue;
        }
        if let Ok(text) = std::str::from_utf8(bytes) {
            for values in assets
                .captures_iter(text)
                .chain(attributes.captures_iter(text))
            {
                project.add_path(owner, &values[1]);
            }
        }
    }
    for path in ["app/assets/open.png", "app/assets/close.png"] {
        // Constants from remote.js and the matching CSS frame size.
        project.reference("app/remote.js", path);
        project.atlas(
            path.to_owned(),
            "app/remote.js",
            [6, 2],
            12,
            Some(780),
            Some([256, 256]),
        );
    }
    project.atlas(
        "app/assets/weather-icons.png".to_owned(),
        "app/scene.css",
        [6, 1],
        6,
        None,
        Some([24, 24]),
    );

    // Classic source assets live in a shared legacy tree. Attribute the two
    // irises and the painted backing identified by the source pipeline.
    for path in CLASSIC_INPUTS {
        project.reference("tools/build-theme-assets.py", path);
    }
    for file in [
        "app/config.xml",
        "app/assets/eternal/fonts/OFL.txt",
        "app/assets/eternal/fonts/SOURCE.txt",
        "app/assets/konoha/branding/konoha-leaf-sigil.png",
    ] {
        project.reference("deploy.py", file);
    }
    project
}

/// Load the existing generated declarations for one effect, without walking the
/// source inventory. Reuse the rules that derive scene membership for Observatory.
pub(crate) fn forge_scene(
    root: &std::path::Path,
    path: &str,
) -> Result<(String, Theme, Vec<String>), String> {
    let [namespace, collection, id, file] = path
        .split('/')
        .collect::<Vec<_>>()
        .try_into()
        .map_err(|_| "expected an app-relative assets/eternal/<theme>/<effect>.png path")?;
    if namespace != "assets"
        || collection != "eternal"
        || !id_ok(id)
        || !file.strip_suffix(".png").is_some_and(id_ok)
    {
        return Err("expected an app-relative assets/eternal/<theme>/<effect>.png path".into());
    }
    let mut texts = BTreeMap::new();
    for metadata in [ETERNAL, ALLOW] {
        let bytes = crate::assets::local_file(root, metadata)
            .and_then(|file| crate::assets::read(&file))
            .map_err(|e| format!("{metadata}: {e}"))?;
        texts.insert(metadata.to_owned(), bytes);
    }
    let registry = parse(&texts, ETERNAL, Some("TsukuyomiEternalArt"))?;
    let allowlist = parse(&texts, ALLOW, None)?;
    let allowed = allowlist.as_array().ok_or("invalid generated allowlist")?;
    let record = &registry["themes"][id];
    if record["id"] != id {
        return Err(format!(
            "{id}: missing or inconsistent generated theme record"
        ));
    }
    let mut project = Project::default();
    let mut theme = Theme::default();
    project.eternal(id, record, &mut theme);
    if let Some(issue) = project.issues.first() {
        return Err(format!("{}: {}", issue.path, issue.detail));
    }
    let uses: Vec<_> = record["effects"]
        .as_array()
        .ok_or("missing effect array")?
        .iter()
        .filter(|effect| effect["texture"] == path)
        .filter_map(|effect| effect["id"].as_str().map(str::to_owned))
        .collect();
    let target = format!("app/{path}");
    if uses.is_empty()
        || (!theme.full.events.contains(&target) && !theme.full.continuous.contains(&target))
    {
        return Err(format!("{path}: no enabled effect uses this texture"));
    }
    let expected_wall = format!("app/assets/eternal/{id}/wallpaper.jpg");
    if theme.prepared.len() != 1 || !theme.prepared.contains(&expected_wall) {
        return Err(format!("{id}: unexpected wallpaper reference"));
    }
    for file in theme
        .prepared
        .iter()
        .chain(&theme.full.continuous)
        .chain(&theme.full.events)
    {
        let relative = file.strip_prefix("app/").ok_or("invalid scene reference")?;
        if allowed.iter().filter(|entry| *entry == relative).count() != 1 {
            return Err(format!("{relative}: expected exactly one allowlist entry"));
        }
    }
    Ok((id.to_owned(), theme, uses))
}

pub(crate) fn eclipse_atlas(root: &std::path::Path) -> Result<(Theme, [u32; 7]), String> {
    let bytes = crate::assets::local_file(root, SCENE)
        .and_then(|file| crate::assets::read(&file))
        .map_err(|e| format!("{SCENE}: {e}"))?;
    let registry = parse(
        &BTreeMap::from([(SCENE.to_owned(), bytes)]),
        SCENE,
        Some("TsukuyomiSceneArt"),
    )?;
    let record = &registry["eclipse"];
    let mut project = Project::default();
    let mut theme = Theme::default();
    project.legacy("eclipse", record, &mut theme);
    if let Some(issue) = project.issues.first() {
        return Err(issue.detail.clone());
    }
    let layout = numbers(&record["hair"]).ok_or("missing Eclipse hair layout")?;
    Ok((theme, layout))
}
