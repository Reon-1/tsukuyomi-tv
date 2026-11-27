#![forbid(unsafe_code)]

use kagami::{forge, illusion, inspect, Budgets, Report, Totals};
use std::io::{self, BufWriter, Write};
use std::path::PathBuf;
use std::process::ExitCode;

const USAGE: &str = "KAGAMI — TSUKUYOMI Asset Tools
Usage: kagami <scan|analyze|validate|compile|illusion> [--root PATH] [--json] [--max-texture-edge PX] [--max-scene-mib MIB]

  scan      Summarize application, source and per-theme asset inventory
  analyze   Show scene texture estimates, atlas occupancy and optimization candidates
  validate  Check images, references, registries and budgets. Exit 1 on validation errors
  compile   Crop an Eternal Cycle PNG or the Eclipse hair atlas
            kagami compile --asset APP_PATH --out-dir NEW_DIR [--dry-run] [--root PATH] [--json]
  illusion  Bake the registered Crimson Moon glow and haze
            kagami illusion --out-dir NEW_DIR [--dry-run] [--root PATH] [--json]
            kagami illusion --verify BUNDLE [--root PATH]
  --root    Repository root, or KAGAMI_ROOT. Defaults to the nearest ancestor with app/ and themes/
  --json    Write the full versioned report to stdout
  --max-texture-edge  Maximum runtime image width or height (default: 2048)
  --max-scene-mib     Maximum Light or Full active scene estimate, in whole MiB (default: 21)";

#[derive(Clone, Copy)]
enum Command {
    Scan,
    Analyze,
    Validate,
    Compile,
    Illusion,
}

enum Illusion {
    Bake(PathBuf, bool),
    Verify(PathBuf),
}

struct Options {
    command: Command,
    root: PathBuf,
    json: bool,
    budgets: Budgets,
    compile: Option<(String, PathBuf, bool)>,
    illusion: Option<Illusion>,
}

fn positive<T: std::str::FromStr + Default + PartialOrd>(
    value: &str,
    flag: &str,
) -> Result<T, String> {
    value
        .parse::<T>()
        .ok()
        .filter(|v| *v > T::default())
        .ok_or_else(|| format!("{flag} requires a positive integer"))
}

fn options(mut args: impl Iterator<Item = std::ffi::OsString>) -> Result<Option<Options>, String> {
    let Some(arg) = args.next() else {
        return Ok(None);
    };
    let command = match arg.to_str() {
        Some("scan") => Command::Scan,
        Some("analyze") => Command::Analyze,
        Some("validate") => Command::Validate,
        Some("compile") => Command::Compile,
        Some("illusion") => Command::Illusion,
        Some("-h" | "--help") => return Ok(None),
        _ => return Err(format!("unknown command {arg:?}")),
    };
    let mut json = false;
    let mut root = None;
    let mut budgets = Budgets::default();
    let (mut asset, mut out_dir, mut verify, mut dry_run) = (None, None, None, false);
    while let Some(arg) = args.next() {
        let flag = arg.to_str().ok_or("options must be UTF-8")?;
        match flag {
            "-h" | "--help" => return Ok(None),
            "--json" => json = true,
            "--root" => root = Some(PathBuf::from(args.next().ok_or("--root requires a path")?)),
            "--asset" if matches!(command, Command::Compile) => {
                asset = Some(
                    args.next()
                        .and_then(|value| value.into_string().ok())
                        .ok_or("--asset requires a UTF-8 app-relative path")?,
                );
            }
            "--out-dir" if matches!(command, Command::Compile | Command::Illusion) => {
                out_dir = Some(PathBuf::from(
                    args.next().ok_or("--out-dir requires a new directory")?,
                ));
            }
            "--verify" if matches!(command, Command::Illusion) => {
                verify = Some(PathBuf::from(
                    args.next().ok_or("--verify requires a bundle directory")?,
                ));
            }
            "--dry-run" if matches!(command, Command::Compile | Command::Illusion) => {
                dry_run = true
            }
            "--max-texture-edge" | "--max-scene-mib" if !matches!(command, Command::Illusion) => {
                let n = args
                    .next()
                    .ok_or_else(|| format!("{flag} requires a value"))?;
                let n = n.to_str().ok_or("budget must be UTF-8")?;
                if flag == "--max-texture-edge" {
                    budgets.max_texture_edge = positive(n, flag)?;
                } else {
                    budgets.max_scene_rgba_bytes = positive::<u64>(n, flag)?
                        .checked_mul(1024 * 1024)
                        .ok_or("scene budget exceeds the supported range")?;
                }
            }
            _ => return Err(format!("unknown option {flag}")),
        }
    }
    let root = if let Some(root) = root.or_else(|| {
        std::env::var_os("KAGAMI_ROOT")
            .filter(|p| !p.is_empty())
            .map(PathBuf::from)
    }) {
        root
    } else {
        std::env::current_dir()
            .map_err(|e| e.to_string())?
            .ancestors()
            .find(|p| p.join("app").is_dir() && p.join("themes").is_dir())
            .map(PathBuf::from)
            .ok_or("could not find app/ and themes/ above the current directory; supply --root")?
    };
    let root = root
        .canonicalize()
        .map_err(|e| format!("{}: {e}", root.display()))?;
    let illusion = if matches!(command, Command::Illusion) {
        Some(match verify {
            Some(path) if out_dir.is_none() && !dry_run && !json => Illusion::Verify(path),
            Some(_) => {
                return Err(
                    "--verify cannot be combined with --out-dir, --dry-run or --json".into(),
                )
            }
            None => Illusion::Bake(
                out_dir
                    .take()
                    .ok_or("illusion requires --out-dir or --verify")?,
                dry_run,
            ),
        })
    } else {
        None
    };
    let compile = if matches!(command, Command::Compile) {
        Some((
            asset.ok_or("compile requires --asset")?,
            out_dir.ok_or("compile requires --out-dir")?,
            dry_run,
        ))
    } else {
        None
    };
    Ok(Some(Options {
        command,
        root,
        json,
        budgets,
        compile,
        illusion,
    }))
}

