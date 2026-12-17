# CanvasDeck

CanvasDeck is a Windows desktop studio for building Drupal Single Directory Components.
The Tauri app opens a project library. Its Rust backend reads local projects, saves drafts,
runs approved site checks and writes new component directories.

## First run

1. Launch `canvasdeck.exe` on Windows with the Microsoft Edge WebView2 runtime installed.
2. Choose **New project** to work without a site, or **Open Drupal project** for a trusted directory or SSH alias.
3. Use **Add component**. Try “Dark event card with location and a green button”, paste HTML or Twig, select matching SDC files, or import a Figma node.
4. Edit the input values, change colors and spacing under **Design**, or edit YAML, Twig and CSS. Compare the initial source and draft in English or Arabic. Preview values are separate per language. **Use values as examples** updates the shared component YAML.
5. **Export component** writes three new files under `components/<machine-name>/` in a selected theme or folder. Choose a new name to preserve an existing component. No file overwrite or publication is performed.
6. After Drupal discovers the installed component, use **Check installed component**. Confirm the project before running Drush. A cache rebuild in your development environment may be needed.

A blank project can be connected later. Projects, settings, brief text, source and input values
are stored locally as plain JSON under the app’s local data directory in `projects.json`.
Set `CANVASDECK_DATA_DIR` before launch to choose another storage location. Keep credentials out
of prompts, source and endpoint URLs. Wait for the saved indicator before closing.

## Workspace shortcuts

Use **Ctrl+B** or the sidebar toggle to switch between labels and icons. This preference persists across launches. Use the home page to search recent projects, import a component, or open one of four editable templates in My drafts.

### Browse a remote site

Choose **Browse SSH** and enter a trusted SSH alias or `user@host:port`. The username and port are optional. **Saved hosts** shows prior project hosts and explicit aliases from the main OpenSSH config. Choose an alias or press Enter in the host field to browse home. Navigate with folders, breadcrumbs and Up. Select **Open this folder** when you reach the Drupal root or theme. The manual path field is optional.

Browsing lists up to 300 directories and relevant filenames per folder. Hidden entries and symlinks are omitted. Drupal markers are hints. Remote browsing needs a known host key, non-interactive SSH access and Python 3. There is no password prompt. Browsing never changes files.

### Set up MCP

Keep both Windows executables together. Choose **MCP setup**, select a local or SSH project (or browse to a folder), then use **Test connection**. This performs a real handshake, lists the tools and checks component discovery. Choose MCP JSON (Claude Desktop, Cursor), VS Code or a Claude Code command, then copy the configuration or save a new JSON file. Merge the entry into your client settings and restart the client. Existing client files are never overwritten.

For an SSH project the server runs as `canvasdeck-mcp --ssh <host> <remote path>` and reads components through the same SSH scan as the app, cached for 30 seconds. The assistant can list and read components and submit new ones with `propose_component`; proposals are stored on this computer and appear under **Proposals** for review. The MCP server never writes to the server.

Run `npm run test:connections` with Chrome to exercise navigation against a simulated SSH directory tree. The Windows desktop test also verifies the real bundled MCP server and both JSON formats.

## Projects and compatibility

- Local discovery reads theme definitions, SDC manifests, Twig, CSS, exported field YAML and CSS custom property names. It skips links, hidden folders, uploads, core and common dependency folders. IDs and fields come from disk and may differ from active Drupal configuration.
- DDEV and Docksal use the selected local checkout. The optional status check invokes `ddev drush`, `fin drush` or `php vendor/bin/drush` from the project root. The matching CLI must be reachable from Windows. Discovery does not start containers.
- SSH projects are edited in place. Opening a theme component edits that component, and **Save to server** replaces its `.component.yml`, `.twig` and `.css` atomically, keeping file permissions. **Export as new** writes a new component into a theme on the server and never overwrites. Use a trusted OpenSSH host or alias with a known host key and non-interactive authentication. The remote host needs Python 3 on a Unix-like system. Clear Drupal's cache to see saved changes on the site.
- Previews use the component's theme: the global CSS from its `libraries` (with fonts and CSS images inlined), and `{% include %}`/`{% embed %}` of theme files such as `themes/custom/<theme>/…`, `@<theme>/…` and `<theme>:<component>`. Slots show labelled placeholders. Functions a theme or module defines in PHP render nothing, so content that only Drupal provides (for example slides loaded from site data) is not shown.
- Local checks cover simple prop schemas, examples and Twig compilation. Only the installed site can confirm Canvas availability. Preview uses Twig.js in a restricted rendering workflow. Drupal filters, nested components, media, external assets and attached libraries may differ or be unavailable. Review imported or generated code before using it. Use trusted projects and templates.
- Figma import approximates text, fills and frame layout. It accepts node JSON or a selection URL with `FIGMA_TOKEN`. Image assets and effects are omitted.

## Providers and assistants

Offline generation is a rules-based starter. Settings supports Ollama and loopback
OpenAI-compatible servers, plus OpenAI and Anthropic using `OPENAI_API_KEY` or
`ANTHROPIC_API_KEY`. Enter a model ID supported by the provider. Restart the app after
setting environment variables. Screenshot generation needs a vision model.
Generation sends the brief and optional image to the selected provider. Revisions also
send the draft’s YAML, Twig and CSS. Revisions produce separate drafts.

For an existing MCP client, launch `canvasdeck-mcp.exe` as a stdio server with one absolute
local project directory argument. MCP setup generates the full configuration. Scope the client
to a project you trust it to read. It can call `list_components`, `read_component` and
`propose_component`. New JSON proposals appear in `.canvasdeck-inbox/`. Open **MCP proposals**
to review one as a draft. The server cannot install proposals.

## Build and test

Use Node.js 22+, Rust 1.91 with the MSVC toolchain, Windows C++ build tools and WebView2.

```powershell
npm ci
npm start
npm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

The Windows desktop test launches a temporary WebView2 profile with a loopback debugging port.
It creates a disposable Drupal fixture, exercises MCP and a mock provider, imports four source
formats, tests preview and export, restarts the desktop app and verifies both languages.
It does not contact provider accounts.

To build both executables with the UI embedded, run `npm run build` and
`cargo build --locked --release --manifest-path src-tauri/Cargo.toml`.
Outputs are in `src-tauri/target/release` unless you set `CARGO_TARGET_DIR`.

## Windows installer

`npm run installer` builds a per-user setup program (no administrator rights needed) at
`src-tauri/target/release/bundle/nsis/CanvasDeck_<version>_x64-setup.exe`. It installs
CanvasDeck and `canvasdeck-mcp.exe` side by side, adds Start menu and uninstall entries,
and downloads WebView2 if it is missing.

The **Windows installer** GitHub workflow builds the same installer in the cloud. Run it
from the Actions tab, or push a `v*` tag to attach the installer to a draft release.

The optional [Field Notes sample](sample/theme) and [Docker sandbox](sandbox/README.md)
are separate from the app. With Chrome installed, `npm run sample` runs the sample's
bilingual screenshot regression suite.
