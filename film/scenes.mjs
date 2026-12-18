// The film as data. Times inside a scene are seconds from its start.
// ui scenes show stills from out/frames (1440 × 900 CSS px):
//   shot   first still; swap: [[t, still]] changes it at t
//   cam    [cx, cy, width] or [targetKey, width], or keyframes [[t, spec], …]
//   ptr    [[t, targetKey | [x, y], click?]] — the pointer arrives at t
//   cap    caption, or [[t, caption], …]
//   wipe   { to, box, a, b, rows } reveals typed text from `to` inside box
//   sim    marks the simulated Anthropic responses
const F = [720, 450, 1440]
export const scenes = [
  { kind: 'title', dur: 4 },

  { kind: 'chapter', n: '01', title: 'Canvas readiness', photo: 'dawn', dur: 1.6 },
  { shot: 'home', dur: 2.8, cam: F, ptr: [[0, [930, 300]], [1.7, 'home_open0', 1]], cap: 'Open a Drupal project.' },
  {
    shot: 'report',
    dur: 6.4,
    cam: [[0, F], [1.1, [560, 250, 1000]], [3.4, [600, 560, 1100]]],
    ptr: [[1.6, 'report_headline'], [4.3, [700, 610]]],
    cap: [[0, 'CanvasDeck lists the components Canvas will hide, and why.'], [3.3, 'Each issue names the prop and the rule it breaks.']],
  },
  {
    shot: 'report',
    dur: 4,
    swap: [[0.95, 'hidden']],
    cam: [600, 450, 1250],
    ptr: [[0.85, 'report_hidden', 1], [3.3, 'hidden_fixall', 1]],
    cap: [[0, 'Filter to the hidden components.'], [2.1, 'Fix all applies both fixes.']],
  },
  {
    shot: 'fixed',
    swap: [[1.05, 'fixedYaml']],
    dur: 4.4,
    cam: [[0, F], [1.3, [610, 640, 1050]]],
    ptr: [[0.95, 'fixed_tabYAML', 1], [2.2, [560, 720]]],
    cap: 'The fixes go into a local draft. Project files stay unchanged.',
  },
  {
    shot: 'delta',
    dur: 4.2,
    swap: [[3.75, 'watching']],
    cam: [[0, F], [0.9, [560, 300, 1000]]],
    ptr: [[1.5, 'delta_delta'], [3.65, 'delta_watch', 1]],
    cap: 'Since the check at 14:02: two new issues, three fixed.',
  },
  {
    shot: 'watching',
    dur: 3,
    cam: [560, 300, 1000],
    cap: 'Watch files checks again when a component file changes.',
  },

  { kind: 'chapter', n: '02', title: 'Every state of a component', photo: 'braies', dur: 1.6 },
  {
    shot: 'states',
    dur: 4.2,
    cam: [[0, F], [1.2, [604, 500, 1000]]],
    ptr: [[1.8, [860, 330]]],
    cap: 'States renders one component with every value it can take.',
  },
  {
    shot: 'states',
    dur: 3.6,
    cam: [604, 500, 1000],
    ptr: [[1, [360, 640]]],
    cap: 'Cards that render nothing or overflow are flagged.',
  },
  {
    shot: 'statesRtl',
    dur: 3.6,
    cam: [450, 612, 900],
    ptr: [[1, [420, 740]]],
    cap: 'Phone width, and Arabic set right to left.',
  },
  {
    shot: 'states',
    dur: 3.4,
    swap: [[0.95, 'statesProblems']],
    cam: [600, 450, 1150],
    ptr: [[0.85, 'states_only', 1]],
    cap: 'Show only the problems.',
  },

  { kind: 'chapter', n: '03', title: 'In CI and in your editor', photo: 'stars', dur: 1.6 },
  { kind: 'term', page: 0, dur: 7, cap: 'The same check runs from the command line. It exits 1 on blockers.' },
  { kind: 'term', page: 1, dur: 7, cap: 'Compare with a saved baseline, or with another branch.' },
  { kind: 'mcp', dur: 5.5, cap: 'Coding assistants call check_component over MCP.' },
  {
    shot: 'mcpSetup',
    swap: [[1.15, 'mcpReady']],
    dur: 4,
    cam: [[0, [720, 430, 1150]], [1.5, [700, 470, 950]]],
    ptr: [[1.05, 'mcpSetup_testMcp', 1], [2.6, 'mcpReady_copyConfig']],
    cap: 'Test the bundled MCP server, then copy its configuration.',
  },
  {
    shot: 'inbox',
    swap: [[1.35, 'proposal']],
    dur: 3.8,
    cam: [[0, [720, 400, 1150]], [1.5, F]],
    ptr: [[1.25, 'inbox_proposal0', 1]],
    cap: 'Proposals from an assistant open as drafts for review.',
  },

  { kind: 'chapter', n: '04', title: 'Changing a component safely', photo: 'dawn', dur: 1.6 },
  {
    shot: 'renamed',
    dur: 3.4,
    cam: [[0, F], [0.8, [610, 600, 1050]], [2.6, F]],
    ptr: [[1.2, [400, 580]], [3.1, 'renamed_export', 1]],
    cap: 'Rename a prop in the YAML and the Twig.',
  },
  {
    shot: 'exportBreaking',
    dur: 4.2,
    cam: [[0, F], [0.7, ['exportBreaking_exportChanges', 760]]],
    ptr: [[1.6, [720, 520]]],
    cap: 'Export warns that pages using the old name lose its value.',
  },
  {
    shot: 'apply',
    dur: 5,
    cam: [[0, F], [0.8, [720, 480, 1300]], [2.6, [720, 500, 1060]]],
    ptr: [[1.2, [560, 290]], [3.2, [500, 560]]],
    cap: [[0, 'Apply to source lists breaking changes first.'], [2.5, 'Then the diff for each file.']],
  },
  {
    shot: 'apply',
    dur: 3.8,
    swap: [[0.75, 'applyAck'], [2.05, 'applied']],
    cam: F,
    ptr: [[0.65, 'apply_ack', 1], [1.95, 'apply_confirm', 1]],
    cap: 'Confirm, and the original files are backed up before writing.',
  },
  {
    shot: 'transfer',
    dur: 4.8,
    swap: [[4.45, 'transferFixed']],
    cam: [[0, F], [0.8, [720, 480, 1300]]],
    ptr: [[1.6, [700, 440]], [4.35, 'transfer_fix', 1]],
    cap: 'Copy a component to another project. CanvasDeck checks what would break.',
  },
  {
    shot: 'transferFixed',
    dur: 3.6,
    swap: [[3.35, 'copied']],
    cam: [720, 480, 1300],
    ptr: [[1.2, 'transferFixed_slug'], [3.25, 'transferFixed_copy', 1]],
    cap: 'Rename the copy and point theme references at the new theme.',
  },

  { kind: 'chapter', n: '05', title: 'Building components', photo: 'braies', dur: 1.6 },
  {
    shot: 'importer',
    dur: 2.8,
    cam: F,
    ptr: [[1.2, 'importer_sdc']],
    cap: 'Import an existing SDC component.',
  },
  {
    shot: 'selected',
    dur: 3,
    cam: [[0, F], [0.6, [970, 300, 940]]],
    ptr: [[1.2, [1290, 260]], [2.75, 'selected_generate', 1]],
    cap: 'Check its fields before importing a copy.',
  },
  {
    shot: 'album',
    dur: 3.6,
    swap: [[0.9, 'digital'], [2.1, 'sold']],
    cam: [605, 560, 1190],
    ptr: [[0.8, 'album_field2', 1], [2, 'album_field5', 1]],
    cap: 'Change the format and the stock status.',
  },
  {
    shot: 'rail',
    dur: 2.8,
    swap: [[1.2, 'delayed']],
    cam: [605, 550, 1180],
    ptr: [[0.8, 'rail_field5', 1]],
    cap: 'Enter a delay. The departure board updates.',
  },
  {
    shot: 'provider',
    dur: 2.6,
    sim: true,
    cam: [600, 328, 1100],
    ptr: [[1.6, 'provider_applySettings', 1]],
    cap: 'Choose Anthropic and enter a Claude model ID.',
  },
  {
    shot: 'empty',
    dur: 4.2,
    sim: true,
    swap: [[3.9, 'brief']],
    wipe: { to: 'brief', box: 'empty_brief', a: 0.4, b: 2.8, rows: 1, row: 34, pad: 6 },
    cam: [[0, [608, 501, 1100]], [3, [413, 604, 804]]],
    ptr: [[0.3, [700, 560]], [3.8, 'brief_generate', 1]],
    cap: 'Describe the component and name the theme class to reuse.',
  },
  {
    shot: 'created',
    dur: 2.6,
    sim: true,
    cam: [600, 343, 1150],
    ptr: [[1.8, 'created_instruction', 1]],
    cap: 'The first draft uses the Summit theme.',
  },
  {
    shot: 'created',
    dur: 3.4,
    sim: true,
    swap: [[2.4, 'request']],
    wipe: { to: 'request', box: 'created_instruction', a: 0.2, b: 2.2, rows: 5, row: 20, pad: 4 },
    cam: [1110, 520, 680],
    ptr: [[3, 'request_revise', 1]],
    cap: 'Ask for an editable meeting point and a new link label.',
  },
  {
    shot: 'edited',
    dur: 3,
    sim: true,
    cam: [587, 542, 1050],
    ptr: [[1.2, 'edited_field1'], [2.7, 'edited_lang', 1]],
    cap: 'The revision adds the field to the form and the preview.',
  },
  {
    shot: 'arabic',
    dur: 3.8,
    cam: [587, 542, 1050],
    ptr: [[1, 'arabic_field1'], [3.5, 'arabic_compare', 1]],
    cap: 'Enter English and Arabic values. The preview reads right to left.',
  },
  { shot: 'compareAr', dur: 3, cam: F, ptr: [[1.2, [720, 420]]], cap: 'Compare the original with the draft.' },
  {
    shot: 'design',
    dur: 2.8,
    cam: [600, 560, 1050],
    ptr: [[1, 'design_projectClass']],
    cap: 'Reuse a class from the project stylesheet.',
  },
  {
    shot: 'twig',
    dur: 2.8,
    cam: [[0, [532, 578, 969]], [1.8, [652, 330, 1170]]],
    ptr: [[0.8, [480, 735]], [2.5, 'twig_tryPage', 1]],
    cap: 'Or edit the YAML, Twig and CSS directly.',
  },
  {
    shot: 'before',
    dur: 3.8,
    swap: [[1.05, 'drag'], [2.35, 'placed']],
    cam: [[0, [720, 392, 1440]], [2.4, [605, 505, 1150]]],
    ptr: [[0.95, 'before_item0', 1], [2.25, 'drop', 1]],
    cap: 'Drop the draft into a copy of a real page.',
  },
  {
    shot: 'placed',
    dur: 3.4,
    swap: [[1.05, 'original'], [2.25, 'placed']],
    cam: [605, 490, 1170],
    ptr: [[0.95, 'placed_originalPage', 1], [2.15, 'placed_originalPage', 1]],
    cap: [[0, 'Compare it with the original page.'], [1.05, 'Original page'], [2.25, 'With the new component']],
  },
  {
    shot: 'placed',
    dur: 2.8,
    swap: [[0.75, 'mobile']],
    cam: [604, 517, 1090],
    ptr: [[0.65, 'placed_pageWidth', 1]],
    cap: 'Check the same page at 390 pixels.',
  },
  {
    shot: 'export',
    dur: 2.8,
    cam: [720, 457, 820],
    ptr: [[1.4, 'export_write']],
    cap: 'Export writes a new folder. The original stays as it was.',
  },

  { kind: 'chapter', n: '06', title: 'Development and staging sites', photo: 'stars', dur: 1.6 },
  {
    shot: 'drushAsk',
    dur: 3.4,
    swap: [[1.05, 'drush']],
    cam: [600, 480, 900],
    ptr: [[0.95, 'drushAsk_checkNow', 1]],
    cap: 'Ask Drush whether Canvas enabled the installed component.',
  },
  {
    shot: 'sshHosts',
    dur: 3.8,
    swap: [[1.05, 'sshHome'], [2.25, 'sshPicked']],
    cam: [[0, F], [0.6, [720, 470, 1100]]],
    ptr: [[0.95, 'sshHosts_alias0', 1], [2.15, 'sshHome_dir1', 1], [3.5, 'sshPicked_open', 1]],
    cap: 'Browse a site over SSH, starting from your saved hosts.',
  },
  {
    shot: 'remoteDraft',
    dur: 4.2,
    swap: [[0.95, 'protected']],
    cam: [[0, F], [1.2, [720, 470, 1000]]],
    ptr: [[0.85, 'remoteDraft_saveServer', 1], [2.4, 'protected_phrase']],
    cap: 'Replacing a server original needs a backup and a typed confirmation.',
  },
  { kind: 'end', dur: 4 },
]

// Interface scenes play at a common pace; times inside them scale with it.
const pace = 0.82
const scale = (list) => list && list.forEach((x) => (x[0] *= pace))
for (const s of scenes) {
  if (s.kind) continue
  s.dur *= pace
  if (Array.isArray(s.cam?.[0]) && typeof s.cam[0][0] === 'number' && Array.isArray(s.cam[0][1])) scale(s.cam)
  scale(s.ptr)
  scale(s.swap)
  if (Array.isArray(s.cap)) scale(s.cap)
  if (s.wipe) (s.wipe.a *= pace), (s.wipe.b *= pace)
}

// Pad the closing card so the film ends on a bar line of the 96 BPM score.
const bar = 2.5,
  raw = scenes.reduce((s, x) => s + x.dur, 0)
scenes.at(-1).dur += Math.ceil(raw / bar - 1e-9) * bar - raw
let at = 0
for (const s of scenes) {
  s.start = at
  at += s.dur
}
export const total = at
