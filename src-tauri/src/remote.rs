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
def read(fd,name,cap=1048576):
    global budget
    try:
        m=os.stat(name,dir_fd=fd,follow_symlinks=False)
        if not stat.S_ISREG(m.st_mode) or m.st_size>cap: return ''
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
            elif item.is_dir(follow_symlinks=False) and name not in ('vendor','node_modules','core','target','files','cache','tests'): dirs.append(name)
    files.sort()
    for name in files:
        if name.endswith('.info.yml'):
            data=read(fd,name)
            if prop(data,'type')=='theme':
                theme=dict(id=name[:-9],name=prop(data,'name') or name[:-9],path=path,components=[],files={},libraries=listed(data,'libraries'),css='')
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
        elif theme and name.endswith(('.twig','.svg')) and not name.endswith('.component.twig'):
            data=read(fd,name,262144)
            if data: theme['files'][os.path.relpath(os.path.join(path,name),theme['path'] or '.')]=data
        if theme and name.endswith('.libraries.yml') and path==theme['path']:
            theme['library_file']=read(fd,name)
    if depth>=24: return
    for name in sorted(dirs):
        try: child=os.open(name,flags,dir_fd=fd)
        except OSError: continue
        try: walk(child,os.path.join(path,name),theme,depth+1)
        finally: os.close(child)
def listed(text,key):
    out=[]
    inside=False
    for line in text.splitlines():
        if not line.strip() or line.lstrip().startswith('#'): continue
        if not line[0].isspace():
            inside=line.split(':')[0].strip()==key
        elif inside and line.strip().startswith('- '):
            out.append(line.strip()[2:].strip().strip(chr(34)+chr(39)))
    return out
def library_css(text,names):
    found=[]
    current=None
    for line in text.splitlines():
        if not line.strip() or line.lstrip().startswith('#'): continue
        if not line[0].isspace(): current=line.split(':')[0].strip()
        elif current in names:
            m=re.match(r'\s+([^\s:#]+\.css)\s*:',line)
            if m and '//' not in m.group(1): found.append(m.group(1))
    return found
def readpath(rel):
    fd=os.dup(base)
    try:
        parts=[p for p in rel.split('/') if p]
        if any(p in ('.','..') for p in parts): return ''
        for part in parts[:-1]:
            child=os.open(part,flags,dir_fd=fd)
            os.close(fd)
            fd=child
        return read(fd,parts[-1],4194304)
    except OSError: return ''
    finally: os.close(fd)
import base64, posixpath
inline_budget=6*1024*1024
kinds={'woff2':'font/woff2','woff':'font/woff','ttf':'font/ttf','otf':'font/otf','svg':'image/svg+xml','png':'image/png','jpg':'image/jpeg','jpeg':'image/jpeg','webp':'image/webp','gif':'image/gif'}
def readbinary(rel):
    global inline_budget
    fd=os.dup(base)
    try:
        parts=[p for p in rel.split('/') if p]
        if not parts or any(p in ('.','..') for p in parts): return None
        for part in parts[:-1]:
            child=os.open(part,flags,dir_fd=fd)
            os.close(fd)
            fd=child
        m=os.stat(parts[-1],dir_fd=fd,follow_symlinks=False)
        if not stat.S_ISREG(m.st_mode) or m.st_size>1048576 or m.st_size>inline_budget: return None
        f=os.open(parts[-1],os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=fd)
        with os.fdopen(f,'rb') as stream: data=stream.read(1048577)
        inline_budget-=len(data)
        return data
    except OSError: return None
    finally: os.close(fd)
# Fonts and images the theme CSS references become data: URLs, so previews
# use the theme's real typography without network access.
def inline_urls(text,css_rel,theme_path):
    webroot=theme_path.split('/themes/')[0] if '/themes/' in '/'+theme_path else ''
    if theme_path.startswith('themes/'): webroot=''
    def swap(m):
        url=m.group(2).strip()
        clean=url.split('#')[0].split('?')[0]
        ext=clean.rsplit('.',1)[-1].lower()
        if ext not in kinds or ':' in clean or clean.startswith('//'): return m.group(0)
        rel=posixpath.normpath(posixpath.join(webroot,clean.lstrip('/')) if clean.startswith('/') else posixpath.join(posixpath.dirname(css_rel),clean))
        if rel.startswith('..'): return m.group(0)
        data=readbinary(rel)
        if data is None: return m.group(0)
        return 'url("data:'+kinds[ext]+';base64,'+base64.b64encode(data).decode()+'")'
    return re.sub(r'url\(\s*(["\']?)([^"\')]+)\1\s*\)',swap,text)
