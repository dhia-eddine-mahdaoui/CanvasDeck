use serde_json::Value;
use std::{
    io::{Read, Write},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

fn destination(value: &str) -> Result<(&str, Option<u16>), String> {
    let invalid =
        "Enter an SSH alias or user@host with an optional port, such as deploy@example.org:2222";
    let (target, port) = match value.split_once(':') {
        Some((target, p)) if p.bytes().all(|b| b.is_ascii_digit()) => (
            target,
            Some(p.parse::<u16>().ok().filter(|n| *n > 0).ok_or(invalid)?),
        ),
        Some(_) => return Err(invalid.into()),
        None => (value, None),
    };
    let valid = |s: &str| {
        s.len() <= 253
            && s.as_bytes().first().is_some_and(u8::is_ascii_alphanumeric)
            && s.bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
    };
    let ok = match target.split_once('@') {
        Some((user, host)) => valid(user) && valid(host),
        None => valid(target),
    };
    if !ok {
        return Err(invalid.into());
    }
    Ok((target, port))
}
fn validate(host: &str, root: &str) -> Result<(), String> {
    destination(host)?;
    if root.len() > 2048
        || !root.starts_with('/')
        || root.split('/').skip(1).any(|part| {
            matches!(part, "" | "." | "..")
                || !part
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_' | b' '))
        })
    {
        return Err("Enter an absolute project path without traversal or trailing slash".into());
    }
    Ok(())
}

// The path is encoded as hex in stdin. Only the constant Python invocation reaches the shell.
const SCAN: &str = r#"
import os, stat, json, re, sys
sys.setrecursionlimit(200)
flags=os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW
base=os.open('/',flags)
for part in root.split('/')[1:]:
    child=os.open(part,flags,dir_fd=base)
    os.close(base)
    base=child
themes=[]
fields=set()
tokens=set()
budget=12*1024*1024
entries=50000
def read(fd,name):
    global budget
    try:
        m=os.stat(name,dir_fd=fd,follow_symlinks=False)
        if not stat.S_ISREG(m.st_mode) or m.st_size>1048576: return ''
        f=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=fd)
        with os.fdopen(f,'rb') as stream:
            if not stat.S_ISREG(os.fstat(f).st_mode): return ''
            data=stream.read(1048577)
            budget-=len(data)
            if budget<0: raise ValueError('project too large')
            return data.decode('utf8') if len(data)<=1048576 else ''
    except (OSError,UnicodeError): return ''
def prop(text,key):
    for line in text.splitlines():
        k,sep,v=line.partition(':')
        if sep and k.strip()==key: return v.partition('#')[0].strip().strip(chr(34)+chr(39))
    return ''
def walk(fd,path,theme,depth):
    global entries
    files=[]
    dirs=[]
    with os.scandir(fd) as items:
        for item in items:
            entries-=1
            if entries<0: raise ValueError('too many files')
            name=item.name
            if name.startswith('.'): continue
            if item.is_file(follow_symlinks=False): files.append(name)
            elif item.is_dir(follow_symlinks=False) and name not in ('vendor','node_modules','core','target','files','cache'): dirs.append(name)
    files.sort()
    for name in files:
        if name.endswith('.info.yml'):
            data=read(fd,name)
            if prop(data,'type')=='theme':
                theme=dict(name=prop(data,'name') or name[:-9],path=path,components=[])
                themes.append(theme)
                break
    for name in files:
        if name.startswith(('field.field.','field.storage.')) and name.endswith('.yml'):
            field=prop(read(fd,name),'field_name')
            if field: fields.add(field)
        if name.endswith('.css'):
            tokens.update(re.findall(r'(--[A-Za-z0-9_-]+)\s*:',read(fd,name)))
        if theme and name.endswith('.component.yml'):
            slug=name[:-14]
            yaml=read(fd,name)
            if yaml: theme['components'].append(dict(name=slug,path=path,yaml=yaml,twig=read(fd,slug+'.twig'),css=read(fd,slug+'.css')))
    if depth>=24: return
    for name in sorted(dirs):
        try: child=os.open(name,flags,dir_fd=fd)
        except OSError: continue
        try: walk(child,os.path.join(path,name),theme,depth+1)
        finally: os.close(child)
walk(base,'',None,0)
print(json.dumps(dict(root=root,environment='SSH',themes=themes,fields=sorted(fields),tokens=sorted(tokens)),ensure_ascii=False))
"#;

