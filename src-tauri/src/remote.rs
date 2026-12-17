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
markers=os.listdir(base)
dev='Docksal' if '.docksal' in markers else 'DDEV' if '.ddev' in markers else None
themes=[]
fields=set()
tokens=set()
budget=40*1024*1024
entries=50000
def read(fd,name,cap=1048576):
    global budget
    try:
        m=os.stat(name,dir_fd=fd,follow_symlinks=False)
        if not stat.S_ISREG(m.st_mode) or m.st_size>cap: return None
        f=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=fd)
        with os.fdopen(f,'rb') as stream:
            if not stat.S_ISREG(os.fstat(f).st_mode): return None
            data=stream.read(cap+1)
            budget-=len(data)
            if budget<0: raise ValueError('project too large')
            return data.decode('utf8') if len(data)<=cap else None
    except (OSError,UnicodeError): return None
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
            if data and prop(data,'type')=='theme':
                theme=dict(id=name[:-9],name=prop(data,'name') or name[:-9],path=path,components=[],files={},styles={},info=data,librariesYaml='',libraries=listed(data,'libraries'),css='')
                themes.append(theme)
                break
    css_cache={}
    for name in files:
        if name.startswith(('field.field.','field.storage.')) and name.endswith('.yml'):
            field=prop(read(fd,name) or '','field_name')
            if field: fields.add(field)
        if name.endswith('.css'):
            raw=read(fd,name,8388608)
            css_cache[name]=raw
            if raw is None: continue
            for match in re.finditer(r'(--[A-Za-z0-9_-]{1,256})\s*:',raw):
                if len(tokens)<20000: tokens.add(match.group(1))
            if theme:
                rel=os.path.relpath(os.path.join(path,name),theme['path'] or '.')
                theme['styles'][rel]=raw
        elif theme and name.endswith(('.twig','.svg')) and not name.endswith('.component.twig'):
            data=read(fd,name,262144)
            if data: theme['files'][os.path.relpath(os.path.join(path,name),theme['path'] or '.')]=data
        elif theme and name==theme['id']+'.libraries.yml' and path==theme['path']:
            theme['librariesYaml']=read(fd,name) or ''
    for name in files:
        if not theme or not name.endswith('.component.yml'): continue
        slug=name[:-14]
        yaml=read(fd,name)
        twig=read(fd,slug+'.twig')
        css=css_cache.get(slug+'.css')
        if not yaml or twig is None: continue
        if css is None:
            try: os.stat(slug+'.css',dir_fd=fd,follow_symlinks=False)
            except FileNotFoundError: css=''
            except OSError: continue
            else: continue
        theme['components'].append(dict(name=slug,path=path,yaml=yaml,twig=twig,css=css))
    del css_cache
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
    for rel,raw in theme['styles'].items():
        if 'url(' in raw:
            theme['styles'][rel]=inline_urls(raw,os.path.join(theme['path'],rel),theme['path'])
    for rel in dict.fromkeys(library_css(theme['librariesYaml'],own)):
        text=theme['styles'].get(posixpath.normpath(rel.lstrip('/')))
        if text: css.append(text)
    theme['css']='\n'.join(css)
print(json.dumps(dict(root=root,environment='SSH',development=dev,themes=themes,fields=sorted(fields),tokens=sorted(tokens)),ensure_ascii=False))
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
    const LIMIT: u64 = 80 * 1024 * 1024;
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
import os, stat, json, re, tarfile, secrets, ctypes, fcntl, shutil
p=json.loads(bytes.fromhex(payload).decode())
flags=os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW
def descend(fd,parts):
    for part in parts:
        child=os.open(part,flags,dir_fd=fd)
        os.close(fd)
        fd=child
    return fd
def opened(fd,name):
    f=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=fd)
    if not stat.S_ISREG(os.fstat(f).st_mode):
        os.close(f)
        raise ValueError('Unsafe file '+name)
    return os.fdopen(f,'rb')
