# CanvasDeck user guide

[Back to CanvasDeck](../README.md)

CanvasDeck is a Windows desktop studio for building Drupal Single Directory Components.
The Tauri app opens a project library. Its Rust backend reads local projects, saves drafts,
runs approved site checks and writes new component directories.

## First run

1. Launch `canvasdeck.exe` on Windows with the Microsoft Edge WebView2 runtime installed.
2. Choose **New project** to work without a site, or **Open Drupal project** for a trusted directory or SSH alias.
3. Use **Add component**. Try “Dark event card with location and a green button”, paste HTML or Twig, select matching SDC files, or import a Figma node.
4. Edit the input values, change colors and spacing under **Design**, or edit YAML, Twig and CSS. Compare the initial source and draft in English or Arabic. Preview values are separate per language. **Use values as examples** updates the shared component YAML.
5. Preview the draft on a page under **Canvas pages**. Export only when ready. Export creates a new component directory and refuses existing destinations. CSS is optional.
6. After Drupal discovers the installed component, use **Check installed component**. Confirm the project before running Drush. A cache rebuild in your development environment may be needed.

A blank project can be connected later. Projects, settings, brief text, source and input values
are stored locally as plain JSON under the app’s local data directory in `projects.json`.
Set `CANVASDECK_DATA_DIR` before launch to choose another storage location. Keep credentials out
of prompts, source and endpoint URLs. Wait for the saved indicator before closing.

## Workspace shortcuts

Use **Ctrl+B** or the sidebar toggle to switch between labels and icons. This preference persists across launches. Use the home page to search recent projects, import a component, or open one of four editable templates in My drafts.

### Import a component

Choose **Import component** on Home to work in **My drafts**, or use the same action inside a project to preview with its theme. On the **SDC** tab, select or drop files together. For example, use `record.component.yml`, `record.twig` and optionally `record.css`. Each file can be up to 1 MiB. Review the detected fields in the sidebar. An asterisk marks a required field. Select **Create draft** to edit a local copy.

For **HTML** or **Twig**, paste the source to inspect the fields. On **Inputs**, string fields with a list of allowed values use a dropdown. Try the built-in record release, train departure or exhibition listing to see how choices, numbers and switches affect the preview.

## Browse a remote site

Choose **Browse SSH** and enter a trusted SSH alias or `user@host:port`. The username and port are optional. **Saved hosts** shows prior project hosts and explicit aliases from the main OpenSSH config. Choose an alias or press Enter in the host field to browse home. Navigate with folders, breadcrumbs and Up. Select **Open this folder** when you reach the Drupal root or theme. The manual path field is optional.

Browsing lists up to 300 directories and relevant filenames per folder. Hidden entries and symlinks are omitted. Drupal markers are hints. Remote browsing needs a known host key, non-interactive SSH access and Python 3. There is no password prompt. Browsing never changes files.

### Set up MCP

Keep both Windows executables together. Choose **MCP setup**, select a local or SSH project (or browse to a folder), then use **Test connection**. This performs a real handshake, lists the tools and checks component discovery. Choose MCP JSON (Claude Desktop, Cursor), VS Code or a Claude Code command, then copy the configuration or save a new JSON file. Merge the entry into your client settings and restart the client. Existing client files are never overwritten.

For an SSH project the server runs as `canvasdeck-mcp --ssh <host> <remote path>` and reads components through the same SSH scan as the app, cached for 30 seconds. The assistant can list and read components and submit new ones with `propose_component`; proposals are stored on this computer and appear under **Proposals** for review. The MCP server never writes to the server.

Run `npm run test:connections` with Chrome to exercise navigation against a simulated SSH directory tree. The Windows desktop test also verifies the real bundled MCP server and both JSON formats.

## Projects and compatibility

- Local discovery reads theme definitions, SDC manifests, Twig, CSS, exported field YAML and CSS custom property names. It skips links, hidden folders, uploads, core and common dependency folders. IDs and fields come from disk and may differ from active Drupal configuration.
- DDEV and Docksal use the selected local checkout. The optional status check invokes `ddev drush`, `fin drush` or `php vendor/bin/drush` from the project root. The matching CLI must be reachable from Windows. Discovery does not start containers.
- Opening an existing component creates a local draft. Normal exports can only add a new directory. Local originals cannot be overwritten. For a freshly opened SSH original, **Protected original…** lets you review the changes, unlock once, type the displayed host and component phrase and confirm in a native dialog. This does not enable future writes.
- Remote writes require Python 3 and Linux atomic directory operations. Replacement checks the original sources and requires a backup under ~/.canvasdeck-backups outside the project. Reopen the component if the source changed. Avoid simultaneous writes by other tools during the final check and swap.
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
`propose_component`. New JSON proposals appear in `.canvasdeck-inbox/`. Open **Proposals**
to review one as a draft. The server cannot install proposals.

## Project styles and Canvas pages

Select the matching theme. CanvasDeck reads project CSS including theme libraries, base themes, local imports and component styles within scan limits (8 MiB per CSS file). Connected drafts use project styles by default. Under **Design**, use **Reuse a project class** to apply a class to the root element. Inspect the preview as some selectors need a specific ancestor or state. Enable custom styles only for component-specific changes. Existing source CSS stays with the draft.

Open **Canvas pages → Load page**. CanvasDeck suggests a development URL for detected Docksal and DDEV projects, including SSH folders. Check the hostname or enter a custom domain. **Browse site** reads that page and lists up to 500 same-origin links for search and selection. This is a menu preview, so it can miss unlinked pages. **Load snapshot** opens the exact address or a saved HTML file. The site must be reachable from Windows. For development certificate errors on standard Docksal and DDEV domains, **Try local HTTP** makes an explicit unencrypted request. Use it only on a trusted development network. The URL loader requests the page without browser credentials. For a private page, save its rendered HTML from your browser and import it. Treat the snapshot as local project data. Drag a component into position, compare the original, or undo the drop. Layouts stay on this computer. Scripts and remote assets are disabled, so interactive content and imagery may differ from Drupal. This does not update the site's Canvas layout.

## Build and test

Use Node.js 22+, Rust 1.91 with the MSVC toolchain, Windows C++ build tools and WebView2.

```powershell
npm ci
npm start
npm test
npm run test:connections
node check-mcp-race.js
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

The **Windows installer** GitHub workflow verifies the build on main. Only manual builds upload a one-day test artifact. Run it
from the Actions tab, or push a `v*` tag to attach the installer to a draft release.

The optional [Field Notes sample](../sample/theme) and [Docker sandbox](../sandbox/README.md)
are separate from the app. With Chrome installed, `npm run sample` runs the sample's
bilingual screenshot regression suite.
