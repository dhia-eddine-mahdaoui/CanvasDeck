import voice from './voice/voice.json' with { type: 'json' }
// The film as data. Times inside a scene are seconds from its start.
// ui scenes show the whole window, from stills in out/frames (1280 × 720 CSS px):
//   shot   first still; swap: [[t, still]] changes it at t
//   ptr    [[t, targetKey | [x, y], click?]] — the pointer arrives at t
//   cap    caption, or [[t, caption, silent?], …]. The narrator reads every
//          caption that is not silent; say.mjs holds the spoken spellings.
//   wipe   { to, box, a, b, rows } reveals typed text from `to` inside box
//   sim    marks the simulated Anthropic responses
export const scenes = [
  { kind: 'title', dur: 4, cap: 'CanvasDeck shows why Drupal Canvas hides a component, and helps you fix it.' },

  { kind: 'chapter', n: '01', title: 'Canvas readiness', photo: 'dawn', dur: 1.6 },
  { shot: 'home', dur: 2.8, ptr: [[0, [830, 260]], [1.7, 'home_open0', 1]], cap: 'Open a Drupal project.' },
  {
    shot: 'report',
    dur: 6.4,
    ptr: [[1.6, 'report_headline'], [4.3, [270, 596]]],
    cap: [[0, 'CanvasDeck lists the components Canvas will hide, and why.'], [3.3, 'Each issue names the prop and the rule it breaks.']],
  },
  {
    shot: 'report',
    dur: 4,
    swap: [[0.95, 'hidden']],
    ptr: [[0.85, 'report_hidden', 1], [3.3, 'hidden_fixall', 1]],
    cap: [[0, 'Filter to the hidden components.'], [2.1, 'Fix all applies both fixes.']],
  },
  {
    shot: 'fixed',
    swap: [[1.05, 'fixedYaml']],
    dur: 4.4,
    ptr: [[0.95, 'fixed_tabYAML', 1], [2.2, 'fixedYaml_code']],
    cap: 'The fixes go into a local draft. Project files stay unchanged.',
  },
  {
    shot: 'delta',
    dur: 4.2,
    swap: [[3.75, 'watching']],
    ptr: [[1.5, 'delta_delta'], [3.65, 'delta_watch', 1]],
    cap: 'Since the check at 14:02: two new issues, three fixed.',
  },
  {
    shot: 'watching',
    dur: 3,
    cap: 'Watch files checks again when a component file changes.',
  },

  { kind: 'chapter', n: '02', title: 'Every state of a component', photo: 'braies', dur: 1.6 },
  {
    shot: 'states',
    dur: 4.2,
    ptr: [[1.8, [748, 430]]],
    cap: 'States renders one component with every value it can take.',
  },
  {
    shot: 'states',
    dur: 3.6,
    ptr: [[1, [320, 560]]],
    cap: 'Cards that render nothing or overflow are flagged.',
  },
  {
    shot: 'statesRtl',
    dur: 3.6,
    ptr: [[1, 'statesRtl_rtl']],
    cap: 'Phone width, and Arabic set right to left.',
  },
  {
    shot: 'states',
    dur: 3.4,
    swap: [[0.95, 'statesProblems']],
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
    ptr: [[1.05, 'mcpSetup_testMcp', 1], [2.6, 'mcpReady_copyConfig']],
    cap: 'Test the bundled MCP server, then copy its configuration.',
  },
  {
    shot: 'inbox',
    swap: [[1.35, 'proposal']],
    dur: 3.8,
    ptr: [[1.25, 'inbox_proposal0', 1]],
    cap: 'Proposals from an assistant open as drafts for review.',
  },

  { kind: 'chapter', n: '04', title: 'Changing a component safely', photo: 'dawn', dur: 1.6 },
  {
    shot: 'renamed',
    dur: 3.4,
    ptr: [[1.2, [420, 520]], [3.1, 'renamed_export', 1]],
    cap: 'Rename a prop in the YAML and the Twig.',
  },
  {
    shot: 'exportBreaking',
    dur: 4.2,
    ptr: [[1.6, 'exportBreaking_exportChanges']],
    cap: 'Export warns that pages using the old name lose its value.',
  },
  {
    shot: 'apply',
    dur: 5,
    ptr: [[1.2, [520, 205]], [3.2, [500, 480]]],
    cap: [[0, 'Apply to source lists breaking changes first.'], [2.5, 'Then the diff for each file.']],
  },
  {
    shot: 'apply',
    dur: 3.8,
    swap: [[0.75, 'applyAck'], [2.05, 'applied']],
    ptr: [[0.65, 'apply_ack', 1], [1.95, 'apply_confirm', 1]],
    cap: 'Confirm, and the original files are backed up before writing.',
  },
  {
    shot: 'transfer',
    dur: 4.8,
    swap: [[4.45, 'transferFixed']],
    ptr: [[1.6, [600, 420]], [4.35, 'transfer_fix', 1]],
    cap: 'Copy a component to another project. CanvasDeck checks what would break.',
  },
  {
    shot: 'transferFixed',
    dur: 3.6,
    swap: [[3.35, 'copied']],
    ptr: [[1.2, 'transferFixed_slug'], [3.25, 'transferFixed_copy', 1]],
    cap: 'Rename the copy and point theme references at the new theme.',
  },

  { kind: 'chapter', n: '05', title: 'Building components', photo: 'braies', dur: 1.6 },
  {
    shot: 'importer',
    dur: 2.8,
    ptr: [[1.2, 'importer_sdc']],
    cap: 'Import an existing SDC component.',
  },
  {
    shot: 'selected',
    dur: 3,
    ptr: [[1.2, [1150, 215]], [2.75, 'selected_generate', 1]],
    cap: 'Check its fields, then create an editable copy.',
  },
  {
    shot: 'album',
    dur: 3.6,
    swap: [[0.9, 'digital'], [2.1, 'sold']],
    ptr: [[0.8, 'album_field2', 1], [2, 'album_field5', 1]],
    cap: 'Change the format and the stock status.',
  },
  {
    shot: 'rail',
    dur: 2.8,
    swap: [[1.2, 'delayed']],
    ptr: [[0.8, 'rail_field5', 1]],
    cap: 'Enter a delay. The departure board updates.',
  },
  {
    shot: 'provider',
    dur: 2.6,
    sim: true,
    ptr: [[1.6, 'provider_applySettings', 1]],
    cap: 'Choose Anthropic and enter a Claude model ID.',
  },
  {
    shot: 'empty',
    dur: 4.2,
    sim: true,
    swap: [[3.9, 'brief']],
    wipe: { to: 'brief', box: 'empty_brief', a: 0.4, b: 2.8, rows: 1, row: 34, pad: 6 },
    ptr: [[0.3, [600, 480]], [3.8, 'brief_generate', 1]],
    cap: 'Describe the component and name the theme class to reuse.',
  },
  {
    shot: 'created',
    dur: 2.6,
    sim: true,
    ptr: [[1.8, 'created_instruction', 1]],
    cap: 'The first draft uses the Summit theme.',
  },
  {
    shot: 'created',
    dur: 3.4,
    sim: true,
    swap: [[2.4, 'request']],
    wipe: { to: 'request', box: 'created_instruction', a: 0.2, b: 2.2, rows: 3, row: 21, pad: 9 },
    ptr: [[3, 'request_revise', 1]],
    cap: 'Ask for an editable meeting point and a new link label.',
  },
  {
    shot: 'edited',
    dur: 3,
    sim: true,
    ptr: [[1.2, 'edited_field1'], [2.7, 'edited_lang', 1]],
    cap: 'The revision adds the field to the form and the preview.',
  },
  {
    shot: 'arabic',
    dur: 3.8,
    ptr: [[1, 'arabic_field1'], [3.5, 'arabic_compare', 1]],
    cap: 'Enter English and Arabic values. The preview reads right to left.',
  },
  { shot: 'compareAr', dur: 3, ptr: [[1.2, [900, 330]]], cap: 'Compare the original with the draft.' },
  {
    shot: 'design',
    dur: 2.8,
    ptr: [[1, 'design_projectClass']],
    cap: 'Reuse a class from the project stylesheet.',
  },
  {
    shot: 'twig',
    dur: 2.8,
    ptr: [[0.8, 'twig_code']],
    cap: 'Or edit the YAML, Twig and CSS directly.',
  },
  {
    shot: 'before',
    dur: 3.8,
    swap: [[1.05, 'drag'], [2.35, 'placed']],
    ptr: [[0.95, 'before_item0', 1], [2.25, 'drop', 1]],
    cap: 'Drop the draft into a copy of a real page.',
  },
  {
    shot: 'placed',
    dur: 3.4,
    swap: [[1.05, 'original'], [2.25, 'placed']],
    ptr: [[0.95, 'placed_originalPage', 1], [2.15, 'placed_originalPage', 1]],
    cap: [[0, 'Compare it with the original page.'], [1.05, 'Original page', true], [2.25, 'With the new component', true]],
  },
  {
    shot: 'placed',
    dur: 2.8,
    swap: [[0.75, 'mobile']],
    ptr: [[0.65, 'placed_pageWidth', 1]],
    cap: 'Check the same page at 390 pixels.',
  },
  {
    shot: 'export',
    dur: 2.8,
    ptr: [[1.4, 'export_write']],
    cap: 'Export writes a new folder. The original stays as it was.',
  },

  { kind: 'chapter', n: '06', title: 'Development and staging sites', photo: 'stars', dur: 1.6 },
  {
    shot: 'drushAsk',
    dur: 3.4,
    swap: [[1.05, 'drush']],
    ptr: [[0.95, 'drushAsk_checkNow', 1]],
    cap: 'Ask Drush whether Canvas enabled the installed component.',
  },
  {
    shot: 'sshHosts',
    dur: 3.8,
    swap: [[1.05, 'sshHome'], [2.25, 'sshPicked']],
    ptr: [[0.95, 'sshHosts_alias0', 1], [2.15, 'sshHome_dir1', 1], [3.5, 'sshPicked_open', 1]],
    cap: 'Browse a site over SSH, starting from your saved hosts.',
  },
  {
    shot: 'remoteDraft',
    dur: 4.2,
    swap: [[0.95, 'protected']],
    ptr: [[0.85, 'remoteDraft_saveServer', 1], [2.4, 'protected_phrase']],
    cap: 'Replacing a server original needs a backup and a typed confirmation.',
  },
  { kind: 'end', dur: 5, cap: 'CanvasDeck. Check your components, fix them and move them between projects.' },
]

