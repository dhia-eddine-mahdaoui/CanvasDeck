<h1 align="center">
  <img src="docs/media/header.svg" width="100%" alt="CanvasDeck · Drupal component studio for Windows">
</h1>

<p align="center">
  <strong>Find out why Drupal Canvas hides your components, see every state they can render in, and fix them before you ship.</strong>
</p>

<p align="center">
  <a href="#quick-start"><strong>Quick start</strong></a> &nbsp; · &nbsp;
  <a href="#check-canvas-readiness">Readiness</a> &nbsp; · &nbsp;
  <a href="#run-the-check-in-ci">CI</a> &nbsp; · &nbsp;
  <a href="#try-it-on-a-page">Walkthrough</a> &nbsp; · &nbsp;
  <a href="docs/guide.md#browse-a-remote-site">SSH</a> &nbsp; · &nbsp;
  <a href="#use-your-coding-assistant">MCP</a> &nbsp; · &nbsp;
  <a href="docs/guide.md">User guide</a> &nbsp; · &nbsp;
  <a href="docs/guide.md#build-and-test">Build &amp; test</a>
</p>

<p align="center">
  <a href="docs/media/canvasdeck.mp4">
    <img src="docs/media/canvasdeck.gif" width="860" alt="A readiness report listing three of twelve components that Canvas will hide, with Fix all applying both fixes to a draft.">
  </a>
  <br>
  <a href="docs/media/canvasdeck.mp4"><strong>Watch the full demo with sound</strong></a> &nbsp; · &nbsp; 2 min 30 sec &nbsp; · &nbsp; 1440p &nbsp; · &nbsp; <a href="film/README.md">Editable source</a>
</p>