fn mib(bytes: u64) -> f64 {
    bytes as f64 / (1024.0 * 1024.0)
}

fn inventory(out: &mut impl Write, label: &str, totals: &Totals) -> io::Result<()> {
    writeln!(
        out,
        "{label:<24} {:>3} files, {:>3} images, {:>6.2} MiB files, {:>7.2} MiB decoded RGBA",
        totals.files,
        totals.images,
        mib(totals.file_bytes),
        mib(totals.rgba_bytes)
    )
}

fn human(out: &mut impl Write, report: &Report, command: Command) -> io::Result<()> {
    writeln!(
        out,
        "KAGAMI v{} — {} themes",
        env!("CARGO_PKG_VERSION"),
        report.themes.len()
    )?;
    if !matches!(command, Command::Validate) {
        inventory(out, "Application inventory", &report.app_inventory)?;
        inventory(
            out,
            "Theme source inventory",
            &report.theme_source_inventory,
        )?;
        inventory(
            out,
            "Known runtime references",
            &report.known_runtime_inventory,
        )?;
        writeln!(
            out,
            "\n{:24} {:>10} {:>10} {:>10} {:>10} {:>10}",
            "Theme", "Src MiB", "Art MiB", "Static", "Light", "Full"
        )?;
        for theme in &report.themes {
            writeln!(
                out,
                "{:24} {:10.2} {:10.2} {:10.2} {:10.2} {:10.2}",
                theme.name,
                mib(theme.source.file_bytes),
                mib(theme.runtime_inventory.rgba_bytes),
                mib(theme.static_rgba_bytes),
                mib(theme.light.peak_with_one_event_rgba_bytes),
                mib(theme.full.peak_with_one_event_rgba_bytes)
            )?;
        }
        writeln!(out, "Art sums all theme textures including the picker thumbnail. Static, Light and Full are scene RGBA estimates in MiB.")?;
    }
    if matches!(command, Command::Analyze) {
        let extra = report
            .duplicates
            .iter()
            .map(|group| group.extra_file_bytes)
            .sum();
        let peak = report
            .themes
            .iter()
            .max_by_key(|theme| theme.full.peak_preparing_another_scene_rgba_bytes);
        writeln!(
            out,
            "\n{} exact duplicate groups ({:.2} MiB extra file bytes across both trees)",
            report.duplicates.len(),
            mib(extra)
        )?;
        if let Some(theme) = peak {
            writeln!(
                out,
                "Largest modeled prepare overlap: {} Full, {:.2} MiB",
                theme.name,
                mib(theme.full.peak_preparing_another_scene_rgba_bytes)
            )?;
        }
        writeln!(
            out,
            "{} known atlases and {} unreferenced image candidates",
            report.atlases.len(),
            report.unreferenced_candidates.len()
        )?;
        writeln!(
            out,
            "\nLargest modeled runtime texture savings per candidate (MiB RGBA)"
        )?;
        for item in report
            .opportunities
            .iter()
            .filter(|item| item.app_runtime_reference)
            .take(10)
        {
            writeln!(
                out,
                "  {:6.3}  {:26} {}",
                mib(item.rgba_bytes_saved),
                item.kind,
                item.path
            )?;
        }
        let mut sheets: Vec<_> = report
            .atlases
            .iter()
            .filter(|a| a.path.starts_with("app/"))
            .filter_map(|a| {
                let texture = report.assets.get(&a.path)?.image.as_ref()?;
                let atlas = texture.atlases.first()?;
                Some((&a.path, texture, atlas))
            })
            .collect();
        sheets.sort_by_key(|(path, texture, _)| (std::cmp::Reverse(texture.rgba_bytes), *path));
        writeln!(
            out,
            "\nLargest runtime sheets (alpha occupancy, ideal cell area before packing)"
        )?;
        for (path, texture, atlas) in sheets.into_iter().take(5) {
            if let (Some(alpha), Some(tight)) = (&texture.alpha, atlas.tight_cell_rgba_bytes) {
                writeln!(
                    out,
                    "  {:5.1}% alpha, {:5.2}/{:5.2} MiB tight/total, {}×{} cells  {path}",
                    alpha.nonzero_pixels as f64 * 400.0 / texture.rgba_bytes as f64,
                    mib(tight),
                    mib(texture.rgba_bytes),
                    atlas.grid[0],
                    atlas.grid[1]
                )?;
            }
        }
        writeln!(out)?;
        for assumption in report.assumptions {
            writeln!(out, "  {assumption}")?;
        }
    }
    writeln!(
        out,
        "\n{} errors, {} warnings (edge {} px, scene {:.2} MiB)",
        report.errors(),
        report.issues.len() - report.errors(),
        report.budgets.max_texture_edge,
        mib(report.budgets.max_scene_rgba_bytes)
    )?;
    if !matches!(command, Command::Scan) {
        for issue in &report.issues {
            writeln!(
                out,
                "{:?} [{}] {} — {}",
                issue.severity, issue.code, issue.path, issue.detail
            )?;
        }
    }
    Ok(())
}