def check_theme(fd):
    with os.scandir(fd) as items:
        for i,item in enumerate(items):
            if i>=10000: break
            if item.name.endswith('.info.yml') and item.is_file(follow_symlinks=False):
                with opened(fd,item.name) as stream:
                    data=stream.read(1048577)
                if len(data)<=1048576 and re.search(r'''(?m)^type[ \t]*:[ \t]*(?:theme|"theme"|'theme')[ \t]*(?:#.*)?\r?$''',data.decode()): return
    raise ValueError('Choose an existing Drupal theme with type: theme')
def backup_dir():
    home=os.path.expanduser('~')
    if not os.path.isabs(home) or os.path.commonpath([root,home])==root: raise ValueError('A private home outside the project is required for backup')
    fd=descend(os.open('/',flags),[s for s in home.split('/') if s])
    try: os.mkdir('.canvasdeck-backups',0o700,dir_fd=fd)
    except FileExistsError: pass
    fd=descend(fd,['.canvasdeck-backups'])
    m=os.fstat(fd)
    if m.st_uid!=os.geteuid() or m.st_mode&0o077: raise ValueError('Backup directory must be private')
    return fd
def put(fd,name,data,mode):
    f=os.open(name,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600,dir_fd=fd)
    with os.fdopen(f,'wb') as stream:
        stream.write(data)
        stream.flush()
        os.fchmod(f,mode)
        os.fsync(f)
def fingerprint(m):
    return (m.st_dev,m.st_ino,m.st_mode,m.st_size,m.st_mtime_ns,m.st_ctime_ns)
def snapshot(fd,prefix='',dest=None,archive=None):
    global count,total
    if prefix.count('/')>24: raise ValueError('Asset tree too deep')
    result={}
    with os.scandir(fd) as items:
        for item in items:
            count+=1
            if count>2048: raise ValueError('Too many component assets')
            name=item.name
            rel=prefix+name
            m=item.stat(follow_symlinks=False)
            mode=stat.S_IMODE(m.st_mode)
            if mode&0o7000 or (stat.S_ISDIR(m.st_mode) and mode&0o700!=0o700): raise ValueError('Unsafe or read-only directory permissions')
            result[rel]=fingerprint(m)
            if not (stat.S_ISDIR(m.st_mode) or stat.S_ISREG(m.st_mode)): raise ValueError('Linked or special asset: '+rel)
            if dest is None:
                if stat.S_ISDIR(m.st_mode):
                    child=os.open(name,flags,dir_fd=fd)
                    try: result.update(snapshot(child,rel+'/'))
                    finally: os.close(child)
                continue
            info=tarfile.TarInfo(rel)
            info.mode=mode
            info.mtime=int(m.st_mtime)
            if stat.S_ISDIR(m.st_mode):
                info.type=tarfile.DIRTYPE
                archive.addfile(info)
                os.mkdir(name,0o700,dir_fd=dest)
                child=os.open(name,flags,dir_fd=fd)
                out=os.open(name,flags,dir_fd=dest)
                try:
                    result.update(snapshot(child,rel+'/',out,archive))
                    os.fchmod(out,mode)
                    os.fsync(out)
                finally:
                    os.close(child)
                    os.close(out)
            else:
                total+=m.st_size
                if total>33554432 or m.st_nlink!=1: raise ValueError('Oversized component or shared file')
                with opened(fd,name) as stream:
                    if fingerprint(os.fstat(stream.fileno()))!=result[rel]: raise ValueError('Changed file')
                    info.size=m.st_size
                    archive.addfile(info,stream)
                    stream.seek(0)
                    data=stream.read(m.st_size+1)
                if rel in edits:
                    if data!=expected[rel]: raise ValueError('File changed: '+rel+'. Refresh before saving.')
                    data=edits[rel]
                put(dest,name,data,mode)
    return result
