//! `canvasdeck-check <project-or-theme-dir> [--json] [--baseline <file>]
//! [--write-baseline <file>] [--against <dir>]`
//!
//! Reports why Drupal Canvas would hide or reject each component.
//! Exits 1 if any component has a blocker (with `--baseline`: a blocker that
//! is not in the baseline) or, with `--against`, if a component's props
//! changed in a way that breaks pages already using it. Exits 2 on usage or
//! scan errors.

#[allow(dead_code)]
#[path = "../project.rs"]
mod project;
#[path = "../readiness.rs"]
mod readiness;
#[allow(dead_code)]
#[path = "../remote.rs"]
mod remote;

use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::process::ExitCode;

const USAGE: &str = "Usage: canvasdeck-check <project-or-theme-dir> [options]

Options:
  --json                    Print the report as JSON.
  --baseline <file.json>    Compare with a report saved earlier; fail only on new blockers.
  --write-baseline <file>   Save this report as JSON for later --baseline runs.
  --against <dir>           Compare component props with another checkout (for
                            example main) and fail on changes that break pages.";

#[derive(Default)]
struct Options {
    dir: String,
    json: bool,
    baseline: Option<String>,
    write_baseline: Option<String>,
    against: Option<String>,
}

fn parse(args: &[String]) -> Result<Options, String> {
    let mut o = Options::default();
    let mut dirs = Vec::new();
    let mut it = args.iter();
    while let Some(a) = it.next() {
        let mut value = |name: &str| {
            it.next()
                .cloned()
                .ok_or_else(|| format!("{name} needs a value"))
        };
        match a.as_str() {
            "--json" => o.json = true,
            "--baseline" => o.baseline = Some(value(a)?),
            "--write-baseline" => o.write_baseline = Some(value(a)?),
            "--against" => o.against = Some(value(a)?),
            flag if flag.starts_with("--") => return Err(format!("Unknown option {flag}")),
            dir => dirs.push(dir.to_string()),
        }
    }
    match dirs.as_slice() {
        [d] => o.dir = d.clone(),
        _ => return Err("Expected one project or theme directory".into()),
    }
    Ok(o)
}

type Key = (String, String, String, String);

/// Issues of a report, identified by theme, component, rule and prop.
fn issues(report: &Value) -> BTreeMap<Key, Value> {
    let mut out = BTreeMap::new();
    for c in report["components"].as_array().into_iter().flatten() {
        let s = |v: &Value| v.as_str().unwrap_or("").to_string();
        for i in c["issues"].as_array().into_iter().flatten() {
            let key = (s(&c["theme"]), s(&c["name"]), s(&i["rule"]), s(&i["prop"]));
            let mut item = i.clone();
            item["theme"] = c["theme"].clone();
            item["name"] = c["name"].clone();
            out.entry(key).or_insert(item);
        }
    }
    out
}

/// `{"new":[...],"fixed":[...]}` between a saved report and the current one.
fn compare_baseline(baseline: &Value, report: &Value) -> Value {
    let (old, now) = (issues(baseline), issues(report));
    let new: Vec<_> = now
        .iter()
        .filter(|(k, _)| !old.contains_key(*k))
        .map(|(_, v)| v.clone())
        .collect();
    let fixed: Vec<_> = old
        .iter()
        .filter(|(k, _)| !now.contains_key(*k))
        .map(|(_, v)| v.clone())
        .collect();
    json!({"new":new,"fixed":fixed})
}

/// Schema changes for components present in both scans (same theme and name).
fn compare_trees(before: &Value, after: &Value) -> Vec<Value> {
    let index = |scan: &Value| {
        let mut m = BTreeMap::new();
        for t in scan["themes"].as_array().into_iter().flatten() {
            for c in t["components"].as_array().into_iter().flatten() {
                let key = (
                    t["id"].as_str().unwrap_or("").to_string(),
                    c["name"].as_str().unwrap_or("").to_string(),
                );
                m.insert(
                    key,
                    (
                        c["path"].clone(),
                        c["yaml"].as_str().unwrap_or("").to_string(),
                    ),
                );
            }
        }
        m
    };
    let old = index(before);
    let mut out = Vec::new();
    for ((theme, name), (path, yaml)) in index(after) {
        let Some((_, was)) = old.get(&(theme.clone(), name.clone())) else {
            continue;
        };
        let changes = readiness::schema_changes(was, &yaml);
        let quiet = ["breaking", "safe"]
            .iter()
            .all(|k| changes[*k].as_array().is_some_and(Vec::is_empty))
            && changes["error"].is_null();
        if !quiet {
            let mut item = json!({"theme":theme,"name":name,"path":path});
            for k in ["breaking", "safe", "error"] {
                if !changes[k].is_null() {
                    item[k] = changes[k].clone();
                }
            }
            out.push(item);
        }
    }
    out
}

