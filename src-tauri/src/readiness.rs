//! Canvas readiness: explains why Drupal Canvas would hide or reject a
//! Single Directory Component, and how to fix it.
//!
//! Blocker rules mirror `ComponentMetadataRequirementsChecker` in the Canvas
//! module; everything else is a warning.

use serde_json::{json, Map, Value};
use std::collections::{BTreeSet, HashSet};

const BLOCKER: &str = "blocker";
const WARNING: &str = "warning";

fn issue(rule: &str, severity: &str, prop: Option<&str>, message: String, fix: Value) -> Value {
    json!({"rule":rule,"severity":severity,"prop":prop,"message":message,"fix":fix})
}

fn fix(kind: &str, prop: &str, value: Option<Value>) -> Value {
    let mut f = json!({"kind":kind,"prop":prop});
    if let Some(v) = value {
        f["value"] = v;
    }
    f
}

/// "hero_image", "heroImage", "hero-image" -> "Hero image".
pub fn humanize(key: &str) -> String {
    let mut words: Vec<String> = Vec::new();
    let mut cur = String::new();
    let mut prev_lower = false;
    for c in key.chars() {
        if c == '_' || c == '-' || c == ' ' {
            if !cur.is_empty() {
                words.push(std::mem::take(&mut cur));
            }
            prev_lower = false;
            continue;
        }
        if c.is_ascii_uppercase() && prev_lower && !cur.is_empty() {
            words.push(std::mem::take(&mut cur));
        }
        prev_lower = c.is_ascii_lowercase() || c.is_ascii_digit();
        cur.push(c.to_ascii_lowercase());
    }
    if !cur.is_empty() {
        words.push(cur);
    }
    let mut out = words.join(" ");
    if let Some(first) = out.get(0..1) {
        out = first.to_uppercase() + &out[1..];
    }
    out
}

fn valid_machine_name(name: &str) -> bool {
    let b = name.as_bytes();
    !b.is_empty()
        && b[0].is_ascii_lowercase()
        && b.iter()
            .all(|c| c.is_ascii_alphanumeric() || *c == b'_' || *c == b'-')
        && b[b.len() - 1].is_ascii_alphanumeric()
}

fn types(s: &Value) -> Vec<&str> {
    match &s["type"] {
        Value::String(t) => vec![t.as_str()],
        Value::Array(a) => a.iter().filter_map(Value::as_str).collect(),
        _ => vec![],
    }
}

fn has_ref(s: &Value) -> bool {
    s["$ref"].as_str().is_some_and(|r| !r.is_empty())
}

fn is_entity_ref(s: &Value) -> bool {
    s["$ref"]
        .as_str()
        .is_some_and(|r| r.contains("entity-reference"))
}

/// A prop shape Canvas has no field type or widget for.
fn shape_problem(s: &Value) -> Option<String> {
    let t = types(s);
    if t.is_empty() {
        return (!has_ref(s)).then(|| "has no `type`".into());
    }
    if t.len() > 1 {
        return Some(format!("allows several types ({})", t.join(", ")));
    }
    match t[0] {
        "string" | "boolean" | "integer" | "number" => None,
        "object" if has_ref(s) => None,
        "object" => Some("is a free-form object without a `$ref` shape".into()),
        "array" => {
            let items = &s["items"];
            if !items.is_object() {
                return Some("is an array without `items`".into());
            }
            let it = types(items);
            if it.contains(&"array") {
                Some("is an array of arrays".into())
            } else if it.contains(&"object") && !has_ref(items) {
                Some("is an array of free-form objects".into())
            } else if it.len() > 1 || (it.is_empty() && !has_ref(items)) {
                Some("is an array whose items have no single type".into())
            } else {
                None
            }
        }
        "null" => Some("has type `null`".into()),
        other => Some(format!("has unknown type `{other}`")),
    }
}

fn matches(v: &Value, s: &Value) -> bool {
    if let Some(e) = s["enum"].as_array() {
        if !e.contains(v) {
            return false;
        }
    }
    let t = types(s);
    if t.is_empty() {
        return true;
    }
    t.iter().any(|t| match *t {
        "string" => v.as_str().is_some_and(|x| {
            let n = x.chars().count() as u64;
            s["minLength"].as_u64().is_none_or(|m| n >= m)
                && s["maxLength"].as_u64().is_none_or(|m| n <= m)
        }),
        "boolean" => v.is_boolean(),
        "integer" | "number" => {
            let Some(n) = v.as_f64() else { return false };
            (*t == "number" || n.fract() == 0.0)
                && s["minimum"].as_f64().is_none_or(|m| n >= m)
                && s["maximum"].as_f64().is_none_or(|m| n <= m)
        }
        "array" => v.as_array().is_some_and(|a| {
            s["minItems"].as_u64().is_none_or(|m| a.len() as u64 >= m)
                && s["maxItems"].as_u64().is_none_or(|m| a.len() as u64 <= m)
                && (!s["items"].is_object() || a.iter().all(|x| matches(x, &s["items"])))
        }),
        "object" => v.is_object(),
        "null" => v.is_null(),
        _ => true,
    })
}

/// A sensible example value for a prop, if one can be made safely.
fn suggest(key: &str, s: &Value) -> Option<Value> {
    if let Some(e) = s["enum"].as_array() {
        return e.iter().find(|v| *v != "").cloned();
    }
    if let Some(r) = s["$ref"].as_str() {
        if r.ends_with("/image") {
            return Some(
                json!({"src":"https://placehold.co/1200x800.png","alt":"Example image","width":1200,"height":800}),
            );
        }
        if r.ends_with("/video") {
            return Some(
                json!({"src":"https://media.w3.org/2010/05/sintel/trailer.mp4","poster":"https://placehold.co/1280x720.png"}),
            );
        }
        return None;
    }
    let t = types(s);
    let v = match t.first().copied()? {
        "string" => {
            if s["pattern"].is_string() {
                return None;
            }
            let v = match s["format"].as_str() {
                Some("date") => "2026-01-01".to_string(),
                Some("date-time") => "2026-01-01T09:00:00Z".to_string(),
                Some("time") => "09:00:00".to_string(),
                Some("email") => "hello@example.com".to_string(),
                Some("uri" | "uri-reference" | "iri" | "iri-reference") => {
                    "https://example.com".to_string()
                }
                Some(_) => return None,
                None if s["contentMediaType"] == "text/html" => "<p>Example text</p>".to_string(),
                None => format!("Example {}", humanize(key).to_lowercase()),
            };
            let mut v: String = match s["maxLength"].as_u64() {
                Some(m) => v.chars().take(m as usize).collect(),
                None => v,
            };
            if let Some(m) = s["minLength"].as_u64() {
                while (v.chars().count() as u64) < m {
                    v.push('x');
                }
            }
            json!(v)
        }
        "boolean" => json!(false),
        "integer" | "number" => {
            let min = s["minimum"].as_f64();
            let max = s["maximum"].as_f64();
            let mut n = min.map_or(1.0, |m| m.max(1.0));
            if max.is_some_and(|m| n > m) {
                n = min.unwrap_or(max.unwrap());
            }
            if n.fract() == 0.0 {
                json!(n as i64)
            } else {
                json!(n)
            }
        }
        "array" => {
            let item = suggest(key, &s["items"])?;
            let n = s["minItems"].as_u64().unwrap_or(1).max(1) as usize;
            Value::Array(vec![item; n])
        }
        _ => return None,
    };
    matches(&v, s).then_some(v)
}

