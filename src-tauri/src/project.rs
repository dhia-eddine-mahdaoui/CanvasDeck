use serde_json::{json, Value};
use std::{
    collections::BTreeSet,
    fs,
    io::Read,
    path::{Component, Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};

fn err(e: std::io::Error) -> String {
    e.to_string()
}

fn linked(m: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes() & 0x400 != 0 {
            return true;
        }
    }
    m.is_symlink()
}

pub(crate) fn workspace(raw: &str) -> Result<PathBuf, String> {
    let path = Path::new(raw);
    if raw.trim().is_empty() || path.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("Choose a project directory without parent traversal".into());
    }
    let absolute = if path.is_absolute() {
        path.to_owned()
    } else {
        std::env::current_dir().map_err(err)?.join(path)
    };
    for p in absolute.ancestors().filter(|p| p.is_absolute()) {
        let m = fs::symlink_metadata(p).map_err(err)?;
        if linked(&m) || !m.is_dir() {
            return Err("Choose a real directory without links".into());
        }
    }
    absolute.canonicalize().map_err(err)
}

fn relative(root: &Path, p: &Path) -> String {
    p.strip_prefix(root)
        .unwrap()
        .to_string_lossy()
        .replace('\\', "/")
}

pub(crate) fn read(p: &Path) -> Option<String> {
    let m = fs::symlink_metadata(p).ok()?;
    if linked(&m) || !m.is_file() || m.len() > 1_048_576 {
        return None;
    }
    let mut text = String::new();
    fs::File::open(p)
        .ok()?
        .take(1_048_577)
        .read_to_string(&mut text)
        .ok()?;
    (text.len() <= 1_048_576).then_some(text)
}

fn prop(text: &str, key: &str) -> Option<String> {
    let doc = serde_yaml::from_str::<serde_yaml::Value>(text).ok()?;
    doc.get(key)?.as_str().map(String::from)
}

#[derive(Default)]
struct Scan {
    themes: Vec<Value>,
    fields: BTreeSet<String>,
    tokens: BTreeSet<String>,
    visited: usize,
    bytes: usize,
    incomplete: bool,
}

const MIB: usize = 1024 * 1024;
fn mime(ext: &str) -> Option<&'static str> {
    Some(match ext {
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "avif" => "image/avif",
        "ico" => "image/x-icon",
        _ => return None,
    })
}

