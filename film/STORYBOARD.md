# Storyboard

2:50 at 2560 × 1440, 30 fps, with a narrator and an original score. The narrator reads the captions, and each scene lasts at least as long as its line. Six chapters: the readiness work comes first, the older component-building features follow. [scenes.mjs](scenes.mjs) holds the timing. The table below is generated from it. Durations are in seconds.

Each still is a frame from [capture.mjs](capture.mjs). An arrow means the still changes inside the scene after a click.

| Start | Length | Stills | Caption |
| --- | --- | --- | --- |
| 0:00.0 | 4.2 | Title card | CanvasDeck shows why Drupal Canvas hides a component, and helps you fix it. (spoken only) |
| 0:04.2 | 1.6 | Chapter 01: Canvas readiness |  |
| 0:05.8 | 2.3 | home | Open a Drupal project. |
| 0:08.1 | 6.4 | report | CanvasDeck lists the components Canvas will hide, and why. / Each issue names the prop and the rule it breaks. |
| 0:14.4 | 4.2 | report → hidden | Filter to the hidden components. / Fix all applies both fixes. |
| 0:18.6 | 4.4 | fixed → fixedYaml | The fixes go into a local draft. Project files stay unchanged. |
| 0:23.1 | 4.4 | delta → watching | Since the check at 14:02: two new issues, three fixed. |
| 0:27.5 | 3.4 | watching | Watch files checks again when a component file changes. |
| 0:30.9 | 1.6 | Chapter 02: Every state of a component |  |
| 0:32.5 | 3.6 | states | States renders one component with every value it can take. |
| 0:36.1 | 3.2 | states | Cards that render nothing or overflow are flagged. |
| 0:39.3 | 3.0 | statesRtl | Phone width, and Arabic set right to left. |
| 0:42.3 | 2.8 | states → statesProblems | Show only the problems. |
| 0:45.1 | 1.6 | Chapter 03: In CI and in your editor |  |
| 0:46.7 | 7.0 | Terminal, page 1 | The same check runs from the command line. It exits 1 on blockers. |
| 0:53.7 | 7.0 | Terminal, page 2 | Compare with a saved baseline, or with another branch. |
| 1:00.7 | 5.5 | MCP request and response | Coding assistants call check_component over MCP. |
| 1:06.2 | 3.8 | mcpSetup → mcpReady | Test the bundled MCP server, then copy its configuration. |
| 1:10.0 | 3.3 | inbox → proposal | Proposals from an assistant open as drafts for review. |
| 1:13.3 | 1.6 | Chapter 04: Changing a component safely |  |
| 1:14.9 | 2.8 | renamed | Rename a prop in the YAML and the Twig. |
| 1:17.7 | 3.6 | exportBreaking | Export warns that pages using the old name lose its value. |
| 1:21.3 | 4.9 | apply | Apply to source lists breaking changes first. / Then the diff for each file. |
| 1:26.1 | 3.5 | apply → applyAck → applied | Confirm, and the original files are backed up before writing. |
| 1:29.7 | 4.3 | transfer → transferFixed | Copy a component to another project. CanvasDeck checks what would break. |
| 1:33.9 | 3.5 | transferFixed → copied | Rename the copy and point theme references at the new theme. |
| 1:37.5 | 1.6 | Chapter 05: Building components |  |
| 1:39.1 | 2.6 | importer | Import an existing SDC component. |
| 1:41.7 | 2.9 | selected | Check its fields, then create an editable copy. |
| 1:44.6 | 3.0 | album → digital → sold | Change the format and the stock status. |
| 1:47.5 | 3.0 | rail → delayed | Enter a delay. The departure board updates. |
| 1:50.5 | 3.2 | provider | Choose Anthropic and enter a Claude model ID. |
| 1:53.7 | 3.4 | empty → brief | Describe the component and name the theme class to reuse. |
| 1:57.1 | 2.5 | created | The first draft uses the Summit theme. |
| 1:59.6 | 3.2 | created → request | Ask for an editable meeting point and a new link label. |
| 2:02.8 | 3.1 | edited | The revision adds the field to the form and the preview. |
| 2:05.9 | 4.3 | arabic | Enter English and Arabic values. The preview reads right to left. |
| 2:10.2 | 2.5 | compareAr | Compare the original with the draft. |
| 2:12.7 | 2.7 | design | Reuse a class from the project stylesheet. |
| 2:15.3 | 3.1 | twig | Or edit the YAML, Twig and CSS directly. |
| 2:18.5 | 3.1 | before → drag → placed | Drop the draft into a copy of a real page. |
| 2:21.6 | 3.9 | placed → original → placed | Compare it with the original page. / Original page (not spoken) / With the new component (not spoken) |
| 2:25.5 | 3.2 | placed → mobile | Check the same page at 390 pixels. |
| 2:28.7 | 3.8 | export | Export writes a new folder. The original stays as it was. |
| 2:32.5 | 1.6 | Chapter 06: Development and staging sites |  |
| 2:34.1 | 3.4 | drushAsk → drush | Ask Drush whether Canvas enabled the installed component. |
| 2:37.5 | 3.5 | sshHosts → sshHome → sshPicked | Browse a site over SSH, starting from your saved hosts. |
| 2:41.0 | 3.9 | remoteDraft → protected | Replacing a server original needs a backup and a typed confirmation. |
| 2:44.9 | 5.1 | Closing card | CanvasDeck. Check your components, fix them and move them between projects. (spoken only) |

## What is real and what is a fixture

- **Project:** [site/](site) holds a Summit theme with 12 components. Three are hidden for real reasons: `gear-list` has a required list without `minItems`, `hut-card` has a prop without a title and a required prop without an example, and `promo-banner` uses the reserved `Elements` group. Two need attention: `route-card` prints an undeclared `subtitle`, and `weather-strip` declares an unused `wind` prop.
- **Readiness report and terminal output:** these come from the real `canvasdeck-check` binary run on `site/`. The paths are shown as `C:\sites\summit`. The baseline at 14:02 (`out/main.json`) is edited by hand: two current issues are removed and three old ones are added. The `--against` run compares `site/` with a copy in which `pull-quote` renames `source` to `source_line`. That copy also supplies the `schema_changes` result shown in the export and apply dialogs.
- **MCP response:** this is the checker report filtered to `hut-card`, which is the result `check_component` returns. The page leaves out the long messages.
- **Fixture commands:** `discover`, `fingerprint`, `mcp_check`, `inbox`, `canvas_status`, `ssh_hosts`, `ssh_browse`, `readiness_component` and `apply_local` return fixed values in the browser. Nothing is written, nothing connects to a server, and network requests are blocked.
- **States, fixes, diffs and portability checks** run in the real frontend code.
- **Claude responses are simulated.** The scenes that use them carry a badge.
- **Second project:** Field Notes has its own theme and already contains `field-trip` and `photo-credit`. This gives the copy dialog a name collision, a missing token (`--summit-ink`), a missing class (`.alpine-trip`) and a theme reference that can be rewritten.