// ---------------------------------------------------------------- Twig scan

#[derive(Debug, PartialEq, Clone)]
enum Tok {
    Name(String),
    Lit,
    P(&'static str),
}

fn tokenize(src: &str) -> Vec<Tok> {
    const PUNCT: [&str; 18] = [
        "=>", "==", "!=", "??", "?.", "(", ")", "[", "]", "{", "}", ":", ",", "=", ".", "|", "?",
        "-",
    ];
    let b = src.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        let c = b[i];
        if c.is_ascii_whitespace() {
            i += 1;
        } else if c == b'\'' || c == b'"' {
            i += 1;
            while i < b.len() && b[i] != c {
                i += if b[i] == b'\\' { 2 } else { 1 };
            }
            i += 1;
            out.push(Tok::Lit);
        } else if c.is_ascii_alphabetic() || c == b'_' {
            let start = i;
            while i < b.len() && (b[i].is_ascii_alphanumeric() || b[i] == b'_') {
                i += 1;
            }
            out.push(Tok::Name(src[start..i].to_string()));
        } else if c.is_ascii_digit() {
            while i < b.len() && (b[i].is_ascii_alphanumeric() || b[i] == b'_') {
                i += 1;
            }
            // `1.5`, but not `1..5`
            if i + 1 < b.len() && b[i] == b'.' && b[i + 1].is_ascii_digit() {
                i += 1;
                while i < b.len() && b[i].is_ascii_digit() {
                    i += 1;
                }
            }
            out.push(Tok::Lit);
        } else if let Some(p) = PUNCT.iter().find(|p| src[i..].starts_with(**p)) {
            out.push(Tok::P(p));
            i += p.len();
        } else {
            out.push(Tok::P("op"));
            i += 1;
        }
    }
    out
}

const KEYWORDS: [&str; 30] = [
    "and",
    "or",
    "not",
    "in",
    "is",
    "true",
    "false",
    "null",
    "none",
    "TRUE",
    "FALSE",
    "NULL",
    "True",
    "False",
    "None",
    "matches",
    "starts",
    "ends",
    "with",
    "if",
    "else",
    "defined",
    "empty",
    "iterable",
    "even",
    "odd",
    "divisible",
    "by",
    "same",
    "as",
];

/// Names Drupal or Twig provide to every component template.
const GLOBALS: [&str; 22] = [
    "attributes",
    "loop",
    "_self",
    "_context",
    "_charset",
    "_key",
    "directory",
    "base_path",
    "is_front",
    "logged_in",
    "is_admin",
    "db_is_active",
    "language",
    "front_page",
    "theme_hook_original",
    "title_attributes",
    "content_attributes",
    "title_prefix",
    "title_suffix",
    "componentMetadata",
    "canvas_is_preview",
    "canvas_uuid",
];

#[derive(Default, Debug)]
struct TwigUse {
    refs: BTreeSet<String>,
    locals: HashSet<String>,
    blocks: HashSet<String>,
    /// The template hands its whole context elsewhere, so usage is unknowable.
    shares_context: bool,
}

impl TwigUse {
    fn expr(&mut self, t: &[Tok]) {
        let name = |i: usize| match t.get(i) {
            Some(Tok::Name(n)) => Some(n.as_str()),
            _ => None,
        };
        // Arrow function parameters: `x => ...` and `(a, b) => ...`.
        for i in 1..t.len() {
            if t[i] != Tok::P("=>") {
                continue;
            }
            if let Some(n) = name(i - 1) {
                self.locals.insert(n.into());
            } else if t[i - 1] == Tok::P(")") {
                let mut j = i - 1;
                while j > 0 && t[j] != Tok::P("(") {
                    j -= 1;
                    if let Some(n) = name(j) {
                        self.locals.insert(n.into());
                    }
                }
            }
        }
        let mut stack: Vec<&str> = Vec::new();
        for i in 0..t.len() {
            match &t[i] {
                Tok::P(p @ ("(" | "[" | "{")) => stack.push(p),
                Tok::P(")" | "]" | "}") => {
                    stack.pop();
                }
                Tok::Name(n) => {
                    let prev = i.checked_sub(1).map(|j| &t[j]);
                    let next = t.get(i + 1);
                    if n == "_context" {
                        self.shares_context = true;
                    }
                    let after_is = name(i.wrapping_sub(1)) == Some("is")
                        || (name(i.wrapping_sub(1)) == Some("not")
                            && name(i.wrapping_sub(2)) == Some("is"));
                    let skip = matches!(prev, Some(Tok::P("." | "|" | "?.")))
                        || after_is
                        || matches!(next, Some(Tok::P("(" | "=>")))
                        || (stack.last() == Some(&"{") && next == Some(&Tok::P(":")))
                        || (stack.last() == Some(&"(") && next == Some(&Tok::P("=")))
                        || KEYWORDS.contains(&n.as_str());
                    if !skip {
                        self.refs.insert(n.clone());
                    }
                }
                _ => {}
            }
        }
    }