impl Scan {
    fn skip(&mut self, theme: Option<usize>) {
        self.incomplete = true;
        if let Some(i) = theme {
            self.themes[i]["incomplete"] = json!(true);
        }
    }
    fn reserve(&mut self, amount: usize, theme: Option<usize>) -> bool {
        if amount > 64 * MIB - self.bytes {
            self.skip(theme);
            return false;
        }
        self.bytes += amount;
        true
    }
    fn load(
        &mut self,
        path: &Path,
        theme: Option<usize>,
        limit: usize,
        binary: Option<&str>,
    ) -> Option<String> {
        use base64::{engine::general_purpose::STANDARD, Engine};
        let result = (|| {
            let m = fs::symlink_metadata(path).ok()?;
            if linked(&m)
                || !m.is_file()
                || m.len() > limit as u64
                || m.len() > (64 * MIB - self.bytes) as u64
            {
                return None;
            }
            let mut data = Vec::new();
            fs::File::open(path)
                .ok()?
                .take((limit + 1) as u64)
                .read_to_end(&mut data)
                .ok()?;
            if data.len() > limit {
                return None;
            }
            let text = match binary {
                Some(kind) => format!("data:{kind};base64,{}", STANDARD.encode(data)),
                None => String::from_utf8(data).ok()?,
            };
            self.reserve(text.len() + 64, theme).then_some(text)
        })();
        if result.is_none() {
            self.skip(theme);
        }
        result
    }
    fn visit(
        &mut self,
        root: &Path,
        dir: &Path,
        parent: Option<usize>,
        depth: usize,
    ) -> Result<(), String> {
        if depth > 24 {
            self.skip(parent);
            return Ok(());
        }
        let mut files = Vec::new();
        let mut dirs = Vec::new();
        let mut missed = false;
        for entry in fs::read_dir(dir).map_err(err)? {
            self.visited += 1;
            if self.visited > 100_000 {
                return Err("Select a smaller Drupal project or theme".into());
            }
            let entry = entry.map_err(err)?;
            let Ok(name) = entry.file_name().into_string() else {
                missed = true;
                continue;
            };
            if name.starts_with('.') {
                continue;
            }
            let path = entry.path();
            let Ok(m) = fs::symlink_metadata(&path) else {
                missed = true;
                continue;
            };
            if linked(&m) {
                missed = true;
                continue;
            }
            if m.is_dir() {
                if !SKIP_DIRS.contains(&name.as_str()) {
                    dirs.push(path)
                }
            } else if m.is_file() {
                files.push((name, path));
            }
        }
        dirs.sort();
        files.sort();
        let mut theme = parent;
        for (name, path) in &files {
            let Some(id) = name.strip_suffix(".info.yml") else {
                continue;
            };
            let Some(info) = self.load(path, parent, MIB, None) else {
                continue;
            };
            if prop(&info, "type").as_deref() == Some("theme") {
                let i = self.themes.len();
                theme = Some(i);
                let label = prop(&info, "name").unwrap_or_else(|| id.into());
                let rel = relative(root, dir);
                if !self.reserve(label.len() + rel.len() + id.len() + 256, parent) {
                    return Ok(());
                }
                self.themes.push(json!({"id":id,"name":label,"path":rel,"components":[],"styles":{},"files":{},"librariesYaml":"","incomplete":false}));
                self.themes[i]["info"] = Value::String(info);
                let libs = dir.join(format!("{id}.libraries.yml"));
                if !matches!(fs::symlink_metadata(&libs),Err(e) if e.kind()==std::io::ErrorKind::NotFound)
                {
                    if let Some(value) = self.load(&libs, theme, MIB, None) {
                        self.themes[i]["librariesYaml"] = Value::String(value)
                    }
                }
                break;
            }
        }
        if missed {
            self.skip(theme)
        }
        let rel = relative(root, dir);
        let prefix = theme
            .map(|i| {
                let base = self.themes[i]["path"].as_str().unwrap();
                let sub = rel.strip_prefix(base).unwrap().trim_start_matches('/');
                if sub.is_empty() {
                    String::new()
                } else {
                    format!("{sub}/")
                }
            })
            .unwrap_or_default();
        for (name, path) in &files {
            if name.ends_with(".yml")
                && (name.starts_with("field.field.") || name.starts_with("field.storage."))
            {
                if let Some(field) = self
                    .load(path, theme, MIB, None)
                    .and_then(|s| prop(&s, "field_name"))
                {
                    self.fields.insert(field);
                }
            }
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            let binary = mime(&ext);
            let css = ext == "css";
            if !css
                && (theme.is_none()
                    || (binary.is_none() && !matches!(ext.as_str(), "svg" | "twig")))
            {
                continue;
            }
            let Some(data) = self.load(path, theme, if css { 8 * MIB } else { MIB }, binary) else {
                continue;
            };
            if css {
                for tail in data.split("--").skip(1) {
                    let token = tail
                        .split(|c: char| !c.is_ascii_alphanumeric() && c != '-' && c != '_')
                        .next()
                        .unwrap_or("");
                    if token.len() <= 256
                        && !token.is_empty()
                        && tail[token.len()..].trim_start().starts_with(':')
                    {
                        if self.tokens.len() >= 16384 {
                            self.skip(theme);
                            break;
                        }
                        self.tokens.insert(format!("--{token}"));
                    }
                }
            }
            if let Some(i) = theme {
                let key = format!("{prefix}{name}");
                if self.reserve(key.len(), theme) {
                    self.themes[i][if css { "styles" } else { "files" }][key] = Value::String(data);
                }
            }
        }
        if let Some(i) = theme {
            for (name, path) in files {
                let Some(id) = name.strip_suffix(".component.yml") else {
                    continue;
                };
                let Some(yaml) = self.load(&path, theme, MIB, None) else {
                    continue;
                };
                let Some(twig) = self.themes[i]["files"]
                    .get(format!("{prefix}{id}.twig"))
                    .and_then(Value::as_str)
                else {
                    self.skip(theme);
                    continue;
                };
                let css = match self.themes[i]["styles"]
                    .get(format!("{prefix}{id}.css"))
                    .and_then(Value::as_str)
                {
                    Some(css) => css,
                    None if matches!(fs::symlink_metadata(dir.join(format!("{id}.css"))),Err(e) if e.kind()==std::io::ErrorKind::NotFound) => {
                        ""
                    }
                    None => {
                        self.skip(theme);
                        continue;
                    }
                };
                let size = twig.len() + css.len() + id.len() + rel.len() + 128;
                if size > 64 * MIB - self.bytes {
                    self.skip(theme);
                    continue;
                }
                self.bytes += size;
                let mut component = json!({"name":id,"path":rel,"twig":twig,"css":css});
                component["yaml"] = Value::String(yaml);
                self.themes[i]["components"]
                    .as_array_mut()
                    .unwrap()
                    .push(component);
            }
        }
        for sub in dirs {
            self.visit(root, &sub, theme, depth + 1)?;
        }
        Ok(())
    }
}
pub fn discover(root: &str) -> Result<Value, String> {
    let base = workspace(root)?;
    let marker = |s: &str| fs::symlink_metadata(base.join(s)).is_ok_and(|m| !linked(&m));
    let mut scan = Scan::default();
    scan.visit(&base, &base, None, 0)?;
    let environment = if marker(".ddev") {
        "DDEV"
    } else if marker(".docksal") {
        "Docksal"
    } else if scan.themes.iter().any(|t| t["path"] == "") {
        "Drupal theme"
    } else if marker("web") || marker("core") || !scan.themes.is_empty() {
        "Local Drupal"
    } else {
        "Workspace"
    };
    let display = base.to_string_lossy();
    let display = display.strip_prefix(r"\\?\").unwrap_or(&display);
    let mut result = json!({"root":display,"environment":environment,"fields":scan.fields,"tokens":scan.tokens,"incomplete":scan.incomplete});
    result["themes"] = Value::Array(scan.themes);
    Ok(result)
}

#[cfg(windows)]
static NEXT: AtomicU64 = AtomicU64::new(0);

/// Where MCP proposals for a project wait for review. Local projects keep
/// them in `<root>/.canvasdeck-inbox`; SSH projects in the app's data folder,
/// one folder per host and path, so nothing is written to the server.
pub(crate) fn inbox_dir(root: &str, host: &str) -> Result<PathBuf, String> {
    if host.is_empty() {
        return Ok(Path::new(root).join(".canvasdeck-inbox"));
    }
    let data = data_dir()?;
    let hash = fnv(FNV_SEED, format!("{host}\0{root}").as_bytes());
    let label: String = host
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .take(40)
        .collect();
    Ok(data.join("inbox").join(format!("{label}-{hash:016x}")))
}

pub(crate) fn check_component(slug: &str, yaml: &str) -> Result<(), String> {
    if slug.len() > 80
        || !slug.starts_with(|c: char| c.is_ascii_lowercase())
        || !slug
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-' || c == b'_')
        || matches!(slug, "con" | "prn" | "aux" | "nul")
        || (slug.len() == 4
            && (slug.starts_with("com") || slug.starts_with("lpt"))
            && slug.as_bytes()[3].is_ascii_digit())
    {
        return Err("Use a valid lowercase component machine name".into());
    }
    let doc = serde_yaml::from_str::<serde_yaml::Value>(yaml).map_err(|e| e.to_string())?;
    if !doc.is_mapping() {
        return Err("Component YAML must be a mapping".into());
    }
    Ok(())
}

pub fn export_component(
    root: &str,
    theme: &str,
    slug: &str,
    yaml: &str,
    twig: &str,
    css: &str,
) -> Result<String, String> {
    check_component(slug, yaml)?;
    let base = workspace(root)?;
    let mut dir = base.clone();
    if !theme.is_empty() {
        if theme.split('/').any(|s| {
            s.is_empty()
                || s == "."
                || s == ".."
                || s.contains('\\')
                || s.contains(':')
                || s.ends_with('.')
                || s.ends_with(' ')
        }) {
            return Err("Invalid theme path".into());
        }
        for part in theme.split('/') {
            dir.push(part);
            let m = fs::symlink_metadata(&dir).map_err(err)?;
            if linked(&m) || !m.is_dir() {
                return Err("Unsafe theme directory".into());
            }
        }
        if !fs::read_dir(&dir).map_err(err)?.flatten().any(|f| {
            f.file_name().to_string_lossy().ends_with(".info.yml")
                && read(&f.path()).and_then(|s| prop(&s, "type")).as_deref() == Some("theme")
        }) {
            return Err("Choose an existing Drupal theme".into());
        }
    }
    dir.push("components");
    match fs::create_dir(&dir) {
        Err(e) if e.kind() != std::io::ErrorKind::AlreadyExists => return Err(err(e)),
        _ => {}
    }
    let m = fs::symlink_metadata(&dir).map_err(err)?;
    if linked(&m) || !m.is_dir() || !dir.canonicalize().map_err(err)?.starts_with(&base) {
        return Err("Unsafe components directory".into());
    }
    let dest = dir.join(slug);
    if fs::symlink_metadata(&dest).is_ok() {
        return Err("Component already exists".into());
    }
    #[cfg(windows)]
    let stage = dir.join(format!(
        ".canvasdeck-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    #[cfg(not(windows))]
    let stage = dest.clone();
    fs::create_dir(&stage).map_err(err)?;
    let mut created = Vec::new();
    let result = (|| {
        use std::io::Write;
        for (ext, text) in [("component.yml", yaml), ("twig", twig), ("css", css)] {
            if ext == "css" && text.trim().is_empty() {
                continue;
            }
            let path = stage.join(format!("{slug}.{ext}"));
            let mut file = fs::File::create_new(&path)?;
            created.push(path);
            file.write_all(text.as_bytes())?;
            file.sync_all()?;
        }
        #[cfg(windows)]
        fs::rename(&stage, &dest)?;
        Ok::<(), std::io::Error>(())
    })();
    if let Err(e) = result {
        for path in created {
            let _ = fs::remove_file(path);
        }
        let _ = fs::remove_dir(&stage);
        return Err(err(e));
    }
    Ok(relative(&base, &dest))
}

/// Directories no scan or watch descends into.
const SKIP_DIRS: [&str; 7] = [
    "vendor",
    "node_modules",
    "core",
    "target",
    "files",
    "cache",
    "tests",
];

const FNV_SEED: u64 = 0xcbf29ce484222325;
fn fnv(mut hash: u64, bytes: &[u8]) -> u64 {
    for b in bytes {
        hash = (hash ^ *b as u64).wrapping_mul(0x100000001b3);
    }
    hash
}

/// The app's local data folder (`CANVASDECK_DATA_DIR` overrides it).
pub(crate) fn data_dir() -> Result<PathBuf, String> {
    Ok(match std::env::var_os("CANVASDECK_DATA_DIR") {
        Some(dir) => PathBuf::from(dir),
        None => PathBuf::from(
            std::env::var_os("LOCALAPPDATA").ok_or("Cannot locate the app data folder")?,
        )
        .join("com.canvasdeck.studio"),
    })
}

static TEMP: AtomicU64 = AtomicU64::new(0);

const CHANGED_ON_DISK: &str =
    "The files changed on disk since you opened this draft. Check again, then reapply.";

/// Current text of a component file, `None` if it does not exist.
fn current(path: &Path) -> Result<Option<String>, String> {
    match fs::symlink_metadata(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(err(e)),
        Ok(m) if linked(&m) || !m.is_file() => Err("Unsafe component file".into()),
        Ok(_) => read(path)
            .map(Some)
            .ok_or_else(|| "Cannot read the component file".into()),
    }
}

/// Write `text` to `path` through a temporary file in the same directory.
fn write_atomic(path: &Path, text: &str) -> Result<(), String> {
    use std::io::Write;
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    let temp = path.with_file_name(format!(
        ".{name}.canvasdeck-{}-{}.tmp",
        std::process::id(),
        TEMP.fetch_add(1, Ordering::Relaxed)
    ));
    let result = (|| {
        let mut file = fs::File::create_new(&temp)?;
        file.write_all(text.as_bytes())?;
        file.sync_all()?;
        drop(file);
        fs::rename(&temp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result.map_err(err)
}

/// Overwrite an existing local component's files with an edited draft, after
/// checking nothing changed on disk since the draft was opened. The previous
/// files are copied to `<data>/backups/<project>-<hash>/<slug>-<ms>/` first.
pub fn apply_local(
    root: &str,
    dir: &str,
    slug: &str,
    yaml: &str,
    twig: &str,
    css: &str,
    expected: &Value,
) -> Result<Value, String> {
    apply_local_in(&data_dir()?, root, dir, slug, yaml, twig, css, expected)
}

#[allow(clippy::too_many_arguments)]
fn apply_local_in(
    data: &Path,
    root: &str,
    dir: &str,
    slug: &str,
    yaml: &str,
    twig: &str,
    css: &str,
    expected: &Value,
) -> Result<Value, String> {
    check_component(slug, yaml)?;
    let Some(want) = ["yaml", "twig", "css"]
        .iter()
        .map(|k| expected[*k].as_str())
        .collect::<Option<Vec<_>>>()
    else {
        return Err("Expected the original yaml, twig and css".into());
    };
    let base = workspace(root)?;
    if dir.is_empty()
        || dir.split(['/', '\\']).any(|s| {
            s.is_empty()
                || s == "."
                || s == ".."
                || s.contains(':')
                || s.ends_with('.')
                || s.ends_with(' ')
        })
    {
        return Err("Invalid component directory".into());
    }
    let mut target = base.clone();
    for part in dir.split(['/', '\\']) {
        target.push(part);
        let m = fs::symlink_metadata(&target)
            .map_err(|_| "The component directory no longer exists")?;
        if linked(&m) || !m.is_dir() {
            return Err("Unsafe component directory".into());
        }
    }
    if !target.canonicalize().map_err(err)?.starts_with(&base) {
        return Err("Unsafe component directory".into());
    }
    let files = [
        (format!("{slug}.component.yml"), yaml),
        (format!("{slug}.twig"), twig),
        (format!("{slug}.css"), css),
    ];
    let mut before = Vec::new();
    for (i, (name, _)) in files.iter().enumerate() {
        let now = current(&target.join(name))?;
        let same = match (&now, i) {
            (None, 2) => want[2].is_empty(),
            (Some(text), 2) if want[2].is_empty() => text.is_empty(),
            (Some(text), _) => text == want[i],
            (None, _) => false,
        };
        if !same {
            return Err(CHANGED_ON_DISK.into());
        }
        before.push(now);
    }

    let label: String = base
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .take(40)
        .collect();
    let hash = fnv(FNV_SEED, base.to_string_lossy().as_bytes());
    let ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();
    let project = data.join("backups").join(format!("{label}-{hash:016x}"));
    fs::create_dir_all(&project).map_err(err)?;
    let mut backup = project.join(format!("{slug}-{ms}"));
    let mut n = 1;
    while let Err(e) = fs::create_dir(&backup) {
        if e.kind() != std::io::ErrorKind::AlreadyExists || n > 50 {
            return Err(err(e));
        }
        backup = project.join(format!("{slug}-{ms}-{n}"));
        n += 1;
    }
    for ((name, _), old) in files.iter().zip(&before) {
        if let Some(text) = old {
            fs::write(backup.join(name), text).map_err(err)?;
        }
    }

    let mut written = Vec::new();
    let mut removed = Vec::new();
    for ((name, text), old) in files.iter().zip(&before) {
        let path = target.join(name);
        if name.ends_with(".css") && text.is_empty() {
            if old.is_some() {
                fs::remove_file(&path).map_err(err)?;
                removed.push(name.clone());
            }
            continue;
        }
        if old.as_deref() == Some(*text) {
            continue;
        }
        write_atomic(&path, text)?;
        written.push(name.clone());
    }
    let shown = backup.to_string_lossy();
    Ok(json!({
        "backup": shown.strip_prefix(r"\\?\").unwrap_or(&shown),
        "written": written,
        "removed": removed,
    }))
}

/// A cheap fingerprint of the component-related files under `root` (path,
/// size and modification time), to notice edits made outside CanvasDeck.
pub fn fingerprint(root: &str) -> Result<String, String> {
    const SUFFIXES: [&str; 5] = [
        ".component.yml",
        ".twig",
        ".css",
        ".info.yml",
        ".libraries.yml",
    ];
    let base = workspace(root)?;
    let mut hash = FNV_SEED;
    let mut files = 0u64;
    let mut visited = 0usize;
    let mut stack = vec![(base.clone(), 0usize)];
    'walk: while let Some((dir, depth)) = stack.pop() {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        let mut names: Vec<_> = entries
            .flatten()
            .filter_map(|e| e.file_name().into_string().ok())
            .filter(|n| !n.starts_with('.'))
            .collect();
        names.sort_unstable();
        for name in names {
            visited += 1;
            if visited > 100_000 {
                hash = fnv(hash, b"\0truncated");
                break 'walk;
            }
            let path = dir.join(&name);
            let Ok(m) = fs::symlink_metadata(&path) else {
                continue;
            };
            if linked(&m) {
                continue;
            }
            if m.is_dir() {
                if depth < 24 && !SKIP_DIRS.contains(&name.as_str()) {
                    stack.push((path, depth + 1));
                }
            } else if m.is_file() && SUFFIXES.iter().any(|s| name.ends_with(s)) {
                let modified = m
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map_or(0, |d| d.as_nanos());
                hash = fnv(hash, relative(&base, &path).as_bytes());
                hash = fnv(hash, format!("\0{}\0{modified}\0", m.len()).as_bytes());
                files += 1;
            }
        }
    }
    Ok(format!("{files}-{hash:016x}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn apply_local_backs_up_and_refuses_stale_drafts() {
        let root = std::env::temp_dir().join(format!("canvasdeck-apply-{}", std::process::id()));
        let data = root.join("data");
        let project = root.join("project");
        let comp = project.join("themes/demo/components/card");
        fs::create_dir_all(&comp).unwrap();
        fs::create_dir_all(&data).unwrap();
        fs::write(comp.join("card.component.yml"), "name: Card").unwrap();
        fs::write(comp.join("card.twig"), "{{ title }}").unwrap();
        fs::write(comp.join("card.css"), ".card{}").unwrap();
        let p = project.to_str().unwrap();
        let d = "themes/demo/components/card";
        let old = json!({"yaml":"name: Card","twig":"{{ title }}","css":".card{}"});
        let snapshot = || {
            ["card.component.yml", "card.twig", "card.css"]
                .map(|f| fs::read_to_string(comp.join(f)).unwrap_or_default())
        };

        // Stale draft: nothing changes.
        let stale = json!({"yaml":"name: Old","twig":"{{ title }}","css":".card{}"});
        let e = apply_local_in(&data, p, d, "card", "name: New", "x", "", &stale).unwrap_err();
        assert_eq!(e, CHANGED_ON_DISK);
        assert_eq!(snapshot(), ["name: Card", "{{ title }}", ".card{}"]);
        assert!(!data.join("backups").exists());

        // Escaping the root is refused.
        for bad in ["../project/themes", "themes/../..", "", "/themes", "c:x"] {
            assert!(
                apply_local_in(&data, p, bad, "card", "name: New", "x", "", &old).is_err(),
                "{bad}"
            );
        }
        assert!(apply_local_in(&data, p, d, "../card", "name: New", "x", "", &old).is_err());

        // Success: files replaced, css removed, old files backed up.
        let r =
            apply_local_in(&data, p, d, "card", "name: New", "{{ heading }}", "", &old).unwrap();
        assert_eq!(snapshot(), ["name: New", "{{ heading }}", ""]);
        assert!(!comp.join("card.css").exists());
        assert_eq!(r["written"], json!(["card.component.yml", "card.twig"]));
        assert_eq!(r["removed"], json!(["card.css"]));
        let backup = Path::new(r["backup"].as_str().unwrap());
        assert!(backup.starts_with(data.join("backups")));
        assert_eq!(
            fs::read_to_string(backup.join("card.twig")).unwrap(),
            "{{ title }}"
        );
        assert_eq!(
            fs::read_to_string(backup.join("card.css")).unwrap(),
            ".card{}"
        );
        assert_eq!(
            fs::read_dir(&comp).unwrap().count(),
            2,
            "no temp files left"
        );

        // Empty expected css accepts a missing css file and can create one.
        let now = json!({"yaml":"name: New","twig":"{{ heading }}","css":""});
        let r = apply_local_in(
            &data,
            p,
            d,
            "card",
            "name: New",
            "{{ heading }}",
            "a{}",
            &now,
        )
        .unwrap();
        assert_eq!(r["written"], json!(["card.css"]));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn fingerprint_tracks_component_files() {
        let root = std::env::temp_dir().join(format!("canvasdeck-print-{}", std::process::id()));
        let comp = root.join("themes/demo/components/card");
        fs::create_dir_all(&comp).unwrap();
        fs::create_dir_all(root.join("node_modules/x")).unwrap();
        fs::write(comp.join("card.twig"), "a").unwrap();
        fs::write(comp.join("notes.txt"), "a").unwrap();
        let r = root.to_str().unwrap();
        let first = fingerprint(r).unwrap();
        assert!(first.starts_with("1-"));
        assert_eq!(fingerprint(r).unwrap(), first);
        fs::write(comp.join("notes.txt"), "changed").unwrap();
        fs::write(root.join("node_modules/x/x.twig"), "ignored").unwrap();
        assert_eq!(fingerprint(r).unwrap(), first);
        fs::write(comp.join("card.twig"), "ab").unwrap();
        assert_ne!(fingerprint(r).unwrap(), first);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn round_trip() {
        let root = std::env::temp_dir().join(format!("canvasdeck-test-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let r = root.to_str().unwrap();
        let theme = root.join("web/themes/custom/demo");
        fs::create_dir_all(&theme).unwrap();
        fs::create_dir(root.join(".ddev")).unwrap();
        fs::write(theme.join("demo.info.yml"), "type: theme\nname: Demo").unwrap();
        fs::write(
            root.join("field.storage.node.field_title.yml"),
            "field_name: field_title",
        )
        .unwrap();
        let export = |t, s| {
            export_component(
                r,
                t,
                s,
                "name: Card",
                "{{ title }}",
                ":root { --accent: red }",
            )
        };
        let t = "web/themes/custom/demo";
        assert!(export("../demo", "card").is_err());
        assert!(export(t, "../card").is_err());
        export(t, "card").unwrap();
        assert!(export(t, "card").is_err());
        let scan = discover(r).unwrap();
        assert_eq!(scan["environment"], "DDEV");
        assert_eq!(scan["themes"][0]["components"][0]["twig"], "{{ title }}");
        assert_eq!(scan["tokens"][0], "--accent");
        assert_eq!(scan["fields"][0], "field_title");
        fs::write(theme.join("demo.libraries.yml"), "global: {}").unwrap();
        fs::write(theme.join("icon.png"), [1, 2, 3]).unwrap();
        fs::write(theme.join("icon.svg"), "<svg/>").unwrap();
        fs::write(theme.join("large.css"), vec![b' '; 2 * MIB]).unwrap();
        export_component(r, t, "plain", "name: Plain", "<div/>", "").unwrap();
        assert!(!theme.join("components/plain/plain.css").exists());
        fs::create_dir(theme.join("components/taken")).unwrap();
        assert!(export(t, "taken").is_err());
        assert_eq!(
            fs::read_dir(theme.join("components/taken"))
                .unwrap()
                .count(),
            0
        );
        let inventory = discover(r).unwrap();
        let item = &inventory["themes"][0];
        assert_eq!(item["incomplete"], false);
        assert_eq!(item["librariesYaml"], "global: {}");
        assert_eq!(item["files"]["icon.png"], "data:image/png;base64,AQID");
        assert_eq!(item["files"]["icon.svg"], "<svg/>");
        assert_eq!(item["styles"]["large.css"].as_str().unwrap().len(), 2 * MIB);
        assert_eq!(
            item["styles"]["components/card/card.css"],
            ":root { --accent: red }"
        );
        fs::File::create(theme.join("components/card/card.css"))
            .unwrap()
            .set_len((8 * MIB + 1) as u64)
            .unwrap();
        fs::write(theme.join("components/plain/plain.twig"), [255]).unwrap();
        let partial = discover(r).unwrap();
        assert_eq!(partial["incomplete"], true);
        assert_eq!(partial["themes"][0]["incomplete"], true);
        assert_eq!(partial["themes"][0]["components"], json!([]));
        fs::remove_dir_all(root).unwrap();
    }
}
