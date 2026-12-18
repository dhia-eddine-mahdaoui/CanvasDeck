# Storyboard

2:30 at 2560 × 1440, 30 fps, with an original score. Captions replace a voiceover. Six chapters: the readiness work comes first, the older component-building features follow. [scenes.mjs](scenes.mjs) holds the timing. The table below is generated from it. Durations are in seconds.

Each still is a frame from [capture.mjs](capture.mjs). An arrow means the still changes inside the scene after a click.

| Start | Length | Stills | Caption |
| --- | --- | --- | --- |
| 0:00.0 | 4.0 | Title card |  |
| 0:04.0 | 1.6 | Chapter 01: Canvas readiness |  |
| 0:05.6 | 2.3 | home | Open a Drupal project. |
| 0:07.9 | 5.2 | report | CanvasDeck lists the components Canvas will hide, and why. / Each issue names the prop and the rule it breaks. |
| 0:13.1 | 3.3 | report → hidden | Filter to the hidden components. / Fix all applies both fixes. |
| 0:16.4 | 3.6 | fixed → fixedYaml | The fixes go into a local draft. Project files stay unchanged. |
| 0:20.0 | 3.4 | delta → watching | Since the check at 14:02: two new issues, three fixed. |
| 0:23.5 | 2.5 | watching | Watch files checks again when a component file changes. |
| 0:25.9 | 1.6 | Chapter 02: Every state of a component |  |
| 0:27.5 | 3.4 | states | States renders one component with every value it can take. |
| 0:31.0 | 3.0 | states | Cards that render nothing or overflow are flagged. |
| 0:33.9 | 3.0 | statesRtl | Phone width, and Arabic set right to left. |
| 0:36.9 | 2.8 | states → statesProblems | Show only the problems. |
| 0:39.7 | 1.6 | Chapter 03: In CI and in your editor |  |
| 0:41.3 | 7.0 | Terminal, page 1 | The same check runs from the command line. It exits 1 on blockers. |
| 0:48.3 | 7.0 | Terminal, page 2 | Compare with a saved baseline, or with another branch. |
| 0:55.3 | 5.5 | MCP request and response | Coding assistants call check_component over MCP. |
| 1:00.8 | 3.3 | mcpSetup → mcpReady | Test the bundled MCP server, then copy its configuration. |
| 1:04.1 | 3.1 | inbox → proposal | Proposals from an assistant open as drafts for review. |
| 1:07.2 | 1.6 | Chapter 04: Changing a component safely |  |
| 1:08.8 | 2.8 | renamed | Rename a prop in the YAML and the Twig. |
| 1:11.6 | 3.4 | exportBreaking | Export warns that pages using the old name lose its value. |
| 1:15.0 | 4.1 | apply | Apply to source lists breaking changes first. / Then the diff for each file. |
| 1:19.1 | 3.1 | apply → applyAck → applied | Confirm, and the original files are backed up before writing. |
| 1:22.2 | 3.9 | transfer → transferFixed | Copy a component to another project. CanvasDeck checks what would break. |
| 1:26.2 | 3.0 | transferFixed → copied | Rename the copy and point theme references at the new theme. |
| 1:29.1 | 1.6 | Chapter 05: Building components |  |
| 1:30.7 | 2.3 | importer | Import an existing SDC component. |
| 1:33.0 | 2.5 | selected | Check its fields before importing a copy. |
| 1:35.5 | 3.0 | album → digital → sold | Change the format and the stock status. |
| 1:38.4 | 2.3 | rail → delayed | Enter a delay. The departure board updates. |
| 1:40.7 | 2.1 | provider | Choose Anthropic and enter a Claude model ID. |
| 1:42.8 | 3.4 | empty → brief | Describe the component and name the theme class to reuse. |
| 1:46.3 | 2.1 | created | The first draft uses the Summit theme. |
| 1:48.4 | 2.8 | created → request | Ask for an editable meeting point and a new link label. |
| 1:51.2 | 2.5 | edited | The revision adds the field to the form and the preview. |
| 1:53.7 | 3.1 | arabic | Enter English and Arabic values. The preview reads right to left. |
| 1:56.8 | 2.5 | compareAr | Compare the original with the draft. |
| 1:59.2 | 2.3 | design | Reuse a class from the project stylesheet. |
| 2:01.5 | 2.3 | twig | Or edit the YAML, Twig and CSS directly. |
| 2:03.8 | 3.1 | before → drag → placed | Drop the draft into a copy of a real page. |
| 2:06.9 | 2.8 | placed → original → placed | Compare it with the original page. / Original page / With the new component |
| 2:09.7 | 2.3 | placed → mobile | Check the same page at 390 pixels. |
| 2:12.0 | 2.3 | export | Export writes a new folder. The original stays as it was. |
| 2:14.3 | 1.6 | Chapter 06: Development and staging sites |  |
| 2:15.9 | 2.8 | drushAsk → drush | Ask Drush whether Canvas enabled the installed component. |
| 2:18.7 | 3.1 | sshHosts → sshHome → sshPicked | Browse a site over SSH, starting from your saved hosts. |
| 2:21.8 | 3.4 | remoteDraft → protected | Replacing a server original needs a backup and a typed confirmation. |
| 2:25.3 | 4.7 | Closing card |  |

## What is real and what is a fixture

- **Project:** [site/](site) holds a Summit theme with 12 components. Three are hidden for real reasons: `gear-list` has a required list without `minItems`, `hut-card` has a prop without a title and a required prop without an example, and `promo-banner` uses the reserved `Elements` group. Two need attention: `route-card` prints an undeclared `subtitle`, and `weather-strip` declares an unused `wind` prop.
- **Readiness report and terminal output:** these come from the real `canvasdeck-check` binary run on `site/`. The paths are shown as `C:\sites\summit`. The baseline at 14:02 (`out/main.json`) is edited by hand: two current issues are removed and three old ones are added. The `--against` run compares `site/` with a copy in which `pull-quote` renames `source` to `source_line`. That copy also supplies the `schema_changes` result shown in the export and apply dialogs.
- **MCP response:** this is the checker report filtered to `hut-card`, which is the result `check_component` returns.
- **Fixture commands:** `discover`, `fingerprint`, `mcp_check`, `inbox`, `canvas_status`, `ssh_hosts`, `ssh_browse`, `readiness_component` and `apply_local` return fixed values in the browser. Nothing is written, nothing connects to a server, and network requests are blocked.
- **States, fixes, diffs and portability checks** run in the real frontend code.
- **Claude responses are simulated.** The scenes that use them carry a badge.
- **Second project:** Field Notes has its own theme and already contains `field-trip` and `photo-credit`. This gives the copy dialog a name collision, a missing token (`--summit-ink`), a missing class (`.alpine-trip`) and a theme reference that can be rewritten.