    fn tag(&mut self, t: &[Tok]) {
        let Some(Tok::Name(tag)) = t.first() else {
            return;
        };
        let rest = &t[1..];
        let names = |s: &[Tok]| -> Vec<String> {
            s.iter()
                .filter_map(|x| match x {
                    Tok::Name(n) => Some(n.clone()),
                    _ => None,
                })
                .collect()
        };
        match tag.as_str() {
            "set" => match rest.iter().position(|x| *x == Tok::P("=")) {
                Some(eq) => {
                    self.locals.extend(names(&rest[..eq]));
                    self.expr(&rest[eq + 1..]);
                }
                None => self.locals.extend(names(rest)),
            },
            "for" => {
                let at = rest
                    .iter()
                    .position(|x| *x == Tok::Name("in".into()))
                    .unwrap_or(0);
                self.locals.extend(names(&rest[..at]));
                self.expr(&rest[at + 1..]);
            }
            "macro" | "import" | "from" => self.locals.extend(names(rest)),
            "include" | "embed" | "extends" => {
                if !rest.contains(&Tok::Name("only".into())) {
                    self.shares_context = true;
                }
                // `with`, `only`, `ignore missing` are keywords of the tag,
                // not variables.
                let args: Vec<Tok> = rest
                    .iter()
                    .filter(|t| {
                        !matches!(t, Tok::Name(n) if matches!(n.as_str(), "with" | "only" | "ignore" | "missing"))
                    })
                    .cloned()
                    .collect();
                self.expr(&args);
            }
            "with" => {
                for w in rest.windows(2) {
                    if let [Tok::Name(n), Tok::P(":")] = w {
                        self.locals.insert(n.clone());
                    }
                }
                if !rest.contains(&Tok::Name("only".into())) {
                    self.expr(rest);
                }
            }
            "block" => {
                if let Some(Tok::Name(n)) = rest.first() {
                    self.blocks.insert(n.clone());
                }
            }
            "if" | "elseif" | "do" | "plural" => self.expr(rest),
            _ => {}
        }
    }
}

/// Index just past the closing delimiter, skipping quoted strings.
fn close(src: &str, from: usize, end: &str) -> usize {
    let b = src.as_bytes();
    let mut i = from;
    let mut quote = 0u8;
    while i < b.len() {
        let c = b[i];
        if quote != 0 {
            if c == b'\\' {
                i += 1;
            } else if c == quote {
                quote = 0;
            }
        } else if c == b'\'' || c == b'"' {
            quote = c;
        } else if src[i..].starts_with(end) {
            return i + end.len();
        }
        i += 1;
    }
    b.len()
}

fn scan_twig(src: &str) -> TwigUse {
    let mut u = TwigUse::default();
    let mut i = 0;
    while let Some(off) = src[i..].find('{') {
        let at = i + off;
        let kind = src[at + 1..].chars().next();
        let end = match kind {
            Some('{') => "}}",
            Some('%') => "%}",
            Some('#') => "#}",
            _ => {
                i = at + 1;
                continue;
            }
        };
        let stop = close(src, at + 2, end);
        let inner = src
            .get(at + 2..stop.saturating_sub(2).max(at + 2))
            .unwrap_or("")
            .trim_matches(|c: char| c == '-' || c == '~' || c.is_whitespace());
        i = stop;
        match kind {
            Some('{') => u.expr(&tokenize(inner)),
            Some('%') => {
                let toks = tokenize(inner);
                let raw = match toks.first() {
                    Some(Tok::Name(n)) if n == "verbatim" || n == "raw" => Some(n.clone()),
                    _ => None,
                };
                if let Some(n) = raw {
                    // Skip to the matching end tag; its content is not Twig.
                    let mut j = i;
                    while let Some(o) = src[j..].find("{%") {
                        let s = j + o;
                        let e = close(src, s + 2, "%}");
                        let body = src[s + 2..e.saturating_sub(2).max(s + 2)]
                            .trim_matches(|c: char| c == '-' || c == '~' || c.is_whitespace());
                        j = e;
                        if body == format!("end{n}") {
                            break;
                        }
                    }
                    i = j;
                } else {
                    u.tag(&toks);
                }
            }
            _ => {}
        }
    }
    u
}

// ---------------------------------------------------------------- Rules