The demo covers readiness, states, the CLI and MCP, changing and moving components, building them, pages and remote sites. It runs the CanvasDeck frontend with sample projects. The readiness reports and terminal output come from the real `canvasdeck-check`, and the Claude responses are **simulated**. [Try the two prompts](film/README.md#try-the-claude-workflow) to create a draft and ask Claude to add a meeting point.

## Check Canvas readiness

Open a Drupal project, a theme or an SSH folder. CanvasDeck lands on **Canvas readiness**: every component in the scan, grouped by what Canvas will do with it.

- **Hidden in Canvas.** These are the rules Drupal Canvas applies before it lists a component, checked against its `ComponentMetadataRequirementsChecker`. They cover a prop without a `title`, a required prop without an example, an example outside its type or `enum`, an empty enum value, a slot without a title, array `minItems` rules, a reserved category and prop shapes Canvas has no field for.
- **Needs attention.** These don't hide the component, but editors will notice. They cover a Twig variable that is not a prop or slot (it always renders empty), a prop the template never uses, a slot that is never printed, an enum without `meta:enum` labels, and `noUi` or `obsolete` status.

[![Three of twelve components hidden in Canvas, with their rule ids and fixes](docs/media/readiness.png)](docs/media/readiness.png)

Most issues have a **Fix** button, and **Fix all** applies every fix for one component. A fix edits the YAML in a local draft, keeping your comments and key order, so you can review it before exporting. The original files stay untouched.

**Check again** compares the result with the last check, for example "Since 14:02: 2 new, 3 fixed", and tags each new issue. For a local project, **Watch files** checks again whenever a component, theme or library file is saved.

[![A field trip card in every state, with Renders nothing and Overflows flags](docs/media/states.png)](docs/media/states.png)

**States** renders one component in every combination worth checking: each enum value, booleans on and off, each optional prop empty, long text, extreme numbers, an empty slot, phone and desktop widths, and Arabic right-to-left. Cards that overflow, render nothing or fail in Twig are marked, and **Show only problems** hides the rest. **States** is also available on any draft you are editing.

## Apply fixes to your files

In a local project, a draft opened from an existing component has **Apply to source…**. The dialog shows a diff of each file and what Canvas will make of the result. It also lists the schema changes that break content already on your pages: a removed or renamed prop, a changed type, a removed enum value, a prop that became required, tighter limits. You have to confirm those before anything is written. CanvasDeck copies the current files to a backup folder in its data directory, checks that nobody changed them since you opened the draft, and then writes each file atomically.

[![A prop rename flagged as breaking above the YAML diff](docs/media/apply.png)](docs/media/apply.png)

The export dialog shows the same breaking changes when you export a changed copy.

## Move components between projects

Use **Copy to…** on any row of the component list, or **Copy to another project** in the editor. Choose the target project and theme. Before copying, CanvasDeck lists what the component relied on in its old theme and the target doesn't have:

- design tokens
- classes styled by the old theme
- `include` and `embed` references to the old theme, with a one-click rewrite when the target has a match
- libraries
- Twig functions that only a module provides
- a machine name that is already taken

The copy lands as a draft in the target project, so you can check it there before exporting.

[![Copying field-trip to Field Notes: a name collision, a missing token and an unstyled class](docs/media/transfer.png)](docs/media/transfer.png)

## Run the check in CI

`canvasdeck-check` uses the same rules from the command line. It exits with 1 when any component would be hidden in Canvas.

```powershell
canvasdeck-check web/themes/custom/mytheme
canvasdeck-check web/themes/custom/mytheme --json
```

On a theme that already has issues, save a baseline once. After that, fail only on new blockers:

```powershell
canvasdeck-check web/themes/custom/mytheme --write-baseline canvas-baseline.json
canvasdeck-check web/themes/custom/mytheme --baseline canvas-baseline.json
```

To catch changes that break existing content in a pull request, compare against a checkout of the main branch. The command exits with 1 if any prop change is breaking:

```powershell
canvasdeck-check web/themes/custom/mytheme --against ../main/web/themes/custom/mytheme
```

Your coding assistant can run the same check over MCP with `check_component`, and `propose_component` returns the readiness result for every proposal, plus the breaking changes when it replaces an existing component.

## Import a component

Open **Import component** from Home or your component library. Drop the matching `.component.yml` and `.twig` files together, plus an optional `.css` file. Review the field names, types and required values before you create a local draft. The original files stay untouched.

Under **Try an example**, open a [record release](sample/components/record) and switch **In stock** to **False** to replace the price with “Sold out”. Or enter a delay on the [departure board](sample/components/departure) and change the admission rule on the [exhibition listing](sample/components/exhibition). Each example has six editable fields.

## Try it on a page

**Where would you invite listeners to join a trip?** Place the Lake Braies booking card between two episodes of Field Notes. Then switch to a phone width and check whether the next episode is still easy to find.

| Original page | With the Sunrise trip revision |
| :---: | :---: |
| [![Two episodes on the Field Notes page](docs/media/before.png)](docs/media/before.png) | [![Lake Braies by boat between First light in the Dolomites and Beneath the Milky Way](docs/media/after.png)](docs/media/after.png) |

[Try the Alpine edition locally](film/README.md#try-the-alpine-edition) with the component, photographs and saved page from the demo. The revision keeps the original draft and adds a sixth field for the meeting point.

To try your own theme, open a **Single Directory Component (SDC)** or start a draft with **Add component**.

1. **Match your theme.** Under **Design**, choose **Reuse a project class**. CanvasDeck reads theme libraries and component CSS, so you can use the site's typography and spacing before writing any new rules.
2. **Find a page.** Choose **Try on page → Load page**. Check the suggested Docksal or DDEV address, or enter your own. **Browse site** lists links from that page. For an unlinked page, paste its URL. For a private page, import saved HTML.
3. **Try the placement.** Drag the draft from **Components** onto the blue line. Switch widths, choose **Show original**, or undo the drop. Reopen the project later to pick up where you left off.

> [!NOTE]
> The layout is a local snapshot. CanvasDeck disables scripts and external assets, so some images and interactive elements may differ. Dropping a component never publishes a page or changes its layout in Drupal.

## Quick start

On **Windows x64**, install Node.js 22+, Rust 1.91 with the MSVC toolchain, the Visual Studio C++ build tools and WebView2. From a checkout of this repository, run these commands in PowerShell.

```powershell
npm ci
npm start
```

Choose **New project → Add component** and try an event card with a date, venue and registration link. The offline templates work without a Drupal installation or a provider account. To use an existing site, choose **Open Drupal project** for a local directory, DDEV or Docksal, or **Browse SSH** for a remote folder.

[Build the Windows installer](docs/guide.md#windows-installer) &nbsp; · &nbsp; [Run the Drupal sandbox](sandbox/README.md) &nbsp; · &nbsp; [Connect a provider](docs/guide.md#providers-and-assistants)

## Inside the component

[![Sunrise trip with the new meeting point in the preview and editable fields](docs/media/editor.png)](docs/media/editor.png)

| Start with | What you can do |
| --- | --- |
| A component in your theme | Open a local draft, edit its YAML, Twig or CSS and compare it with the original. |
| HTML, Twig, SDC files or a Figma selection | Import a starting point, edit the fields and check the rendered preview. |
| A brief or screenshot | Generate a draft with a configured provider. Screenshots require a vision model. |
| English and Arabic content | Keep separate preview values for each language and check the right-to-left layout. |

Local checks cover the schema, examples and Twig compilation. After exporting, use **Check installed component** on a supported local project to ask Drupal whether Canvas discovered it.

## Use your coding assistant

Open **MCP setup**, choose a project and run **Test connection**. Copy the generated configuration into your client and restart it. Try asking your assistant for a change that fits an existing component.

> Read the episode teaser. Propose a field trip card with the same heading style, a date, a venue and a registration link. Reuse the theme classes where possible.

The bundled MCP server exposes `list_components`, `read_component`, `check_component` and `propose_component`. Open **Proposals** to review the result as a draft. The server cannot install it.

[Set up MCP for a local or SSH project](docs/guide.md#set-up-mcp)

## What changes on disk?

- **Editing** saves drafts, preview values and page snapshots locally in `projects.json`. Anyone with access to that file can read them.
- **Export new copy** creates a new component directory. It refuses an existing destination.
- **Apply to source** replaces the files of one local component after you confirm the diff. The previous files are copied to `backups` in the app's data folder first, and the write is refused if the files changed since you opened the draft.
- **Protected original** is available for a freshly opened SSH component. Replacement requires reviewing the changes, a one-time unlock, a typed confirmation and a native prompt. The server checks the source and creates a backup before replacement.

<p align="center">
  <a href="docs/guide.md#projects-and-compatibility">SSH safeguards &amp; preview limits</a> &nbsp; · &nbsp;
  <a href="docs/guide.md#providers-and-assistants">What providers receive</a> &nbsp; · &nbsp;
  <a href=".github/workflows/windows-installer.yml">Windows build</a>
</p>
