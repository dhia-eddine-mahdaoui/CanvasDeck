//! `canvasdeck-check <project-or-theme-dir> [--json]`
//!
//! Reports why Drupal Canvas would hide or reject each component.
//! Exits 1 if any component has a blocker, 2 on usage or scan errors.

#[allow(dead_code)]
#[path = "../project.rs"]
mod project;
#[allow(dead_code)]
#[path = "../remote.rs"]
mod remote;
#[path = "../readiness.rs"]
mod readiness;

use serde_json::Value;
use std::process::ExitCode;

const USAGE: &str = "Usage: canvasdeck-check <project-or-theme-dir> [--json]";

fn hint(fix: &Value) -> Option<String> {
    let prop = fix["prop"].as_str().unwrap_or("");
    Some(match fix["kind"].as_str()? {
        "add-title" => format!("add `title: {}`", fix["value"].as_str().unwrap_or(prop)),
        "add-example" => format!("add `examples: [{}]`", fix["value"]),
        "declare-prop" => format!("declare `{prop}` as a {} prop", fix["value"].as_str().unwrap_or("string")),
        "drop-required" => format!("remove `{prop}` from `required`"),
        "remove-prop" => format!("remove the prop `{prop}`"),
        other => other.to_string(),
    })
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let json = args.iter().any(|a| a == "--json");
    let dirs: Vec<&String> = args.iter().filter(|a| *a != "--json").collect();
    let [dir] = dirs.as_slice() else {
        eprintln!("{USAGE}");
        return ExitCode::from(2);
    };
    let root = match std::path::absolute(dir) {
        Ok(p) => p.to_string_lossy().into_owned(),
        Err(e) => {
            eprintln!("Cannot resolve {dir}: {e}");
            return ExitCode::from(2);
        }
    };
    let scan = match project::discover(&root) {
        Ok(s) => s,
        Err(e) => {
            eprintln!("Cannot scan {root}: {e}");
            return ExitCode::from(2);
        }
    };
    let report = readiness::report(&scan);
    let hidden = report["summary"]["hidden"].as_u64().unwrap_or(0);

    if json {
        println!("{}", serde_json::to_string_pretty(&report).unwrap_or_default());
    } else {
        let s = &report["summary"];
        println!("Canvas readiness for {}", scan["root"].as_str().unwrap_or(&root));
        println!(
            "{} components: {} ready, {} with warnings, {} hidden by Canvas\n",
            s["components"], s["ready"], s["warnings"], s["hidden"]
        );
        for c in report["components"].as_array().into_iter().flatten() {
            let status = match c["status"].as_str() {
                Some("hidden") => "HIDDEN  ",
                Some("warnings") => "WARNINGS",
                _ => "READY   ",
            };
            println!(
                "{status} {}:{}  ({})",
                c["theme"].as_str().unwrap_or(""),
                c["name"].as_str().unwrap_or(""),
                c["path"].as_str().unwrap_or("")
            );
            for i in c["issues"].as_array().into_iter().flatten() {
                println!(
                    "  {:<7} {}  {}",
                    i["severity"].as_str().unwrap_or(""),
                    i["rule"].as_str().unwrap_or(""),
                    i["message"].as_str().unwrap_or("")
                );
                if let Some(h) = hint(&i["fix"]) {
                    println!("          fix: {h}");
                }
            }
        }
        if s["components"] == 0 {
            println!("No Single Directory Components found.");
        }
    }
    if hidden > 0 {
        ExitCode::from(1)
    } else {
        ExitCode::SUCCESS
    }
}