/// Check one component. Returns `{"name","status","issues"}`.
pub fn check(name: &str, yaml: &str, twig: &str, css: &str) -> Value {
    let _ = css;
    let mut issues = Vec::new();
    if !valid_machine_name(name) {
        issues.push(issue(
            "invalid-machine-name",
            WARNING,
            None,
            format!("Drupal may not discover `{name}` because component machine names must start with a lowercase letter and use only letters, digits, `_` and `-`."),
            Value::Null,
        ));
    }
    let doc = serde_yaml::from_str::<serde_yaml::Value>(yaml)
        .map_err(|e| e.to_string())
        .and_then(|v| serde_json::to_value(v).map_err(|e| e.to_string()));
    let doc = match doc {
        Ok(Value::Object(m)) => Value::Object(m),
        Ok(Value::Null) => Value::Object(Map::new()),
        Ok(_) => {
            issues.push(issue("yaml-invalid", BLOCKER, None, "Canvas cannot load this component because its .component.yml is not a mapping of keys.".into(), Value::Null));
            return finish(name, issues);
        }
        Err(e) => {
            let e = e.lines().next().unwrap_or("").to_string();
            issues.push(issue("yaml-invalid", BLOCKER, None, format!("Canvas cannot load this component because its .component.yml does not parse: {e}"), Value::Null));
            return finish(name, issues);
        }
    };

    if !doc["name"].as_str().is_some_and(|n| !n.trim().is_empty()) {
        issues.push(issue(
            "missing-name",
            WARNING,
            None,
            "The component has no `name`, so Canvas lists it by its machine name.".into(),
            Value::Null,
        ));
    }
    if doc["noUi"] == true {
        issues.push(issue("hidden-by-status", WARNING, None, "The component sets `noUi: true`, which tells page builders such as Canvas to keep it out of the library.".into(), Value::Null));
    }
    if doc["status"] == "obsolete" {
        issues.push(issue(
            "hidden-by-status",
            WARNING,
            None,
            "The component has `status: obsolete`, so Canvas will not offer it for new content."
                .into(),
            Value::Null,
        ));
    }
    if doc["group"] == "Elements" {
        issues.push(issue("reserved-category", BLOCKER, None, "Canvas rejects this component because `group: Elements` is reserved for Canvas's own elements.".into(), Value::Null));
    }

    let slots: Vec<String> = doc["slots"]
        .as_object()
        .map(|m| m.keys().cloned().collect())
        .unwrap_or_default();
    for s in &slots {
        if !doc["slots"][s]["title"]
            .as_str()
            .is_some_and(|t| !t.trim().is_empty())
        {
            issues.push(issue(
                "slot-missing-title",
                BLOCKER,
                Some(s),
                format!("Canvas rejects this component because the slot `{s}` has no `title`."),
                Value::Null,
            ));
        }
    }

    let empty = Map::new();
    let props = doc["props"]["properties"].as_object().unwrap_or(&empty);
    let required: HashSet<&str> = doc["props"]["required"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();

    for (key, s) in props {
        let k = key.as_str();
        let req = required.contains(k);
        if !s.is_object() {
            issues.push(issue(
                "unsupported-prop-shape",
                BLOCKER,
                Some(k),
                format!(
                    "Canvas rejects this component because the prop `{k}` is not a schema mapping."
                ),
                Value::Null,
            ));
            continue;
        }
        if !s["title"].as_str().is_some_and(|t| !t.trim().is_empty()) {
            issues.push(issue(
                "prop-missing-title",
                BLOCKER,
                Some(k),
                format!("Canvas rejects this component because the prop `{k}` has no `title` to label its field."),
                fix("add-title", k, Some(json!(humanize(k)))),
            ));
        }
        let enums = [&s["enum"], &s["items"]["enum"]];
        if enums
            .iter()
            .any(|e| e.as_array().is_some_and(|a| a.iter().any(|v| v == "")))
        {
            issues.push(issue(
                "empty-enum-value",
                BLOCKER,
                Some(k),
                format!("Canvas rejects this component because the prop `{k}` lists an empty string as an allowed value."),
                Value::Null,
            ));
        }
        if s["enum"].is_array() && !s["meta:enum"].is_object() {
            issues.push(issue(
                "enum-missing-labels",
                WARNING,
                Some(k),
                format!(
                    "Editors see the raw values of `{k}` because it has no `meta:enum` labels."
                ),
                Value::Null,
            ));
        }
        let shape = shape_problem(s);
        if let Some(why) = &shape {
            issues.push(issue(
                "unsupported-prop-shape",
                BLOCKER,
                Some(k),
                format!("Canvas rejects this component because the prop `{k}` {why}, and Canvas has no field widget for that shape."),
                Value::Null,
            ));
        }
        if types(s) == ["array"] {
            let min = s["minItems"].as_u64();
            if req && min.is_none_or(|m| m < 1) {
                issues.push(issue(
                    "array-min-items",
                    BLOCKER,
                    Some(k),
                    format!("Canvas rejects this component because the required list prop `{k}` does not set `minItems: 1`."),
                    fix("drop-required", k, None),
                ));
            } else if !req && s.get("minItems").is_some() {
                issues.push(issue(
                    "array-min-items",
                    BLOCKER,
                    Some(k),
                    format!("Canvas rejects this component because the optional list prop `{k}` sets `minItems`; only required lists may."),
                    Value::Null,
                ));
            }
        }
        if is_entity_ref(s) {
            continue;
        }
        let example = s["examples"].get(0);
        match example {
            None if req => issues.push(issue(
                "required-without-example",
                BLOCKER,
                Some(k),
                format!("Canvas rejects this component because the required prop `{k}` has no example to use as its default."),
                example_fix(k, s),
            )),
            Some(v) if shape.is_none() && !matches(v, s) => issues.push(issue(
                "example-outside-schema",
                BLOCKER,
                Some(k),
                format!("Canvas rejects this component because the example for `{k}` ({}) does not match its type or allowed values.", short(v)),
                example_fix(k, s),
            )),
            _ => {}
        }
    }

    // Twig cross-checks.
    let used = scan_twig(twig);
    let declared = |n: &str| props.contains_key(n) || slots.iter().any(|s| s == n);
    for v in &used.refs {
        if declared(v) || used.locals.contains(v) || GLOBALS.contains(&v.as_str()) {
            continue;
        }
        issues.push(issue(
            "undeclared-twig-variable",
            WARNING,
            Some(v),
            format!("The template uses `{v}`, but it is not a prop or slot, so Canvas never passes a value and it renders empty."),
            fix("declare-prop", v, Some(json!("string"))),
        ));
    }
    if !used.shares_context {
        for k in props.keys() {
            if !used.refs.contains(k) {
                issues.push(issue(
                    "unused-prop",
                    WARNING,
                    Some(k),
                    format!(
                        "Editors get a field for `{k}` in Canvas, but the template never uses it."
                    ),
                    fix("remove-prop", k, None),
                ));
            }
        }
        for s in &slots {
            if !used.refs.contains(s) && !used.blocks.contains(s) {
                issues.push(issue(
                    "unprinted-slot",
                    WARNING,
                    Some(s),
                    format!("Editors can drop components into the slot `{s}` in Canvas, but the template never prints it."),
                    Value::Null,
                ));
            }
        }
    }
    finish(name, issues)
}

/// An add-example fix, or null when no safe example can be made.
fn example_fix(k: &str, s: &Value) -> Value {
    suggest(k, s).map_or(Value::Null, |v| fix("add-example", k, Some(v)))
}

fn short(v: &Value) -> String {
    let s = v.to_string();
    if s.chars().count() > 40 {
        s.chars().take(37).collect::<String>() + "..."
    } else {
        s
    }
}

fn finish(name: &str, issues: Vec<Value>) -> Value {
    let status = if issues.iter().any(|i| i["severity"] == BLOCKER) {
        "hidden"
    } else if issues.is_empty() {
        "ready"
    } else {
        "warnings"
    };
    json!({"name":name,"status":status,"issues":issues})
}

fn rank(status: &Value) -> u8 {
    match status.as_str() {
        Some("hidden") => 0,
        Some("warnings") => 1,
        _ => 2,
    }
}

/// Full report for a `project::discover` result.
pub fn report(scan: &Value) -> Value {
    let mut components = Vec::new();
    for theme in scan["themes"].as_array().into_iter().flatten() {
        for c in theme["components"].as_array().into_iter().flatten() {
            let s = |k: &str| c[k].as_str().unwrap_or("").to_string();
            let r = check(&s("name"), &s("yaml"), &s("twig"), &s("css"));
            components.push(json!({
                "theme": theme["id"],
                "name": r["name"],
                "path": c["path"],
                "status": r["status"],
                "issues": r["issues"],
            }));
        }
    }
    components.sort_by(|a, b| {
        rank(&a["status"])
            .cmp(&rank(&b["status"]))
            .then_with(|| a["name"].as_str().cmp(&b["name"].as_str()))
    });
    let count = |s: &str| components.iter().filter(|c| c["status"] == s).count();
    json!({
        "summary": {
            "components": components.len(),
            "ready": count("ready"),
            "warnings": count("warnings"),
            "hidden": count("hidden"),
        },
        "components": components,
    })
}

// ---------------------------------------------------------------- Schema changes

fn parse_doc(yaml: &str) -> Result<Value, String> {
    let doc = serde_yaml::from_str::<serde_yaml::Value>(yaml)
        .map_err(|e| e.to_string())
        .and_then(|v| serde_json::to_value(v).map_err(|e| e.to_string()))?;
    match doc {
        Value::Object(m) => Ok(Value::Object(m)),
        Value::Null => Ok(Value::Object(Map::new())),
        _ => Err("The .component.yml is not a mapping of keys".into()),
    }
}

fn change(kind: &str, prop: Option<&str>, message: String) -> Value {
    json!({"kind":kind,"prop":prop,"message":message})
}

/// What Canvas stores for a prop: its types, `$ref` and item shape.
fn shape_key(s: &Value) -> String {
    let mut t = types(s);
    t.sort_unstable();
    let mut key = format!("{}#{}", t.join("|"), s["$ref"].as_str().unwrap_or(""));
    if t.contains(&"array") {
        key += &format!("[{}]", shape_key(&s["items"]));
    }
    key
}

/// "`string`", "`image`", "a list of `string`".
fn describe(s: &Value) -> String {
    if let Some(r) = s["$ref"].as_str().filter(|r| !r.is_empty()) {
        return format!("`{}`", r.rsplit('/').next().unwrap_or(r));
    }
    let t = types(s);
    if t == ["array"] {
        return format!("a list of {}", describe(&s["items"]));
    }
    if t.is_empty() {
        "no type".into()
    } else {
        format!("`{}`", t.join(" or "))
    }
}

fn label(v: &Value) -> String {
    v.as_str().map_or_else(|| v.to_string(), str::to_string)
}

fn enum_of(s: &Value) -> Option<&Vec<Value>> {
    s["enum"]
        .as_array()
        .or_else(|| s["items"]["enum"].as_array())
}

fn plain_key(key: &str) -> String {
    key.chars()
        .filter(char::is_ascii_alphanumeric)
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

/// How alike two props look by name and title; 0 means unrelated.
fn similarity(a: &str, sa: &Value, b: &str, sb: &Value) -> usize {
    let words = |k: &str, s: &Value| -> BTreeSet<String> {
        let mut text = humanize(k);
        if let Some(t) = s["title"].as_str() {
            text.push(' ');
            text += t;
        }
        text.to_lowercase()
            .split(|c: char| !c.is_ascii_alphanumeric())
            .filter(|w| w.len() >= 3)
            .map(str::to_string)
            .collect()
    };
    let mut score = words(a, sa).intersection(&words(b, sb)).count();
    let (pa, pb) = (plain_key(a), plain_key(b));
    let prefix = pa
        .chars()
        .zip(pb.chars())
        .take_while(|(x, y)| x == y)
        .count();
    if pa.len() >= 3 && pb.len() >= 3 && (pa.contains(&pb) || pb.contains(&pa) || prefix >= 4) {
        score += 1;
    }
    if !sa["title"].is_null() && sa["title"] == sb["title"] {
        score += 2;
    }
    score
}

fn tightened(key: &str, before: &Value, after: &Value, out: &mut Vec<Value>) {
    let mut push = |what: String| {
        out.push(change(
            "prop-constraint-tightened",
            Some(key),
            format!("Values already saved in `{key}` may stop validating: {what}."),
        ))
    };
    for (k, lower) in [
        ("maxLength", true),
        ("maxItems", true),
        ("maximum", true),
        ("exclusiveMaximum", true),
        ("minLength", false),
        ("minItems", false),
        ("minimum", false),
        ("exclusiveMinimum", false),
    ] {
        let (b, a) = (&before[k], &after[k]);
        match (b.as_f64(), a.as_f64()) {
            (None, Some(_)) => push(format!("`{k}` is now {a}")),
            (Some(o), Some(n)) if (lower && n < o) || (!lower && n > o) => {
                push(format!("`{k}` changed from {b} to {a}"))
            }
            _ => {}
        }
    }
    match (before["pattern"].as_str(), after["pattern"].as_str()) {
        (None, Some(p)) => push(format!("it must now match the pattern `{p}`")),
        (Some(o), Some(p)) if o != p => push(format!("the pattern changed from `{o}` to `{p}`")),
        _ => {}
    }
}

fn compare_prop(k: &str, b: &Value, a: &Value, breaking: &mut Vec<Value>, safe: &mut Vec<Value>) {
    if shape_key(b) != shape_key(a) {
        breaking.push(change(
            "prop-type-changed",
            Some(k),
            format!(
                "Pages that already use this component store `{k}` as {}, which does not fit the new type {}.",
                describe(b),
                describe(a)
            ),
        ));
        return;
    }
    let fmt = |s: &Value| {
        s["format"]
            .as_str()
            .or(s["contentMediaType"].as_str())
            .map(str::to_string)
    };
    if fmt(b) != fmt(a) {
        let name = |f: Option<String>| f.map_or("plain text".to_string(), |f| format!("`{f}`"));
        breaking.push(change(
            "prop-format-changed",
            Some(k),
            format!(
                "Values already saved in `{k}` were entered as {}, and Canvas now expects {}.",
                name(fmt(b)),
                name(fmt(a))
            ),
        ));
    }
    match (enum_of(b), enum_of(a)) {
        (Some(old), Some(new)) => {
            for v in old.iter().filter(|v| !new.contains(v)) {
                breaking.push(change(
                    "enum-value-removed",
                    Some(k),
                    format!(
                        "Pages that chose `{}` for `{k}` no longer have an allowed value.",
                        label(v)
                    ),
                ));
            }
            for v in new.iter().filter(|v| !old.contains(v)) {
                safe.push(change(
                    "enum-value-added",
                    Some(k),
                    format!("Editors can now choose `{}` for `{k}`.", label(v)),
                ));
            }
        }
        (None, Some(new)) => breaking.push(change(
            "prop-constraint-tightened",
            Some(k),
            format!(
                "`{k}` is now limited to {}; values already saved outside that list stop validating.",
                new.iter().map(label).collect::<Vec<_>>().join(", ")
            ),
        )),
        _ => {}
    }
    tightened(k, b, a, breaking);
    if b["title"] != a["title"] {
        safe.push(change(
            "title-changed",
            Some(k),
            format!(
                "Editors see the field `{k}` labelled \"{}\" instead of \"{}\".",
                label(&a["title"]),
                label(&b["title"])
            ),
        ));
    }
    if b["description"] != a["description"] {
        safe.push(change(
            "description-changed",
            Some(k),
            format!("The help text for `{k}` changed; saved values are unaffected."),
        ));
    }
    if b["examples"] != a["examples"] {
        safe.push(change(
            "example-changed",
            Some(k),
            format!("New instances of this component start with a different `{k}`; existing pages keep their values."),
        ));
    }
}

/// What changes for pages that already use a component when its
/// `.component.yml` goes from `before_yaml` to `after_yaml`.
/// Returns `{"breaking":[...],"safe":[...]}`, each item `{"kind","prop","message"}`.
pub fn schema_changes(before_yaml: &str, after_yaml: &str) -> Value {
    let (before, after) = match (parse_doc(before_yaml), parse_doc(after_yaml)) {
        (Ok(b), Ok(a)) => (b, a),
        (Err(e), _) | (_, Err(e)) => {
            let e = e.lines().next().unwrap_or("").to_string();
            return json!({"breaking":[],"safe":[],"error":format!("Cannot compare schemas: {e}")});
        }
    };
    let mut breaking = Vec::new();
    let mut safe = Vec::new();
    let empty = Map::new();
    let props = |d: &Value| {
        d["props"]["properties"]
            .as_object()
            .unwrap_or(&empty)
            .clone()
    };
    let required = |d: &Value| -> BTreeSet<String> {
        d["props"]["required"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .map(str::to_string)
            .collect()
    };
    let (bp, ap) = (props(&before), props(&after));
    let (br, ar) = (required(&before), required(&after));

    if before["name"] != after["name"] {
        safe.push(change(
            "title-changed",
            None,
            format!(
                "The library lists this component as \"{}\" instead of \"{}\".",
                label(&after["name"]),
                label(&before["name"])
            ),
        ));
    }
    if before["description"] != after["description"] {
        safe.push(change(
            "description-changed",
            None,
            "The component description changed; pages are unaffected.".into(),
        ));
    }

    let added: Vec<&String> = ap.keys().filter(|k| !bp.contains_key(*k)).collect();
    let mut renamed_to: HashSet<&str> = HashSet::new();
    for (k, b) in &bp {
        let Some(a) = ap.get(k) else {
            let guess = added
                .iter()
                .filter(|n| !renamed_to.contains(n.as_str()) && shape_key(b) == shape_key(&ap[**n]))
                .map(|n| (similarity(k, b, n, &ap[*n]), *n))
                .filter(|(score, _)| *score > 0)
                .max_by_key(|(score, _)| *score);
            let mut message =
                format!("Pages that already use this component lose the value of `{k}`.");
            if let Some((_, n)) = guess {
                renamed_to.insert(n);
                message += &format!(" It looks like `{k}` was renamed to `{n}`; Canvas treats this as a removal, so keep the old name to preserve saved values.");
            }
            breaking.push(change("prop-removed", Some(k), message));
            continue;
        };
        compare_prop(k, b, a, &mut breaking, &mut safe);
        if ar.contains(k) && !br.contains(k) {
            breaking.push(change(
                "prop-now-required",
                Some(k),
                format!("`{k}` is now required, so pages that left it empty stop validating until someone fills it in."),
            ));
        }
    }
    for k in added {
        if ar.contains(k) {
            safe.push(change(
                "prop-added",
                Some(k),
                format!("Editors get a new required field `{k}`; existing pages use its example value until edited."),
            ));
        } else {
            safe.push(change(
                "optional-prop-added",
                Some(k),
                format!("Editors get a new optional field `{k}`; existing pages are unchanged."),
            ));
        }
    }

    let slots = |d: &Value| d["slots"].as_object().unwrap_or(&empty).clone();
    let (bs, as_) = (slots(&before), slots(&after));
    for (k, b) in &bs {
        match as_.get(k) {
            None => breaking.push(change(
                "slot-removed",
                Some(k),
                format!("Components placed in the slot `{k}` on existing pages are lost."),
            )),
            Some(a) if a["title"] != b["title"] => safe.push(change(
                "title-changed",
                Some(k),
                format!(
                    "Editors see the slot `{k}` labelled \"{}\" instead of \"{}\".",
                    label(&a["title"]),
                    label(&b["title"])
                ),
            )),
            _ => {}
        }
    }
    for k in as_.keys().filter(|k| !bs.contains_key(*k)) {
        safe.push(change(
            "slot-added",
            Some(k),
            format!("Editors get a new slot `{k}` to place components in."),
        ));
    }
    json!({"breaking":breaking,"safe":safe})
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kinds(r: &Value, side: &str) -> Vec<String> {
        r[side]
            .as_array()
            .unwrap()
            .iter()
            .map(|i| {
                format!(
                    "{}:{}",
                    i["kind"].as_str().unwrap(),
                    i["prop"].as_str().unwrap_or("")
                )
            })
            .collect()
    }

    const BASE: &str = r#"
name: Card
description: A card
props:
  required: [title]
  properties:
    title: {type: string, title: Title, maxLength: 80, examples: [Hi]}
    subtitle: {type: string, title: Subtitle}
    tone: {type: string, title: Tone, enum: [light, dark]}
    count: {type: integer, title: Count, minimum: 0, maximum: 10}
    when: {type: string, title: When, format: date}
    code: {type: string, title: Code}
slots:
  body: {title: Body}
  footer: {title: Footer}
"#;

    #[test]
    fn include_keywords_are_not_variables() {
        let yaml = "name: Card\nprops:\n  type: object\n  properties:\n    title: {type: string, title: Title, examples: [Hi]}\n";
        let twig = "{% include 'summit:button' with {label: title} only %}{% include 'x.twig' ignore missing %}";
        let out = check("card", yaml, twig, "");
        assert!(
            !out["issues"].as_array().unwrap().iter().any(|i| i["rule"] == "undeclared-twig-variable"),
            "{out}"
        );
    }

    #[test]
    fn identical_schema_has_no_changes() {
        assert_eq!(schema_changes(BASE, BASE), json!({"breaking":[],"safe":[]}));
    }

    #[test]
    fn breaking_kinds() {
        let after = r#"
name: Card
description: A card
props:
  required: [title, tone]
  properties:
    title: {type: string, title: Title, maxLength: 40, examples: [Hi]}
    tone: {type: string, title: Tone, enum: [light]}
    count: {type: string, title: Count}
    when: {type: string, title: When, format: date-time}
    code: {type: string, title: Code, pattern: '^[A-Z]+$'}
slots:
  body: {title: Body}
"#;
        let r = schema_changes(BASE, after);
        assert_eq!(
            kinds(&r, "breaking"),
            [
                "prop-constraint-tightened:code",
                "prop-type-changed:count",
                "prop-removed:subtitle",
                "prop-constraint-tightened:title",
                "enum-value-removed:tone",
                "prop-now-required:tone",
                "prop-format-changed:when",
                "slot-removed:footer",
            ]
        );
        assert_eq!(
            r["breaking"][2]["message"],
            "Pages that already use this component lose the value of `subtitle`."
        );
        assert!(r["breaking"][3]["message"]
            .as_str()
            .unwrap()
            .contains("from 80 to 40"));
        assert_eq!(kinds(&r, "safe"), Vec::<String>::new());
    }

    #[test]
    fn numeric_bounds_and_new_enum_tighten() {
        let before = "props:\n  properties:\n    n: {type: integer, title: N, minimum: 0, maximum: 10}\n    s: {type: string, title: S}\n";
        let after = "props:\n  properties:\n    n: {type: integer, title: N, minimum: 1, maximum: 5}\n    s: {type: string, title: S, enum: [a]}\n";
        let r = schema_changes(before, after);
        assert_eq!(
            kinds(&r, "breaking"),
            [
                "prop-constraint-tightened:n",
                "prop-constraint-tightened:n",
                "prop-constraint-tightened:s"
            ]
        );
        // Loosening is not breaking.
        let r = schema_changes(after, before);
        assert_eq!(kinds(&r, "breaking"), Vec::<String>::new());
    }

    #[test]
    fn rename_hint() {
        let before = "props:\n  properties:\n    subtitle: {type: string, title: Subtitle}\n    hero_image: {type: object, title: Image, $ref: json-schema-definitions://canvas.module/image}\n";
        let after = "props:\n  properties:\n    sub_title: {type: string, title: Sub title}\n    picture: {type: object, title: Image, $ref: json-schema-definitions://canvas.module/image}\n    count: {type: integer, title: Count}\n";
        let r = schema_changes(before, after);
        let msg = |i: usize| r["breaking"][i]["message"].as_str().unwrap().to_string();
        assert_eq!(
            kinds(&r, "breaking"),
            ["prop-removed:hero_image", "prop-removed:subtitle"]
        );
        assert!(msg(0).contains("looks like `hero_image` was renamed to `picture`"));
        assert!(msg(1).contains(
            "looks like `subtitle` was renamed to `sub_title`; Canvas treats this as a removal"
        ));
        // Different type: no hint.
        let after = "props:\n  properties:\n    sub_title: {type: integer, title: Subtitle}\n";
        let r = schema_changes(
            "props:\n  properties:\n    subtitle: {type: string, title: Subtitle}\n",
            after,
        );
        assert!(!r["breaking"][0]["message"]
            .as_str()
            .unwrap()
            .contains("renamed"));
    }

    #[test]
    fn safe_kinds() {
        let after = r#"
name: Feature card
description: A better card
props:
  required: [title, badge]
  properties:
    title: {type: string, title: Heading, maxLength: 80, examples: [Hello], description: Main text}
    subtitle: {type: string, title: Subtitle}
    tone: {type: string, title: Tone, enum: [light, dark, brand]}
    count: {type: integer, title: Count, minimum: 0, maximum: 10}
    when: {type: string, title: When, format: date}
    code: {type: string, title: Code}
    badge: {type: string, title: Badge, examples: [New]}
    note: {type: string, title: Note}
slots:
  body: {title: Content}
  footer: {title: Footer}
  aside: {title: Aside}
"#;
        let r = schema_changes(BASE, after);
        assert_eq!(kinds(&r, "breaking"), Vec::<String>::new());
        assert_eq!(
            kinds(&r, "safe"),
            [
                "title-changed:",
                "description-changed:",
                "title-changed:title",
                "description-changed:title",
                "example-changed:title",
                "enum-value-added:tone",
                "prop-added:badge",
                "optional-prop-added:note",
                "title-changed:body",
                "slot-added:aside",
            ]
        );
    }

    #[test]
    fn unparsable_yaml_reports_error() {
        let r = schema_changes("props: [", BASE);
        assert!(r["error"].is_string());
        assert_eq!(r["breaking"], json!([]));
    }

    fn rules(r: &Value) -> Vec<String> {
        r["issues"]
            .as_array()
            .unwrap()
            .iter()
            .map(|i| {
                format!(
                    "{}:{}",
                    i["rule"].as_str().unwrap(),
                    i["prop"].as_str().unwrap_or("")
                )
            })
            .collect()
    }

    const CLEAN: &str = r#"
name: Card
status: stable
props:
  type: object
  required: [title]
  properties:
    title:
      type: string
      title: Title
      examples: ["Hello"]
    size:
      type: string
      title: Size
      enum: [small, large]
      meta:enum: {small: Small, large: Large}
    tags:
      type: array
      title: Tags
      items: {type: string}
    image:
      type: object
      title: Image
      $ref: json-schema-definitions://canvas.module/image
slots:
  body:
    title: Body
"#;
    const CLEAN_TWIG: &str = r#"
{% set classes = ['card', 'card--' ~ size|default('small')] %}
<article{{ attributes.addClass(classes) }}>
  {% if image %}<img src="{{ image.src }}" alt="{{ image.alt }}">{% endif %}
  <h2>{{ title|upper }}</h2>
  <ul>{% for tag in tags %}<li class="{{ loop.index is even ? 'e' : 'o' }}">{{ tag }}</li>{% endfor %}</ul>
  {% block body %}{% endblock %}
</article>"#;

    #[test]
    fn clean_component_has_no_issues() {
        let r = check("card", CLEAN, CLEAN_TWIG, "");
        assert_eq!(rules(&r), Vec::<String>::new());
        assert_eq!(r["status"], "ready");
    }

    #[test]
    fn invalid_yaml_and_name() {
        let r = check("Card!", "props: [", "", "");
        assert_eq!(rules(&r), ["invalid-machine-name:", "yaml-invalid:"]);
        assert_eq!(r["status"], "hidden");
        let r = check("card", "- a\n- b", "", "");
        assert_eq!(rules(&r), ["yaml-invalid:"]);
    }

    #[test]
    fn missing_name_and_status() {
        let r = check("card", "noUi: true\nstatus: obsolete", "", "");
        assert_eq!(
            rules(&r),
            ["missing-name:", "hidden-by-status:", "hidden-by-status:"]
        );
        assert_eq!(r["status"], "warnings");
    }

    #[test]
    fn titles_examples_and_fixes() {
        let y = r#"
name: X
props:
  type: object
  required: [hero_title, count, when]
  properties:
    hero_title: {type: string}
    count: {type: integer, title: Count, minimum: 3}
    when: {type: string, title: When, format: date}
    level: {type: string, title: Level, enum: [a, b], meta:enum: {a: A, b: B}, examples: [c]}
"#;
        let r = check(
            "x",
            y,
            "{{ hero_title }}{{ count }}{{ when }}{{ level }}",
            "",
        );
        assert_eq!(
            rules(&r),
            [
                "required-without-example:count",
                "prop-missing-title:hero_title",
                "required-without-example:hero_title",
                "example-outside-schema:level",
                "required-without-example:when",
            ]
        );
        let find = |rule: &str, p: &str| {
            r["issues"]
                .as_array()
                .unwrap()
                .iter()
                .find(|i| i["rule"] == rule && i["prop"] == p)
                .unwrap()["fix"]
                .clone()
        };
        assert_eq!(
            find("prop-missing-title", "hero_title"),
            json!({"kind":"add-title","prop":"hero_title","value":"Hero title"})
        );
        assert_eq!(find("required-without-example", "count")["value"], 3);
        assert_eq!(
            find("required-without-example", "when")["value"],
            "2026-01-01"
        );
        assert_eq!(
            find("required-without-example", "hero_title")["value"],
            "Example hero title"
        );
        assert_eq!(find("example-outside-schema", "level")["value"], "a");
        assert_eq!(r["status"], "hidden");
    }

    #[test]
    fn example_type_mismatch() {
        let y =
            "name: X\nprops:\n  properties:\n    n: {type: integer, title: N, examples: ['3']}\n";
        let r = check("x", y, "{{ n }}", "");
        assert_eq!(rules(&r), ["example-outside-schema:n"]);
        assert_eq!(r["issues"][0]["fix"]["value"], 1);
    }

    #[test]
    fn unsupported_shapes_and_arrays() {
        let y = r#"
name: X
props:
  required: [list]
  properties:
    blob: {type: object, title: Blob}
    either: {type: [string, integer], title: Either}
    nested: {type: array, title: Nested, items: {type: array, items: {type: string}}}
    list: {type: array, title: List, items: {type: string}, examples: [[a]]}
    opt: {type: array, title: Opt, minItems: 1, items: {type: string}}
"#;
        let r = check(
            "x",
            y,
            "{{ blob }}{{ either }}{{ nested }}{{ list }}{{ opt }}",
            "",
        );
        let got = rules(&r);
        for want in [
            "unsupported-prop-shape:blob",
            "unsupported-prop-shape:either",
            "unsupported-prop-shape:nested",
            "array-min-items:list",
            "array-min-items:opt",
        ] {
            assert!(got.contains(&want.to_string()), "{want} in {got:?}");
        }
        let list = r["issues"]
            .as_array()
            .unwrap()
            .iter()
            .find(|i| i["rule"] == "array-min-items" && i["prop"] == "list")
            .unwrap();
        assert_eq!(list["fix"], json!({"kind":"drop-required","prop":"list"}));
    }

    #[test]
    fn enums_slots_and_group() {
        let y = r#"
name: X
group: Elements
props:
  properties:
    tone: {type: string, title: Tone, enum: ['', dark]}
slots:
  footer: {}
"#;
        let r = check("x", y, "{{ tone }}{{ footer }}", "");
        assert_eq!(
            rules(&r),
            [
                "reserved-category:",
                "slot-missing-title:footer",
                "empty-enum-value:tone",
                "enum-missing-labels:tone"
            ]
        );
    }

    #[test]
    fn twig_cross_checks() {
        let y = r#"
name: X
props:
  properties:
    heading: {type: string, title: Heading}
    unused: {type: string, title: Unused}
slots:
  aside: {title: Aside}
"#;
        let r = check(
            "x",
            y,
            "<h2>{{ heading }}</h2>{% if subtitle %}{{ subtitle }}{% endif %}",
            "",
        );
        assert_eq!(
            rules(&r),
            [
                "undeclared-twig-variable:subtitle",
                "unused-prop:unused",
                "unprinted-slot:aside"
            ]
        );
        assert_eq!(
            r["issues"][0]["fix"],
            json!({"kind":"declare-prop","prop":"subtitle","value":"string"})
        );
        assert_eq!(
            r["issues"][1]["fix"],
            json!({"kind":"remove-prop","prop":"unused"})
        );
    }

    #[test]
    fn twig_scopes_do_not_produce_false_positives() {
        let y = "name: X\nprops:\n  properties:\n    items: {type: array, title: Items, items: {type: string}}\n    label: {type: string, title: Label}\n";
        let twig = r#"
{# {{ commented_out }} #}
{% macro badge(text, tone = 'info') %}<b class="{{ tone }}">{{ text }}</b>{% endmacro %}
{% import _self as ui %}
{% from 'x.twig' import helper as h %}
{% set total = items|length %}
{% set captured %}{{ label }}{% endset %}
{% for key, item in items|filter(i => i is not empty) %}
  {{ ui.badge(item ~ key, tone: 'dark') }} {{ h(item) }} {{ loop.index }} of {{ total }}
{% else %}none{% endfor %}
{% with { local: 1 } %}{{ local }}{% endwith %}
{{ captured|t({'@count': total}) }}
{{ {'class': ['a'], 'data-x': label}|json_encode }}
{{ "string with {{ fake }}" }}
{% verbatim %}{{ not_a_var }}{% endverbatim %}
{{- range(1, 3)|join(',') -}}
{{ items|map((v, i) => v ~ i)|join }}
{{ label is defined ? label : 'x' }}
"#;
        let r = check("x", y, twig, "");
        assert_eq!(rules(&r), Vec::<String>::new());
    }

    #[test]
    fn include_without_only_skips_unused_checks() {
        let y = "name: X\nprops:\n  properties:\n    a: {type: string, title: A}\n";
        let r = check("x", y, "{% include 'other.twig' %}", "");
        assert_eq!(rules(&r), Vec::<String>::new());
    }

    #[test]
    fn report_sorts_and_counts() {
        let scan = json!({"themes":[{"id":"t","components":[
            {"name":"b","path":"components/b","twig":CLEAN_TWIG,"css":"","yaml":CLEAN},
            {"name":"a","path":"components/a","twig":"","css":"","yaml":"props: ["},
            {"name":"c","path":"components/c","twig":"{{ x }}","css":"","yaml":"name: C"}
        ]}]});
        let r = report(&scan);
        assert_eq!(
            r["summary"],
            json!({"components":3,"ready":1,"warnings":1,"hidden":1})
        );
        let order: Vec<_> = r["components"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| c["name"].as_str().unwrap())
            .collect();
        assert_eq!(order, ["a", "c", "b"]);
        assert_eq!(r["components"][0]["theme"], "t");
        assert_eq!(r["components"][0]["path"], "components/a");
    }

    #[test]
    fn humanize_keys() {
        assert_eq!(humanize("hero_image"), "Hero image");
        assert_eq!(humanize("heroImage"), "Hero image");
        assert_eq!(humanize("cta-url"), "Cta url");
    }
}
