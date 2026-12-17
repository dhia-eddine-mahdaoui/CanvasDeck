use std::time::Duration;
use url::Url;

// Fetch only the URL the user submits. No browser cookies, redirect following,
// linked assets or Drupal credentials are shared with the request.
#[tauri::command]
pub async fn page_html(address: String) -> Result<String, String> {
    let mut url = Url::parse(&address).map_err(|_| "Enter a complete rendered page URL.")?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Use HTTP or HTTPS without credentials.".into());
    }
    url.set_fragment(None);
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(25))
        .build()
        .map_err(|_| "Cannot start page reader")?;
    let mut res = client
        .get(url)
        .header("Accept", "text/html")
        .send()
        .await
        .map_err(|err| {
            let mut source = std::error::Error::source(&err);
            while let Some(reason) = source {
                let detail = reason.to_string().to_lowercase();
                if detail.contains("certificate") || detail.contains("unknownissuer") {
                    return "HTTPS certificate verification failed. Trust the development certificate or choose HTTP only on a trusted local network.";
                }
                source = reason.source();
            }
            if err.is_timeout() { "The site timed out. Check that the development environment is running." }
            else { "Cannot connect from this computer. Check the hostname, network and development server." }
        })?;
    if !res.status().is_success() {
        return Err(format!(
            "HTTP {}. Enter the final URL or import saved HTML.",
            res.status()
        ));
    }
    if !res
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| {
            v.split(';')
                .next()
                .unwrap_or("")
                .trim()
                .eq_ignore_ascii_case("text/html")
        })
    {
        return Err("Expected a rendered HTML page.".into());
    }
    let mut out = Vec::new();
    while let Some(chunk) = res.chunk().await.map_err(|_| "Page download interrupted")? {
        if out.len() + chunk.len() > 5_242_880 {
            return Err("Page exceeds 5 MiB.".into());
        }
        out.extend_from_slice(&chunk)
    }
    String::from_utf8(out).map_err(|_| "Expected a UTF-8 page.".into())
}
