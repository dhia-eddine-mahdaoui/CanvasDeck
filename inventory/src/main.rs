use std::{
    env, fs, io,
    path::{Component, Path, PathBuf},
    process::ExitCode,
};

fn inspect(path: &Path) -> io::Result<fs::Metadata> {
    let meta = fs::symlink_metadata(path)
        .map_err(|e| io::Error::new(e.kind(), format!("{}: {e}", path.display())))?;
    #[cfg(windows)]
    let linked = {
        use std::os::windows::fs::MetadataExt;
        meta.file_attributes() & 0x400 != 0 // FILE_ATTRIBUTE_REPARSE_POINT includes junctions
    };
    #[cfg(not(windows))]
    let linked = meta.is_symlink();
    if linked {
        return Err(io::Error::other(format!(
            "refusing link {}",
            path.display()
        )));
    }
    Ok(meta)
}

fn inventory(theme: &Path) -> io::Result<Vec<String>> {
    if theme.as_os_str().is_empty() || theme.components().any(|c| c == Component::ParentDir) {
        return Err(io::Error::other(
            "expected a nonempty theme path without '..'",
        ));
    }
    let mut root = PathBuf::new();
    for part in theme.components() {
        root.push(part);
        if matches!(part, Component::Normal(_) | Component::CurDir) {
            inspect(&root)?;
        }
    }
    let components = root.join("components");
    inspect(&components)?;
    let mut pending = vec![components];
    let mut files = Vec::new();
    while let Some(dir) = pending.pop() {
        for entry in fs::read_dir(dir)? {
            let entry = entry?;
            let path = entry.path();
            let meta = inspect(&path)?;
            let name = entry.file_name();
            let name = name.to_string_lossy();
            if meta.is_dir() {
                if !name.starts_with('.') && !matches!(name.as_ref(), "node_modules" | "vendor") {
                    pending.push(path);
                }
            } else if meta.is_file() && name.ends_with(".component.yml") {
                let relative = path.strip_prefix(&root).map_err(io::Error::other)?;
                let line = relative
                    .to_str()
                    .filter(|s| !s.contains(['\n', '\r']))
                    .ok_or_else(|| io::Error::other("component path must be single-line UTF-8"))?;
                files.push(line.replace(std::path::MAIN_SEPARATOR, "/"));
            }
        }
    }
    files.sort_unstable();
    Ok(files)
}

fn main() -> ExitCode {
    let args: Vec<_> = env::args_os().skip(1).collect();
    let [theme] = args.as_slice() else {
        eprintln!("Usage: canvasdeck-inventory <theme-directory>");
        return ExitCode::FAILURE;
    };
    match inventory(Path::new(theme)) {
        Ok(files) => {
            for file in files {
                println!("{file}");
            }
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_only_sorted_component_paths() {
        let root = PathBuf::from(format!("target/theme-{}", std::process::id()));
        for dir in ["components/z", "components/a", "components/vendor", "other"] {
            let dir = root.join(dir);
            fs::create_dir_all(&dir).unwrap();
            fs::write(dir.join("card.component.yml"), []).unwrap();
            fs::write(dir.join("card.yml"), []).unwrap();
        }
        assert_eq!(
            inventory(&root).unwrap(),
            [
                "components/a/card.component.yml",
                "components/z/card.component.yml"
            ]
        );
        assert!(inventory(&root.join("components/..")).is_err());
        assert!(inventory(&root.join("other")).is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn rejects_links_at_every_level() {
        use std::os::unix::fs::symlink;
        let root = PathBuf::from(format!("target/links-{}", std::process::id()));
        fs::create_dir_all(root.join("components")).unwrap();
        symlink(".", root.join("alias")).unwrap();
        assert!(inventory(&root.join("alias")).is_err());
        symlink(".", root.join("components/loop")).unwrap();
        assert!(inventory(&root).is_err());
        fs::remove_dir_all(root).unwrap();
    }
}
