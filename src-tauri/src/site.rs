use crate::project;
use serde_json::Value;
use std::{
    io::Read,
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

// Explicitly requested only. Never run project executables during discovery.
#[tauri::command]
pub async fn canvas_status(root: String, theme: String, slug: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || check(&root, &theme, &slug))
        .await
        .map_err(|e| e.to_string())?
}
fn check(root: &str, theme: &str, slug: &str) -> Result<bool, String> {
    let scan = project::discover(root)?;
    let found = scan["themes"]
        .as_array()
        .and_then(|items| items.iter().find(|t| t["path"] == theme))
        .ok_or("Select an installed theme")?;
    if !found["components"]
        .as_array()
        .is_some_and(|items| items.iter().any(|c| c["name"] == slug))
    {
        return Err("Component is not installed in this theme yet".into());
    }
    let id = found["id"].as_str().ok_or("Missing theme ID")?;
    for part in [id, slug] {
        if part.is_empty()
            || !part
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
        {
            return Err("Invalid component ID".into());
        }
    }
    let base = project::workspace(root)?;
    let mut cmd = match scan["environment"].as_str() {
        Some("DDEV") => {
            let mut c = Command::new("ddev");
            c.arg("drush");
            c
        }
        Some("Docksal") => {
            let mut c = Command::new("fin");
            c.arg("drush");
            c
        }
        _ => {
            let drush = base.join("vendor/bin/drush");
            if !drush.is_file() {
                return Err("Open a Drupal project root containing vendor/bin/drush".into());
            }
            let mut c = Command::new("php");
            c.arg(drush);
            c
        }
    };
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child = cmd
        .current_dir(base)
        .args([
            "config:get",
            &format!("canvas.component.sdc.{id}.{slug}"),
            "--format=json",
            "--no-interaction",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Could not start the project CLI. {e}"))?;
    let out = child.stdout.take().unwrap();
    let read = thread::spawn(move || {
        let mut bytes = Vec::new();
        out.take(1_048_576).read_to_end(&mut bytes).map(|_| bytes)
    });
    let start = Instant::now();
    loop {
        match child.try_wait(){
     Ok(Some(status)) if status.success()=>break,
     Ok(Some(_))=>return Err("Drush could not read Canvas configuration. Check the site, component discovery and cache.".into()),
     Ok(None) if start.elapsed()<Duration::from_secs(45)=>thread::sleep(Duration::from_millis(50)),
     _=>{let _=child.kill();let _=child.wait();return Err("Drush timed out".into())}
   }
    }
    let bytes = read
        .join()
        .map_err(|_| "Drush output interrupted")?
        .map_err(|e| e.to_string())?;
    let json: Value = serde_json::from_slice(&bytes).map_err(|_| "Unexpected Drush response")?;
    json["status"]
        .as_bool()
        .ok_or_else(|| "Drupal did not return the component status".into())
}