walk(base,'',None,0)
for theme in themes:
    own=[l.split('/',1)[1] for l in theme['libraries'] if l.split('/',1)[0]==theme['id'] and '/' in l]
    css=[]
    for rel in library_css(theme.pop('library_file',''),own):
        path=os.path.join(theme['path'],rel.lstrip('/'))
        text=readpath(path)
        if text: css.append(inline_urls(text,path,theme['path']))
    theme['css']='\n'.join(css)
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
// Writes a component's files on the server. `dir` is relative to the project
// root: the component's own folder when `replace` is set, otherwise a theme
// folder that receives components/<slug>/. Files are replaced atomically and
// keep their permissions; no path component may be a symbolic link.
const WRITE: &str = r#"
import os, stat, json
p=json.loads(bytes.fromhex(payload).decode())
flags=os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW
def descend(fd,parts,create=False):
    for part in parts:
        try: child=os.open(part,flags,dir_fd=fd)
        except FileNotFoundError:
            if not create: raise
            os.mkdir(part,0o755,dir_fd=fd)
            child=os.open(part,flags,dir_fd=fd)
        os.close(fd)
        fd=child
    return fd
def regular(fd,name):
    try: m=os.stat(name,dir_fd=fd,follow_symlinks=False)
    except FileNotFoundError: return None
    if not stat.S_ISREG(m.st_mode): raise ValueError(name+' is not a regular file')
    return m
def put(fd,name,text):
    old=regular(fd,name)
    tmp='.'+name+'.canvasdeck-'+str(os.getpid())
    f=os.open(tmp,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o644,dir_fd=fd)
    try:
        with os.fdopen(f,'wb') as s:
            if old: os.fchmod(s.fileno(),stat.S_IMODE(old.st_mode))
            s.write(text.encode('utf8'))
            s.flush()
            os.fsync(s.fileno())
        os.replace(tmp,name,src_dir_fd=fd,dst_dir_fd=fd)
    except BaseException:
        try: os.unlink(tmp,dir_fd=fd)
        except OSError: pass
        raise
try:
    fd=descend(os.open('/',flags),[x for x in root.split('/') if x])
    fd=descend(fd,[x for x in p['dir'].split('/') if x])
    slug=p['slug']
    where=p['dir']
    if p['replace']:
        if not regular(fd,slug+'.component.yml'): raise ValueError('This component is no longer on the server. Reconnect to refresh the project.')
    else:
        if not any(n.endswith('.info.yml') for n in os.listdir(fd)): raise ValueError('Choose an existing Drupal theme')
        fd=descend(fd,['components'],True)
        os.mkdir(slug,0o755,dir_fd=fd)
        fd=descend(fd,[slug])
        where=os.path.join(where,'components',slug)
    for ext in ('component.yml','twig','css'):
        name=slug+'.'+ext
        if ext=='css' and not p[ext] and not regular(fd,name): continue
        put(fd,name,p[ext])
    print(json.dumps(dict(path=where)))
except FileExistsError:
    print(json.dumps(dict(error='A component with this machine name already exists in that theme')))
except (OSError,ValueError) as e:
    print(json.dumps(dict(error=str(e))))
"#;

#[allow(clippy::too_many_arguments)]
pub fn write_remote(
    host: &str,
    root: &str,
    dir: &str,
    slug: &str,
    yaml: &str,
    twig: &str,
    css: &str,
    replace: bool,
) -> Result<String, String> {
    validate(host, root)?;
    crate::project::check_component(slug, yaml)?;
    if !dir.is_empty() {
        validate(host, &format!("{root}/{dir}"))
            .map_err(|_| "Invalid component folder".to_string())?;
    }
    if replace && dir.rsplit('/').next() != Some(slug) {
        return Err("Save to the component's own folder".into());
    }
    let payload = serde_json::json!({
        "dir": dir, "slug": slug, "replace": replace,
        "component.yml": yaml, "twig": twig, "css": css,
    })
    .to_string();
    let encoded: String = payload.bytes().map(|b| format!("{b:02x}")).collect();
    let data = transport(host, root, &format!("payload='{encoded}'\n{WRITE}"))?;
    if let Some(e) = data["error"].as_str() {
        return Err(e.into());
    }
    data["path"]
        .as_str()
        .map(String::from)
        .ok_or_else(|| "Unexpected SSH response".into())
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