// Interface scenes play at a common pace, then stretch to fit the narration.
// Each caption opens a stretch of the scene that lasts at least as long as its
// spoken line; pointer moves, clicks and still changes move along with it.
const PACE = 0.82,
  LEAD = 0.2,
  REST = 0.4
export const lines = []
for (const s of scenes) {
  const pace = s.kind ? 1 : PACE
  const caps = Array.isArray(s.cap) ? s.cap : s.cap ? [[0, s.cap]] : []
  const marks = [...new Set([0, ...caps.map((c) => c[0]), s.dur])]
  const moved = [0]
  for (let i = 1; i < marks.length; i++) {
    const cap = caps.find((c) => c[0] === marks[i - 1])
    const spoken = cap && !cap[2] ? (voice[cap[1]]?.dur ?? cap[1].length / 15) + LEAD + REST : 0
    moved.push(moved[i - 1] + Math.max((marks[i] - marks[i - 1]) * pace, spoken))
  }
  const move = (t) => {
    const i = Math.max(1, marks.findIndex((m) => m >= t))
    return moved[i - 1] + ((t - marks[i - 1]) / (marks[i] - marks[i - 1])) * (moved[i] - moved[i - 1])
  }
  s.lines = caps.filter((c) => !c[2]).map((c) => ({ text: c[1], t: move(c[0]) + LEAD }))
  if (Array.isArray(s.cap)) s.cap = s.cap.map(([t, ...rest]) => [move(t), ...rest])
  if (!s.kind) {
    for (const list of [s.ptr, s.swap]) list?.forEach((x) => (x[0] = move(x[0])))
    if (s.wipe) (s.wipe.a = move(s.wipe.a)), (s.wipe.b = move(s.wipe.b))
  }
  s.dur = moved.at(-1)
}

// Pad the closing card so the film ends on a bar line of the 96 BPM score.
const bar = 2.5,
  raw = scenes.reduce((s, x) => s + x.dur, 0)
scenes.at(-1).dur += Math.ceil(raw / bar - 1e-9) * bar - raw
let at = 0
for (const s of scenes) {
  s.start = at
  at += s.dur
  for (const l of s.lines) lines.push({ text: l.text, start: s.start + l.t })
}
export const total = Math.round(at / bar) * bar