fn aliases(text: &str) -> Vec<String> {
    let mut names = std::collections::BTreeSet::new();
    for line in text.lines() {
        let line = line.split('#').next().unwrap_or("").trim();
        let mut parts = line.splitn(2, |c: char| c.is_whitespace() || c == '=');
        if !parts.next().unwrap_or("").eq_ignore_ascii_case("host") {
            continue;
        }
        for token in parts
            .next()
            .unwrap_or("")
            .trim_start()
            .trim_start_matches('=')
            .split_whitespace()
        {
            let name = token
                .strip_prefix('"')
                .and_then(|s| s.strip_suffix('"'))
                .unwrap_or(token);
            if validate(name, "/site").is_ok() {
                names.insert(name.to_string());
            }
        }
    }
    names.into_iter().collect()
}

#[tauri::command]
pub fn ssh_hosts() -> Vec<String> {
    let Some(home) = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }) else {
        return vec![];
    };
    let path = std::path::PathBuf::from(home).join(".ssh").join("config");
    if !std::fs::symlink_metadata(&path).is_ok_and(|m| m.is_file() && m.len() <= 1048576) {
        return vec![];
    }
    let Ok(file) = std::fs::File::open(path) else {
        return vec![];
    };
    let mut text = String::new();
    if file.take(1048577).read_to_string(&mut text).is_err() || text.len() > 1048576 {
        return vec![];
    }
    aliases(&text)
}

const BROWSE: &str = r#"
import os,stat,json,re
flags=os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW
root=root or os.path.expanduser('~')
def supported(p):
    return p=='/' or (len(p)<=2048 and p.startswith('/') and all(x not in ('','.','..') and re.fullmatch('[a-zA-Z0-9_. -]+',x) for x in p.split('/')[1:]))
def marker(fd,name):
    try:
        m=os.stat(name,dir_fd=fd,follow_symlinks=False)
        return stat.S_ISDIR(m.st_mode) or stat.S_ISREG(m.st_mode)
    except OSError: return False
def drupal(name):
    try:
        fd=os.open(name,flags,dir_fd=base)
    except OSError: return False
    try:
        if any(marker(fd,key) for key in ('core','sites','themes','.ddev','.docksal','components')): return True
        for child in ('web','docroot','public'):
            try: sub=os.open(child,flags,dir_fd=fd)
            except OSError: continue
            try:
                if marker(sub,'core'): return True
            finally: os.close(sub)
        with os.scandir(fd) as items:
            for i,item in enumerate(items):
                if i>=64: break
                if item.name.endswith('.info.yml') and item.is_file(follow_symlinks=False): return True
        return False
    except OSError: return False
    finally: os.close(fd)
if not supported(root):
    print(json.dumps(dict(error='Unsupported home path. Enter an absolute project folder.')))
    raise SystemExit
try:
    base=os.open('/',flags)
    for part in root.split('/')[1:]:
        if not part: continue
        child=os.open(part,flags,dir_fd=base)
        os.close(base)
        base=child
    entries=[]
    with os.scandir(base) as items:
        for i,item in enumerate(items):
            if i>=10000: break
            name=item.name
            path=os.path.join(root,name)
            if name.startswith('.') or not supported(path): continue
            directory=item.is_dir(follow_symlinks=False)
            if not directory and not (item.is_file(follow_symlinks=False) and (name in ('composer.json','composer.lock','index.php') or name.endswith(('.info.yml','.component.yml','.twig','.css')))): continue
            entries.append(dict(name=name,path=path,directory=directory,drupal=False))
    entries.sort(key=lambda e:(not e['directory'],e['name'].lower()))
    entries=entries[:300]
    for entry in entries:
        if entry['directory']: entry['drupal']=drupal(entry['name'])
    print(json.dumps(dict(path=root,parent=os.path.dirname(root),entries=entries)))
except OSError:
    print(json.dumps(dict(error='Folder unavailable. Check read permissions and choose a directory without symbolic links.')))
"#;

fn validate_browse(host: &str, path: &str) -> Result<(), String> {
    validate(
        host,
        if matches!(path, "" | "/") {
            "/site"
        } else {
            path
        },
    )
}

