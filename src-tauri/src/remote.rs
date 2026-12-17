use serde_json::Value;
use std::{
    io::{Read, Write},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

fn validate(host: &str, root: &str) -> Result<(), String> {
    if host.len() > 253
        || !host
            .as_bytes()
            .first()
            .is_some_and(u8::is_ascii_alphanumeric)
        || !host
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
    {
        return Err("Enter an SSH host alias from your OpenSSH configuration".into());
    }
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

pub fn discover_remote(host: &str, root: &str) -> Result<Value, String> {
    validate(host, root)?;
    let encoded: String = root.bytes().map(|b| format!("{b:02x}")).collect();
    let script = format!("root=bytes.fromhex('{encoded}').decode()\n{SCAN}");
    let mut cmd = Command::new("ssh");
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
    fn remote_arguments() {
        assert!(validate("demo-1.example", "/srv/my site/web").is_ok());
        for host in ["", "-oProxyCommand=bad", "user@host", "a b", "a;id", "a\nb"] {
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
