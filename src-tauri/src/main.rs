#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]
mod project;
mod providers;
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
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        project::export_component(&root, &theme, &slug, &yaml, &twig, &css)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn inbox(root: String) -> Result<Vec<Value>, String> {
    let dir = PathBuf::from(root).join(".canvasdeck-inbox");
    if !dir.exists() {
        return Ok(vec![]);
    }
    project::workspace(dir.to_str().ok_or("Invalid path")?)?;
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

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            load,
            save,
            folder,
            discover,
            install,
            inbox,
            site::canvas_status,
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