#[tauri::command]
pub async fn ssh_browse(host: String, path: String) -> Result<Value, String> {
    validate_browse(&host, &path)?;
    tauri::async_runtime::spawn_blocking(move || {
        let data = transport(&host, &path, BROWSE)?;
        if let Some(msg) = data["error"].as_str() {
            return Err(msg.chars().take(160).collect::<String>());
        }
        if !data["entries"].is_array() || !data["path"].is_string() || !data["parent"].is_string() {
            return Err("Invalid SSH folder response".into());
        }
        Ok(data)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn transport(host: &str, root: &str, program: &str) -> Result<Value, String> {
    let encoded: String = root.bytes().map(|b| format!("{b:02x}")).collect();
    let script = format!("root=bytes.fromhex('{encoded}').decode()\n{program}");
    let (host, port) = destination(host)?;
    let mut cmd = Command::new("ssh");
    if let Some(port) = port {
        cmd.arg("-p").arg(port.to_string());
    }
    cmd.args([
        "-T",
        "-a",
        "-x",
        "-oBatchMode=yes",
        "-oStrictHostKeyChecking=yes",
        "-oUpdateHostKeys=no",
        "-oClearAllForwardings=yes",
        "-oForwardAgent=no",
        "-oPermitLocalCommand=no",
        "-oControlMaster=no",
        "-oControlPath=none",
        "-oConnectTimeout=8",
        "-oConnectionAttempts=1",
        "-oRemoteCommand=none",
        "-oRequestTTY=no",
        "--",
        host,
        "python3 -I -B -X utf8 -",
    ]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child = cmd
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Cannot start OpenSSH: {e}"))?;
    let mut input = child.stdin.take().unwrap();
    let output = child.stdout.take().unwrap();
    let (tx, rx) = std::sync::mpsc::channel();
    const LIMIT: u64 = 16 * 1024 * 1024;
    thread::spawn(move || {
        let mut buf = Vec::new();
        let result = output.take(LIMIT + 1).read_to_end(&mut buf).map(|_| buf);
        let _ = tx.send(result);
    });
    thread::spawn(move || {
        let _ = input.write_all(script.as_bytes());
    });
    let start = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(s)) => break s,
            Ok(None) if start.elapsed() < Duration::from_secs(30) => {
                thread::sleep(Duration::from_millis(40))
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("SSH discovery timed out or was interrupted".into());
            }
        }
    };
    let bytes = rx
        .recv_timeout(Duration::from_secs(1))
        .map_err(|_| "SSH output incomplete")?
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > LIMIT {
        return Err("Select a smaller remote theme".into());
    }
    if !status.success() {
        return Err("SSH discovery failed. Check the trusted host alias, key authentication, Python 3 and project path or select a smaller directory.".into());
    }
    let data: Value =
        serde_json::from_slice(&bytes).map_err(|_| "Invalid SSH discovery response")?;
    Ok(data)
}
pub fn discover_remote(host: &str, root: &str) -> Result<Value, String> {
    validate(host, root)?;
    let data = transport(host, root, SCAN)?;
    if data["root"] != root
        || data["environment"] != "SSH"
        || ["themes", "fields", "tokens"]
            .iter()
            .any(|k| !data[*k].is_array())
    {
        return Err("Unexpected SSH project format".into());
    }
    Ok(data)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn config_aliases() {
        assert_eq!(aliases("Host one two *.example !local # hidden\nHostName private\nhOsT=demo\nHost one\nHost *\nInclude other"),vec!["demo","one","two"]);
    }
    #[test]
    fn browse_arguments() {
        for path in ["", "/", "/web/my site"] {
            assert!(validate_browse("demo", path).is_ok());
        }
        assert!(validate_browse("-bad", "").is_err());
        assert!(validate_browse("demo", "/srv/../private").is_err());
    }
    #[test]
    fn remote_arguments() {
        assert_eq!(
            destination("user@host:2222").unwrap(),
            ("user@host", Some(2222))
        );
        assert!(validate("user@host", "/site").is_ok());
        assert!(validate("demo-1.example", "/srv/my site/web").is_ok());
        for host in [
            "",
            "-oProxyCommand=bad",
            "user@-host",
            "user@@host",
            "user@host:0",
            "host:65536",
            "a:p",
            "a b",
            "a;id",
            "a\nb",
        ] {
            assert!(validate(host, "/srv/site").is_err());
        }
        for root in [
            "/",
            "relative",
            "/srv/../etc",
            "/srv//dir",
            "/srv/./dir",
            "/srv/$(id)",
            "/a\nb",
        ] {
            assert!(validate("demo", root).is_err());
        }
    }
}