fn compile_result(
    options: &Options,
    asset: &str,
    out_dir: &std::path::Path,
    dry_run: bool,
    manifest: &impl serde::Serialize,
    (original, output): (&forge::Raster, &forge::Raster),
    saved: u64,
) -> Result<(), String> {
    if options.json {
        let mut out = io::stdout().lock();
        serde_json::to_writer_pretty(&mut out, manifest).map_err(|e| e.to_string())?;
        writeln!(out).map_err(|e| e.to_string())?;
    } else {
        let [ow, oh] = original.size;
        let [w, h] = output.size;
        println!("{} {asset}: {ow}×{oh} → {w}×{h}, {} → {} encoded bytes, {saved} estimated RGBA bytes saved",
            if dry_run { "Dry run" } else { "Compiled" }, original.file_bytes, output.file_bytes);
        if !dry_run {
            println!("Bundle: {}", out_dir.display());
        }
    }
    Ok(())
}

fn run() -> Result<ExitCode, String> {
    // Handle version here so it emits exactly one line.
    let mut args = std::env::args_os().skip(1).peekable();
    if args
        .peek()
        .is_some_and(|arg| arg == "--version" || arg == "-V")
    {
        println!("kagami {}", env!("CARGO_PKG_VERSION"));
        return Ok(ExitCode::SUCCESS);
    }
    let Some(options) = options(args)? else {
        println!("{USAGE}");
        return Ok(ExitCode::SUCCESS);
    };
    if let Some(Illusion::Verify(bundle)) = &options.illusion {
        illusion::verify_bundle(&options.root, bundle)?;
        println!("Crimson Moon Illusion bundle matches the deterministic bake.");
        return Ok(ExitCode::SUCCESS);
    }
    if let Some(Illusion::Bake(out_dir, dry_run)) = &options.illusion {
        let manifest = illusion::compile(&options.root, out_dir, *dry_run)?;
        if options.json {
            println!(
                "{}",
                serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?
            );
        } else if *dry_run {
            println!("Crimson Moon Illusion bake passed geometry and residency checks (dry run).");
        } else {
            println!(
                "Crimson Moon Illusion bundle written to {}",
                out_dir.display()
            );
        }
        return Ok(ExitCode::SUCCESS);
    }
    if let Some((asset, out_dir, dry_run)) = &options.compile {
        let dry_run = *dry_run;
        if asset == forge::ECLIPSE_HAIR {
            let manifest = forge::compile_atlas(&options.root, out_dir, dry_run, options.budgets)?;
            compile_result(
                &options,
                asset,
                out_dir,
                dry_run,
                &manifest,
                (&manifest.original, &manifest.output),
                manifest.rgba_bytes_saved,
            )?;
        } else {
            let manifest = forge::compile(&options.root, asset, out_dir, dry_run, options.budgets)?;
            compile_result(
                &options,
                asset,
                out_dir,
                dry_run,
                &manifest,
                (&manifest.original, &manifest.output),
                manifest.rgba_bytes_saved,
            )?;
        }
        return Ok(ExitCode::SUCCESS);
    }
    let report = inspect(&options.root, options.budgets)
        .map_err(|e| format!("{}: {e}", options.root.display()))?;
    let mut out = BufWriter::new(io::stdout().lock());
    if options.json {
        serde_json::to_writer_pretty(&mut out, &report).map_err(|e| e.to_string())?;
        writeln!(out).map_err(|e| e.to_string())?;
    } else {
        human(&mut out, &report, options.command).map_err(|e| e.to_string())?;
    }
    out.flush().map_err(|e| e.to_string())?;
    Ok(
        if matches!(options.command, Command::Validate) && report.errors() > 0 {
            ExitCode::from(1)
        } else {
            ExitCode::SUCCESS
        },
    )
}

fn main() -> ExitCode {
    match run() {
        Ok(code) => code,
        Err(e) => {
            eprintln!("kagami: {e}");
            ExitCode::from(2)
        }
    }
}
