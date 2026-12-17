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
}

impl Scan {
    fn visit(
        &mut self,
        root: &Path,
        dir: &Path,
        parent: Option<usize>,
        depth: usize,
    ) -> Result<(), String> {
        if depth > 24 {
            return Ok(());
        }
        let mut files = Vec::new();
        let mut dirs = Vec::new();
        for entry in fs::read_dir(dir).map_err(err)? {
            self.visited += 1;
            if self.visited > 100_000 {
                return Err("Select a smaller Drupal project or theme".into());
            }
            let entry = entry.map_err(err)?;
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') {
                continue;
            }
            let path = entry.path();
            let Ok(m) = fs::symlink_metadata(&path) else {
                continue;
            };
            if linked(&m) {
                continue;
            }
            if m.is_dir() {
                if !matches!(
                    name.as_str(),
                    "vendor" | "node_modules" | "core" | "target" | "files" | "cache" | "tests"
                ) {
                    dirs.push(path);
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
            let Some(info) = read(path) else { continue };
            if prop(&info, "type").as_deref() == Some("theme") {
                theme = Some(self.themes.len());
                self.themes.push(json!({"id":id,"name":prop(&info,"name").unwrap_or_else(||id.into()),"path":relative(root,dir),"components":[]}));
                break;
            }
        }
        for (name, path) in files {
            if name.ends_with(".yml")
                && (name.starts_with("field.field.") || name.starts_with("field.storage."))
            {
                if let Some(field) = read(&path).and_then(|s| prop(&s, "field_name")) {
                    self.fields.insert(field);
                }
            }
            if name.ends_with(".css") {
                if let Some(css) = read(&path) {
                    for tail in css.split("--").skip(1) {
                        let token = tail
                            .split(|c: char| !c.is_ascii_alphanumeric() && c != '-' && c != '_')
                            .next()
                            .unwrap_or("");
                        if !token.is_empty() && tail[token.len()..].trim_start().starts_with(':') {
                            self.tokens.insert(format!("--{token}"));
                        }
                    }
                }
            }
            if let (Some(i), Some(id)) = (theme, name.strip_suffix(".component.yml")) {
                let Some(yaml) = read(&path) else { continue };
                let twig = read(&dir.join(format!("{id}.twig"))).unwrap_or_default();
                let css = read(&dir.join(format!("{id}.css"))).unwrap_or_default();
                self.bytes += yaml.len() + twig.len() + css.len();
                if self.bytes > 32 * 1024 * 1024 {
                    return Err("Select a smaller theme".into());
                }
                self.themes[i]["components"]
                    .as_array_mut()
                    .unwrap()
                    .push(json!({
                        "name":id,"path":relative(root,dir),"yaml":yaml,"twig":twig,"css":css
                    }));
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
    Ok(
        json!({"root":display,"environment":environment,"themes":scan.themes,"fields":scan.fields,"tokens":scan.tokens}),
    )
}

static NEXT: AtomicU64 = AtomicU64::new(0);

/// Where MCP proposals for a project wait for review. Local projects keep
/// them in `<root>/.canvasdeck-inbox`; SSH projects in the app's data folder,
/// one folder per host and path, so nothing is written to the server.
pub(crate) fn inbox_dir(root: &str, host: &str) -> Result<PathBuf, String> {
    if host.is_empty() {
        return Ok(Path::new(root).join(".canvasdeck-inbox"));
    }
    let data = match std::env::var_os("CANVASDECK_DATA_DIR") {
        Some(dir) => PathBuf::from(dir),
        None => PathBuf::from(
            std::env::var_os("LOCALAPPDATA").ok_or("Cannot locate the app data folder")?,
        )
        .join("com.canvasdeck.studio"),
    };
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in format!("{host}\0{root}").bytes() {
        hash = (hash ^ b as u64).wrapping_mul(0x100000001b3);
    }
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
    let stage = dir.join(format!(
        ".canvasdeck-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir(&stage).map_err(err)?;
    let result = (|| {
        use std::io::Write;
        for (ext, text) in [("component.yml", yaml), ("twig", twig), ("css", css)] {
            let mut file = fs::File::create_new(stage.join(format!("{slug}.{ext}")))?;
            file.write_all(text.as_bytes())?;
            file.sync_all()?;
        }
        fs::rename(&stage, &dest)
    })();
    if let Err(e) = result {
        let _ = fs::remove_dir_all(&stage);
        return Err(err(e));
    }
    Ok(relative(&base, &dest))
}

#[cfg(test)]
mod tests {
    use super::*;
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
        fs::remove_dir_all(root).unwrap();
    }
}
