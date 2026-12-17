use serde_json::{json, Value};
use std::{
    io::{BufRead, BufReader, Read, Write},
    path::Path,
    process::{ChildStdin, ChildStdout, Command, Stdio},
    sync::mpsc,
    time::Duration,
};

fn handshake(mut input: ChildStdin, output: ChildStdout) -> Result<(Vec<String>, usize), String> {
    let mut reader = BufReader::new(output.take(16 * 1024 * 1024));
    let invalid = "Unexpected CanvasDeck MCP response";
    let closed = "MCP server closed the connection. Check the project directory.";
    let mut exchange = |id: u64, method: &str, params: Value| -> Result<Value, String> {
        let mut request = json!({"jsonrpc":"2.0","method":method,"params":params});
        if id != 0 {
            request["id"] = json!(id);
        }
        writeln!(input, "{request}")
            .and_then(|_| input.flush())
            .map_err(|_| closed)?;
        if id == 0 {
            return Ok(Value::Null);
        }
        let mut line = String::new();
        if reader.read_line(&mut line).map_err(|_| closed)? == 0 {
            return Err(closed.into());
        }
        let mut reply: Value = serde_json::from_str(&line).map_err(|_| invalid)?;
        if reply["jsonrpc"] != "2.0" || reply["id"] != id || !reply["result"].is_object() {
            return Err(invalid.into());
        }
        Ok(reply["result"].take())
    };
    let init = exchange(
        1,
        "initialize",
        json!({
            "protocolVersion":"2025-11-25","capabilities":{},
            "clientInfo":{"name":"CanvasDeck","version":env!("CARGO_PKG_VERSION")}
        }),
    )?;
    if init["serverInfo"]["name"] != "canvasdeck-mcp"
        || !init["capabilities"]["tools"].is_object()
        || init["protocolVersion"] != "2025-11-25"
    {
        return Err("Incompatible CanvasDeck MCP server".into());
    }
    exchange(0, "notifications/initialized", json!({}))?;
    let listed = exchange(2, "tools/list", json!({}))?;
    let tools = listed["tools"]
        .as_array()
        .ok_or(invalid)?
        .iter()
        .map(|tool| tool["name"].as_str().map(str::to_owned).ok_or(invalid))
        .collect::<Result<Vec<_>, _>>()?;
    if !tools.iter().any(|name| name == "list_components") {
        return Err("MCP server lacks list_components".into());
    }
    let result = exchange(
        3,
        "tools/call",
        json!({"name":"list_components","arguments":{}}),
    )?;
    if result["isError"] == true {
        return Err("MCP could not scan this project".into());
    }
    let text = result["content"][0]["text"].as_str().ok_or(invalid)?;
    let components: Vec<Value> = serde_json::from_str(text).map_err(|_| invalid)?;
    Ok((tools, components.len()))
}

fn check(root: String, host: String) -> Result<Value, String> {
    let args: Vec<String> = if host.is_empty() {
        if !Path::new(&root).is_absolute() || root.starts_with(r"\\") || root.starts_with("//")
        {
            return Err("Choose an absolute local project directory".into());
        }
        vec![root]
    } else {
        vec!["--ssh".into(), host, root]
    };
    let exe = std::env::current_exe()
        .map_err(|_| "Cannot locate CanvasDeck")?
        .with_file_name("canvasdeck-mcp.exe");
    let mut command = Command::new(&exe);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut child = command
        .args(&args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "Could not start canvasdeck-mcp.exe beside CanvasDeck")?;
    let input = child.stdin.take().unwrap();
    let output = child.stdout.take().unwrap();
    let (tx, rx) = mpsc::channel();
    let worker = std::thread::Builder::new().spawn(move || {
        let _ = tx.send(handshake(input, output));
    });
    let response = rx.recv_timeout(Duration::from_secs(60));
    let _ = child.kill();
    let _ = child.wait();
    let _ = worker.map_err(|_| "Cannot start MCP check")?.join();
    let (tools, count) = response.map_err(|e| match e {
        mpsc::RecvTimeoutError::Timeout => "MCP check timed out after 60 seconds",
        mpsc::RecvTimeoutError::Disconnected => "MCP check interrupted",
    })??;
    Ok(json!({"command":exe.to_string_lossy(),"args":args,"tools":tools,"count":count}))
}

#[tauri::command]
pub async fn mcp_check(root: String, host: Option<String>) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || check(root, host.unwrap_or_default()))
        .await
        .map_err(|_| "MCP check failed".to_owned())?
}