fn scan_dir(dir: &str) -> Result<Value, String> {
    let root = std::path::absolute(dir)
        .map_err(|e| format!("Cannot resolve {dir}: {e}"))?
        .to_string_lossy()
        .into_owned();
    project::discover(&root).map_err(|e| format!("Cannot scan {root}: {e}"))
}

fn print_issue(i: &Value, with_component: bool) {
    let at = if with_component {
        format!(
            "{}:{}  ",
            i["theme"].as_str().unwrap_or(""),
            i["name"].as_str().unwrap_or("")
        )
    } else {
        String::new()
    };
    println!(
        "  {:<7} {at}{}  {}",
        i["severity"].as_str().unwrap_or(""),
        i["rule"].as_str().unwrap_or(""),
        i["message"].as_str().unwrap_or("")
    );
}

fn hint(fix: &Value) -> Option<String> {
    let prop = fix["prop"].as_str().unwrap_or("");
    Some(match fix["kind"].as_str()? {
        "add-title" => format!("add `title: {}`", fix["value"].as_str().unwrap_or(prop)),
        "add-example" => format!("add `examples: [{}]`", fix["value"]),
        "declare-prop" => format!(
            "declare `{prop}` as a {} prop",
            fix["value"].as_str().unwrap_or("string")
        ),
        "drop-required" => format!("remove `{prop}` from `required`"),
        "remove-prop" => format!("remove the prop `{prop}`"),
        other => other.to_string(),
    })
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let opts = match parse(&args) {
        Ok(o) => o,
        Err(e) => {
            eprintln!("{e}\n\n{USAGE}");
            return ExitCode::from(2);
        }
    };
    let scan = match scan_dir(&opts.dir) {
        Ok(s) => s,
        Err(e) => {
            eprintln!("{e}");
            return ExitCode::from(2);
        }
    };
    let root = scan["root"].as_str().unwrap_or(&opts.dir).to_string();
    let mut report = readiness::report(&scan);
    let hidden = report["summary"]["hidden"].as_u64().unwrap_or(0);

    if let Some(path) = &opts.write_baseline {
        let text = serde_json::to_string_pretty(&report).unwrap_or_default();
        if let Err(e) = std::fs::write(path, text + "\n") {
            eprintln!("Cannot write baseline {path}: {e}");
            return ExitCode::from(2);
        }
    }
    let baseline = match &opts.baseline {
        None => None,
        Some(path) => match std::fs::read_to_string(path)
            .map_err(|e| e.to_string())
            .and_then(|t| serde_json::from_str::<Value>(&t).map_err(|e| e.to_string()))
        {
            Ok(b) if b["components"].is_array() => Some(compare_baseline(&b, &report)),
            Ok(_) => {
                eprintln!("Cannot read baseline {path}: not a canvasdeck-check --json report");
                return ExitCode::from(2);
            }
            Err(e) => {
                eprintln!("Cannot read baseline {path}: {e}");
                return ExitCode::from(2);
            }
        },
    };
    let schema = match &opts.against {
        None => None,
        Some(dir) => match scan_dir(dir) {
            Ok(other) => Some(compare_trees(&other, &scan)),
            Err(e) => {
                eprintln!("{e}");
                return ExitCode::from(2);
            }
        },
    };

    let blocked = match &baseline {
        Some(b) => b["new"]
            .as_array()
            .into_iter()
            .flatten()
            .any(|i| i["severity"] == "blocker"),
        None => hidden > 0,
    };
    let breaking: usize = schema
        .iter()
        .flatten()
        .map(|c| c["breaking"].as_array().map_or(0, Vec::len))
        .sum();

    if opts.json {
        if let Some(b) = &baseline {
            report["baseline"] = b.clone();
        }
        if let Some(s) = &schema {
            report["schemaChanges"] = json!(s);
        }
        println!(
            "{}",
            serde_json::to_string_pretty(&report).unwrap_or_default()
        );
    } else {
        if let Some(b) = &baseline {
            for (title, key) in [
                ("New since baseline", "new"),
                ("Fixed since baseline", "fixed"),
            ] {
                let list = b[key].as_array().cloned().unwrap_or_default();
                println!("{title}: {}", list.len());
                for i in &list {
                    print_issue(i, true);
                }
                println!();
            }
        }
        if let Some(s) = &schema {
            println!(
                "Prop changes against {}: {breaking} breaking",
                opts.against.as_deref().unwrap_or("")
            );
            for c in s {
                let items = c["breaking"].as_array().cloned().unwrap_or_default();
                if items.is_empty() && c["error"].is_null() {
                    continue;
                }
                println!(
                    "  {}:{}  ({})",
                    c["theme"].as_str().unwrap_or(""),
                    c["name"].as_str().unwrap_or(""),
                    c["path"].as_str().unwrap_or("")
                );
                if let Some(e) = c["error"].as_str() {
                    println!("    {e}");
                }
                for i in items {
                    println!(
                        "    {}  {}",
                        i["kind"].as_str().unwrap_or(""),
                        i["message"].as_str().unwrap_or("")
                    );
                }
            }
            println!();
        }
        let s = &report["summary"];
        println!("Canvas readiness for {root}");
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
                print_issue(i, false);
                if let Some(h) = hint(&i["fix"]) {
                    println!("          fix: {h}");
                }
            }
        }
        if s["components"] == 0 {
            println!("No Single Directory Components found.");
        }
    }
    if blocked || breaking > 0 {
        ExitCode::from(1)
    } else {
        ExitCode::SUCCESS
    }
}