def commit():
    global count,total,edits,expected
    slug=p['slug']
    where=p['dir']
    parts=where.split('/') if where else []
    replace=p['expected'] is not None
    if replace and (len(parts)<2 or parts[-1]!=slug or 'components' not in parts[:-1]): raise ValueError('Choose the original SDC folder')
    top=descend(os.open('/',flags),root.split('/')[1:])
    if replace:
        idx=len(parts)-1-parts[::-1].index('components',1)
        check_theme(descend(os.dup(top),parts[:idx]))
        parent=descend(top,parts[:-1])
    else:
        theme=descend(top,parts)
        check_theme(theme)
        try: os.mkdir('components',0o755,dir_fd=theme)
        except FileExistsError: pass
        parent=descend(theme,['components'])
        where=os.path.join(where,'components',slug)
    fcntl.flock(parent,fcntl.LOCK_EX|fcntl.LOCK_NB)
    rename=getattr(ctypes.CDLL(None,use_errno=True),'renameat2',None)
    if not rename or not shutil.rmtree.avoids_symlink_attacks or not os.path.isdir('/proc/self/fd'): raise ValueError('Atomic directory saves require Linux renameat2 and safe cleanup support')
    edits={slug+'.'+k:p[k].encode() for k in ('component.yml','twig','css')}
    stage='.canvasdeck-'+secrets.token_hex(16)
    os.mkdir(stage,0o700,dir_fd=parent)
    try:
        out=os.open(stage,flags,dir_fd=parent)
        mode=0o755
        if replace:
            src=os.open(slug,flags,dir_fd=parent)
            original=os.fstat(src)
            mode=stat.S_IMODE(original.st_mode)
            if mode&0o7000 or mode&0o700!=0o700: raise ValueError('Special directory permissions cannot be copied safely')
            expected={slug+'.'+ext:p['expected'][key].encode() for ext,key in [('component.yml','yaml'),('twig','twig'),('css','css')]}
            backups=backup_dir()
            filename=slug+'-'+secrets.token_hex(12)+'.tar'
            count=total=0
            try:
                raw=os.open(filename,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600,dir_fd=backups)
                with os.fdopen(raw,'wb') as stream:
                    with tarfile.open(fileobj=stream,mode='w') as archive:
                        before=snapshot(src,'',out,archive)
                    stream.flush()
                    os.fsync(stream.fileno())
                os.fsync(backups)
                for name in edits:
                    if name not in before:
                        if name!=slug+'.css' or expected[name]: raise ValueError('Missing original '+name+'. Refresh before saving.')
                        if edits[name]: put(out,name,edits[name],0o644)
            except BaseException:
                if 'raw' in locals(): os.unlink(filename,dir_fd=backups)
                raise
        else:
            for name,data in edits.items():
                if data or name!=slug+'.css': put(out,name,data,0o644)
        os.fchmod(out,mode)
        os.fsync(out)
        if replace:
            count=0
            if snapshot(src)!=before or fingerprint(original)!=fingerprint(os.stat(slug,dir_fd=parent,follow_symlinks=False)): raise ValueError('Component changed during save. Refresh before retrying.')
        if rename(parent,stage.encode(),parent,slug.encode(),2 if replace else 1):
            code=ctypes.get_errno()
            raise OSError(code,os.strerror(code))
        return where
    finally:
        try: shutil.rmtree('/proc/self/fd/'+str(parent)+'/'+stage)
        except FileNotFoundError: pass
try:
    print(json.dumps(dict(path=commit())))
except FileExistsError:
    print(json.dumps(dict(error='A component with this machine name already exists in that theme')))
except (OSError,ValueError,KeyError,tarfile.TarError) as e:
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
    expected: Option<&serde_json::Value>,
) -> Result<String, String> {
    validate(host, root)?;
    crate::project::check_component(slug, yaml)?;
    if !dir.is_empty() {
        validate(host, &format!("{root}/{dir}"))
            .map_err(|_| "Invalid component folder".to_string())?;
    }
    if expected.is_some() && dir.rsplit('/').next() != Some(slug) {
        return Err("Save to the component's own folder".into());
    }
    if yaml.len() > 1048576 || twig.len() > 1048576 || css.len() > 8388608 {
        return Err("Component exceeds the remote read limits".into());
    }
    if let Some(old) = expected {
        if !old.as_object().is_some_and(|obj| {
            obj.len() == 3
                && [("yaml", 1048576), ("twig", 1048576), ("css", 8388608)]
                    .iter()
                    .all(|(key, limit)| {
                        obj.get(*key)
                            .and_then(Value::as_str)
                            .is_some_and(|s| s.len() <= *limit)
                    })
        }) {
            return Err("Refresh the original component before saving".into());
        }
    }
    let payload = serde_json::json!({
        "dir": dir, "slug": slug, "expected": expected,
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
