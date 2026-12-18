#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]
mod connect;
mod pages;
mod project;
mod providers;
mod readiness;
mod remote;
mod site;

use serde_json::{json, Value};
use std::{fs, path::PathBuf, sync::Mutex};
use tauri::Manager;

fn store(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    if let Some(path) = std::env::var_os("CANVASDECK_DATA_DIR") {
        let dir = PathBuf::from(path);
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        return Ok(dir.join("projects.json"));
    }
    let base = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&base).map_err(|e| e.to_string())?;
    Ok(base.join("projects.json"))
}

#[tauri::command]
fn load(app: tauri::AppHandle) -> Result<Value, String> {
    let path = store(&app)?;
    if !path.exists() {
        return Ok(json!({"projects":[]}));
    }
    serde_json::from_slice(&fs::read(path).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

fn persist(path: PathBuf, data: &Value) -> Result<(), String> {
    if !data["projects"].is_array() {
        return Err("Invalid project library".into());
    }
    let bytes = serde_json::to_vec(data).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
    fs::rename(tmp, path).map_err(|e| e.to_string())
}

#[tauri::command]
fn save(app: tauri::AppHandle, data: Value) -> Result<(), String> {
    static LOCK: Mutex<()> = Mutex::new(());
    let _guard = LOCK.lock().map_err(|e| e.to_string())?;
    persist(store(&app)?, &data)
}

#[tauri::command]
async fn folder() -> Option<String> {
    rfd::AsyncFileDialog::new()
        .set_title("Select a workspace or Drupal project")
        .pick_folder()
        .await
        .map(|p| p.path().to_string_lossy().into_owned())
}

#[tauri::command]
async fn discover(root: String, host: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if host.is_empty() {
            if !std::path::Path::new(&root).is_absolute() {
                return Err("Enter an absolute local directory".into());
            }
            project::discover(&root)
        } else {
            remote::discover_remote(&host, &root)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn install(
    root: String,
    theme: String,
    slug: String,
    yaml: String,
    twig: String,
    css: String,
    host: Option<String>,
    replace: Option<bool>,
) -> Result<String, String> {
    if replace.unwrap_or(false) {
        return Err("Existing components are locked. Export a copy instead.".into());
    }
    tauri::async_runtime::spawn_blocking(move || match host.as_deref() {
        Some(host) if !host.is_empty() => {
            remote::write_remote(host, &root, &theme, &slug, &yaml, &twig, &css, None)
        }
        _ => project::export_component(&root, &theme, &slug, &yaml, &twig, &css),
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Only this command can replace an existing component. No ambient unlock flag,
/// no persisted preference, and no grant to reuse on a subsequent request.
#[tauri::command]
async fn replace_once(
    host: String,
    root: String,
    dir: String,
    slug: String,
    yaml: String,
    twig: String,
    css: String,
    expected: Value,
    confirmation: String,
    enabled: bool,
) -> Result<String, String> {
    if host.is_empty()
        || !enabled
        || confirmation != format!("REPLACE {host}/{slug}")
        || !["yaml", "twig", "css"]
            .iter()
            .all(|k| expected[*k].is_string())
        || expected["yaml"].as_str().unwrap().is_empty()
        || expected["twig"].as_str().unwrap().is_empty()
        || twig.trim().is_empty()
        || dir.split('/').next_back() != Some(slug.as_str())
        || [&root, &dir, &host, &slug]
            .iter()
            .any(|s| s.chars().any(char::is_control))
    {
        return Err(
            "Replacement is locked. Reopen the source component and confirm the exact target."
                .into(),
        );
    }
    project::check_component(&slug, &yaml)?;
    let changes = [("yaml", &yaml), ("twig", &twig), ("css", &css)]
        .into_iter()
        .filter_map(|(k, new)| {
            let old = expected[k].as_str()?;
            if old == new {
                None
            } else {
                Some(format!("{k}: {} → {} bytes", old.len(), new.len()))
            }
        })
        .collect::<Vec<_>>();
    if changes.is_empty() {
        return Err("No file changes.".into());
    }
    let result=rfd::AsyncMessageDialog::new()
  .set_title("CanvasDeck · Replace once")
  .set_level(rfd::MessageLevel::Warning)
  .set_description(format!("Replace this remote component?\n\n{host}:{root}/{dir}\n\n{}\n\nThis changes server code. Only continue on a trusted development site.",changes.join("\n")))
  .set_buttons(rfd::MessageButtons::YesNo)
  .show().await;
    if result != rfd::MessageDialogResult::Yes {
        return Err("Cancelled. Existing files are locked.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        remote::write_remote(
            &host,
            &root,
            &dir,
            &slug,
            &yaml,
            &twig,
            &css,
            Some(&expected),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn inbox(root: String, host: Option<String>) -> Result<Vec<Value>, String> {
    let host = host.unwrap_or_default();
    let dir = project::inbox_dir(&root, &host)?;
    if !dir.exists() {
        return Ok(vec![]);
    }
    if host.is_empty() {
        project::workspace(dir.to_str().ok_or("Invalid path")?)?;
    } else if fs::symlink_metadata(&dir)
        .map_err(|e| e.to_string())?
        .is_symlink()
    {
        return Err("Unsafe proposal inbox".into());
    }
    let mut proposals = vec![];
    for entry in fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .flatten()
        .take(100)
    {
        let path = entry.path();
        if !entry.file_name().to_string_lossy().starts_with("proposal-")
            || path.extension().is_none_or(|e| e != "json")
        {
            continue;
        }
        if let Some(text) = project::read(&path) {
            if let Ok(c) = serde_json::from_str::<Value>(&text) {
                if ["name", "slug", "yaml", "twig", "css"]
                    .iter()
                    .all(|k| c[*k].is_string())
                {
                    proposals.push(c)
                }
            }
        }
    }
    Ok(proposals)
}

#[tauri::command]
async fn save_mcp_config(content: String) -> Result<bool, String> {
    use std::io::Write;
    if content.len() > 65536 || serde_json::from_str::<Value>(&content).is_err() {
        return Err("Invalid configuration".into());
    }
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("JSON", &["json"])
        .set_file_name("canvasdeck-mcp.json")
        .save_file()
        .await
    else {
        return Ok(false);
    };
    if file.path().extension().is_none_or(|x| x != "json") {
        return Err("Choose a .json file".into());
    }
    let mut output = fs::File::create_new(file.path())
        .map_err(|_| "Choose a new filename. Existing configurations are preserved.")?;
    output
        .write_all(content.as_bytes())
        .map_err(|e| e.to_string())?;
    Ok(true)
}
#[tauri::command]
fn readiness(scan: Value) -> Value {
    readiness::report(&scan)
}

#[tauri::command]
fn readiness_component(name: String, yaml: String, twig: String, css: String) -> Value {
    readiness::check(&name, &yaml, &twig, &css)
}

#[tauri::command]
fn schema_changes(before: String, after: String) -> Value {
    readiness::schema_changes(&before, &after)
}

/// Overwrite a local component with an edited draft. Refuses when the files
/// on disk no longer match `expected`; backs up the old files first.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
async fn apply_local(
    root: String,
    dir: String,
    slug: String,
    yaml: String,
    twig: String,
    css: String,
    expected: Value,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        project::apply_local(&root, &dir, &slug, &yaml, &twig, &css, &expected)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn fingerprint(root: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || project::fingerprint(&root))
        .await
        .map_err(|e| e.to_string())?
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            load,
            save,
            folder,
            discover,
            install,
            pages::page_html,
            replace_once,
            inbox,
            readiness,
            readiness_component,
            schema_changes,
            apply_local,
            fingerprint,
            site::canvas_status,
            remote::ssh_hosts,
            remote::ssh_browse,
            connect::mcp_check,
            save_mcp_config,
            providers::propose,
            providers::figma_node
        ])
        .run(tauri::generate_context!())
        .expect("Unable to start CanvasDeck");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn save_and_reopen() {
        let p = std::env::temp_dir().join(format!("deck-{}.json", std::process::id()));
        let data = json!({"projects":[{"name":"Test","drafts":[{"slug":"news"}]}]});
        persist(p.clone(), &json!({"projects":[]})).unwrap();
        persist(p.clone(), &data).unwrap();
        assert_eq!(
            serde_json::from_slice::<Value>(&fs::read(&p).unwrap()).unwrap(),
            data
        );
        fs::remove_file(p).unwrap();
    }
}