#[cfg(test)]
mod cli_tests {
    use super::*;

    fn args(a: &[&str]) -> Vec<String> {
        a.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn parses_flags() {
        let o = parse(&args(&[
            "web",
            "--json",
            "--baseline",
            "b.json",
            "--against",
            "../main",
        ]))
        .unwrap();
        assert_eq!(o.dir, "web");
        assert!(o.json);
        assert_eq!(o.baseline.as_deref(), Some("b.json"));
        assert_eq!(o.against.as_deref(), Some("../main"));
        assert!(parse(&args(&["web", "--baseline"])).is_err());
        assert!(parse(&args(&["a", "b"])).is_err());
        assert!(parse(&args(&["a", "--nope"])).is_err());
    }

    fn scan_of(yaml: &str, twig: &str) -> Value {
        json!({"themes":[{"id":"t","components":[{"name":"card","path":"components/card","yaml":yaml,"twig":twig,"css":""}]}]})
    }

    #[test]
    fn baseline_reports_new_and_fixed() {
        let old = readiness::report(&scan_of(
            "name: C\nprops:\n  properties:\n    a: {type: string}\n",
            "{{ a }}",
        ));
        let now = readiness::report(&scan_of("name: C\nprops:\n  properties:\n    a: {type: string, title: A}\n    b: {type: object, title: B}\n", "{{ a }}{{ b }}"));
        let d = compare_baseline(&old, &now);
        let rules = |k: &str| -> Vec<String> {
            d[k].as_array()
                .unwrap()
                .iter()
                .map(|i| {
                    format!(
                        "{}:{}",
                        i["rule"].as_str().unwrap(),
                        i["prop"].as_str().unwrap()
                    )
                })
                .collect()
        };
        assert_eq!(rules("new"), ["unsupported-prop-shape:b"]);
        assert_eq!(rules("fixed"), ["prop-missing-title:a"]);
        assert_eq!(d["new"][0]["severity"], "blocker");
        assert_eq!(d["new"][0]["name"], "card");
        // The same report against itself has nothing new.
        assert_eq!(compare_baseline(&now, &now), json!({"new":[],"fixed":[]}));
    }

    #[test]
    fn against_lists_breaking_changes() {
        let main = scan_of(
            "props:\n  properties:\n    a: {type: string, title: A}\n",
            "",
        );
        let pr = scan_of(
            "props:\n  properties:\n    b: {type: string, title: B}\n",
            "",
        );
        let r = compare_trees(&main, &pr);
        assert_eq!(r.len(), 1);
        assert_eq!(r[0]["breaking"][0]["kind"], "prop-removed");
        assert!(compare_trees(&main, &main).is_empty());
    }
}
