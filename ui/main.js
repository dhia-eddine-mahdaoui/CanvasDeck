import {
  createIcons,
  FolderOpen,
  Blocks,
  Layers,
  Settings,
  Plus,
  ArrowLeft,
  RefreshCw,
  FolderPlus,
  PanelLeft,
  FileCode,
  Check,
  ChevronRight,
  Download,
  Sparkles,
  Monitor,
  Boxes,
  Inbox,
  Pencil,
  Search,
  ArrowRight,
} from 'lucide'
import { parse, stringify } from 'yaml'
import {
  generate,
  fromFigma,
  importMarkup,
  validate,
  render,
  parseFields,
} from './engine.js'

const icons = {
  FolderOpen,
  Blocks,
  Layers,
  Settings,
  Plus,
  ArrowLeft,
  RefreshCw,
  FolderPlus,
  PanelLeft,
  FileCode,
  Check,
  ChevronRight,
  Download,
  Sparkles,
  Monitor,
  Boxes,
  Inbox,
  Pencil,
  Search,
  ArrowRight,
}
const $ = (id) => document.getElementById(id)
const invoke = (name, args = {}) => window.__TAURI__.core.invoke(name, args)
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  )
const icon = (name) => `<i data-lucide="${name}"></i>`
const button = (id, text, cls = '', ico = '') =>
  `<button id="${id}" class="${cls}">${ico ? icon(ico) : ''}${text}</button>`
const input = (id, title, value = '', attrs = '') =>
  `<label>${title}<input id="${id}" value="${esc(value)}" ${attrs}></label>`
const select = (id, title, options, value) =>
  `<label>${title}<select id="${id}">${options.map(([v, t]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`
const area = (id, label, value = '', rows = 6, cls = '') =>
  `<label>${label}<textarea id="${id}" class="${cls}" rows="${rows}">${esc(value)}</textarea></label>`
const describe = (e) => String(e.message || e)
let timer
function toast(text) {
  $('toast').textContent = text
  $('toast').hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => ($('toast').hidden = true), 6000)
}
function on(id, fn, event = 'click') {
  const el = $(id)
  if (!el) return
  el.addEventListener(event, async (e) => {
    try {
      if (event === 'click') el.disabled = true
      await fn(e)
    } catch (error) {
      toast(describe(error))
    } finally {
      el.disabled = false
    }
  })
}
const bind = (id, fn) => on(id, (e) => fn(e.target.value), 'input')
let db,
  p,
  d,
  scan,
  view = 'Projects',
  tab = 'Inputs',
  locale = 'en',
  width = 'auto',
  source = 'Brief',
  queue = Promise.resolve(),
  revision = 0
function save() {
  const data = structuredClone(db),
    id = ++revision
  if ($('status')) $('status').textContent = 'Saving…'
  queue = queue
    .catch(() => {})
    .then(() => invoke('save', { data }))
    .then(() => {
      if (id === revision && $('status'))
        $('status').textContent = 'Saved locally'
    })
    .catch((e) => {
      if ($('status')) $('status').textContent = 'Save failed'
      toast(describe(e))
      throw e
    })
  return queue
}
function modal(body) {
  $('modal').innerHTML = body
  if (!$('modal').open) $('modal').showModal()
  createIcons({ icons })
  on('cancel', () => $('modal').close())
}
function shell(title, body, actions = '', side = '') {
  const nav = (id, ico, label, active) =>
    `<button id="${id}" class="icon ${active ? 'active' : ''}" title="${label}" aria-label="${label}">${icon(ico)}</button>`
  $('app').innerHTML =
    `<nav class="rail"><button class="logo" id="home" title="CanvasDeck">${icon('panel-left')}</button>
 ${nav('projects', 'folder-open', 'Projects', view === 'Projects')}
 ${p ? nav('library', 'blocks', 'Components', ['Components', 'Create', 'Edit'].includes(view)) + nav('resources', 'layers', 'Theme and fields', view === 'Resources') : ''}
 <div class="spacer"></div>${nav('settings', 'settings', 'Settings', view === 'Settings')}</nav>
 <main><div class="crumb">CanvasDeck ${p ? ' / ' + esc(p.name) : ''}<span id="status">${revision ? 'Saved locally' : ''}</span></div>
 <div class="heading"><h1>${esc(title)}</h1>${actions}</div>${body}</main>
 <aside>${side || projectInfo()}</aside>`
  createIcons({ icons })
  on('home', projects)
  on('projects', projects)
  on('settings', settings)
  on('library', library)
  on('resources', resources)
  on('new', () => create())
  on('refresh', async () => {
    await refresh()
    library()
  })
  on('inbox', inbox)
  on('attach', () => connect(true, true))
}
function projectInfo() {
  if (!p)
    return `<h3>Workspace</h3><p>Open a Drupal directory or start with an empty folder. CanvasDeck keeps your drafts on this computer.</p><hr><h3>Connections</h3><p>Local directory, DDEV and Docksal</p><p>SSH · read only</p><hr><p>Provider keys stay in your environment.</p>`
  if (!p.root)
    return `<h3>${esc(p.name)}</h3><p>Drafts are saved on this computer. Connect a development project to discover themes and install components.</p>${button('attach', 'Connect project', 'outline', 'folder-open')}<hr><h3>Assistant</h3><p>${esc(providerLabel())}</p>`
  return `<h3>${esc(p.name)}</h3><p class="path">${esc((p.host ? p.host + ':' : '') + p.root)}</p>
 <div class="badge">${esc(scan?.environment || 'Disconnected')}</div>
 <hr><h3>Project inventory</h3><p>${scan?.themes.length ?? '–'} themes</p><p>${scan?.fields.length ?? '–'} fields</p><p>${scan?.tokens.length ?? '–'} design tokens</p>
 ${button('refresh', 'Refresh inventory', 'outline', 'refresh-cw')}<hr>
 <h3>Assistant</h3><p>${esc(providerLabel())}</p>${!p.host ? button('inbox', 'MCP proposals', '', 'inbox') : ''}`
}
function projects() {
  p = d = scan = null
  view = 'Projects'
  shell(
    'Projects',
    `<div class="tabs"><button class="active">Recent projects</button></div>
 ${
   db.projects.length
     ? `<div class="cards">${db.projects.map((x, i) => `<button class="tile" id="open${i}">${icon('folder-open')}<h3>${esc(x.name)}</h3><p class="path">${esc(x.root || 'Local drafts')}</p><p>${x.drafts.length} drafts</p></button>`).join('')}</div>`
     : `<section class="panel empty"><div class="heroicon">${icon('blocks')}</div><h2>Create your first component</h2><p>Start with a brief, markup or a design. You can connect a Drupal site whenever you’re ready.</p>${button('start', 'Create project', 'primary', 'plus')}</section>`
 }`,
    button('connect', 'Open Drupal project', 'outline', 'folder-open') +
      button('add', 'New project', 'primary', 'plus'),
  )
  on('add', () => connect(false))
  on('start', () => connect(false))
  on('connect', () => connect(true))
  db.projects.forEach((x, i) => on('open' + i, () => openProject(x)))
}
function connect(existing, attach = false) {
  const blank = !existing && !attach
  const modes = [
    ['local', 'Local directory · DDEV or Docksal'],
    ['ssh', 'SSH · read only'],
  ]
  if (blank) modes.unshift(['blank', 'Start without a directory'])
  modal(`<h2>${attach ? 'Connect project' : existing ? 'Open Drupal project' : 'New project'}</h2><div class="stack">
 ${attach ? '' : input('projectName', 'Project name', '', 'placeholder="Website redesign"')}
 ${select('mode', 'Connection', modes, modes[0][0])}
 <div id="local" ${blank ? 'hidden' : ''}>${input('path', 'Absolute path to a Drupal root, theme or empty folder')}${button('browse', 'Choose folder', '', 'folder-open')}</div>
 <div id="ssh" hidden>${input('host', 'OpenSSH host alias')}${input('remote', 'Absolute project path', '', 'placeholder="/var/www/site"')}</div>
 <div class="row">${button('cancel', 'Cancel')}${button('open', blank ? 'Create project' : 'Open workspace', 'primary')}</div><p id="err" class="error"></p></div>`)
  bind('mode', (m) => {
    $('local').hidden = m !== 'local'
    $('ssh').hidden = m !== 'ssh'
  })
  on('browse', async () => {
    const result = await invoke('folder')
    if (result) $('path').value = result
  })
  on('open', async () => {
    const mode = $('mode').value,
      ssh = mode === 'ssh',
      root = ssh ? $('remote').value.trim() : $('path').value.trim(),
      host = ssh ? $('host').value.trim() : ''
    const name = $('projectName')?.value.trim()
    const err = $('err')
    if (mode === 'blank' && !name)
      return (err.textContent = 'Name your new project.')
    if (mode !== 'blank' && (!root || (ssh && !host)))
      return (err.textContent =
        'Choose a directory or enter an SSH host and path.')
    err.textContent = 'Reading project…'
    try {
      const result =
        mode === 'blank' ? null : await invoke('discover', { root, host })
      if (!$('modal').open || err !== $('err')) return
      let item =
        result &&
        db.projects.find((x) => x.root === result.root && x.host === host)
      if (attach && item && p !== item)
        return (err.textContent =
          'That directory belongs to a different project.')
      if (attach) {
        item = p
        Object.assign(item, { root: result.root, host })
      }
      if (!item) {
        item = {
          root: result?.root || '',
          host: result ? host : '',
          name: name || root.split(/[\\/]/).pop() || root,
          drafts: [],
        }
        db.projects.unshift(item)
      }
      await save()
      $('modal').close()
      p = item
      scan = result
      library()
    } catch (e) {
      err.textContent = describe(e)
    }
  })
}
async function refresh() {
  const current = p
  if (!p.root) {
    scan = null
    return
  }
  try {
    const result = await invoke('discover', { root: p.root, host: p.host })
    if (current === p) scan = result
  } catch (e) {
    if (current === p) scan = null
    toast(describe(e))
  }
}
async function openProject(x) {
  p = x
  scan = null
  await refresh()
  if (p === x) library()
}
function library() {
  if (!p) return projects()
  d = null
  view = 'Components'
  const all = [
    ...p.drafts.map((draft) => ({ draft, source: 'Draft' })),
    ...(scan?.themes || []).flatMap((t) =>
      t.components.map((c) => ({ draft: c, source: t.name, theme: t.path })),
    ),
  ]
  shell(
    'Components',
    `<div class="tabs"><button class="active">Components</button>${button('assets', 'Theme and fields')}</div>
 <section class="panel stack"><div class="row">${input('search', 'Component name', '', 'placeholder="Search components"')}${select('filter', 'Provider', [['', 'All providers'], ...Array.from(new Set(all.map((x) => x.source)), (s) => [s, s])], '')}</div>
 <div id="results"></div></section>`,
    button('new', 'Add component', 'primary', 'plus'),
  )
  on('assets', resources)
  function list() {
    const rows = all
      .map(({ draft: c, source }, i) => [c, source, i])
      .filter(
        ([c, s]) =>
          c.name.toLowerCase().includes($('search').value.toLowerCase()) &&
          (!$('filter').value || s === $('filter').value),
      )
    $('results').innerHTML = rows.length
      ? `<table><thead><tr><th>Component</th><th>Provider</th><th>Inputs</th><th>Operations</th></tr></thead><tbody>${rows.map(([c, s, i]) => `<tr><td><strong>${esc(c.name)}</strong></td><td>${esc(s)}</td><td>${fields(c).length}</td><td>${button('edit' + i, all[i].theme === undefined ? 'Edit' : 'Open as draft', 'outline')}</td></tr>`).join('')}</tbody></table>`
      : `<div class="empty"><h3>${all.length ? 'No matching components' : 'No components yet'}</h3><p>${!p.root || scan ? 'Add a component or import existing markup.' : 'Reconnect to see components on disk.'}</p></div>`
    rows.forEach(([, s, i]) =>
      on('edit' + i, () => {
        const { draft, theme } = all[i]
        if (theme === undefined) edit(draft)
        else addDraft({ ...draft, slug: draft.name + '-copy', theme })
      }),
    )
  }
  bind('search', list)
  bind('filter', list)
  list()
}
function resources() {
  view = 'Resources'
  const group = (title, items) =>
    `<section class="panel"><h2>${title}</h2>${items.length ? items.map((v) => `<p>${esc(v)}</p>`).join('') : '<p>None found</p>'}</section>`
  shell(
    'Project inventory',
    `<div class="stack">${group(
      'Themes',
      (scan?.themes || []).map(
        (t) =>
          t.name +
          ' · ' +
          (t.path || '.') +
          ' · ' +
          t.components.length +
          ' components',
      ),
    )}<div class="grid">${group('Drupal fields', scan?.fields || [])}${group('Design tokens', scan?.tokens || [])}</div></div>`,
    button('new', 'Add component', 'primary', 'plus'),
  )
}
async function inbox() {
  const proposals = await invoke('inbox', { root: p.root })
  modal(
    `<h2>MCP proposals</h2><p>Review an assistant’s proposal as a local draft before exporting.</p>${proposals.map((x, i) => button('proposal' + i, esc(x.name), 'outline')).join('') || '<p>No proposals yet. See Settings for setup.</p>'}${button('cancel', 'Close')}`,
  )
  proposals.forEach((x, i) =>
    on('proposal' + i, () => {
      $('modal').close()
      addDraft({
        name: x.name,
        slug: x.slug,
        twig: x.twig,
        css: x.css,
        yaml: x.yaml,
      })
    }),
  )
}
const providers = [
  ['offline', 'Offline templates'],
  ['ollama', 'Ollama'],
  ['compatible', 'Local OpenAI-compatible server'],
  ['openai', 'OpenAI'],
  ['anthropic', 'Anthropic'],
]
const providerLabel = () =>
  providers.find(([v]) => v === db.provider)?.[1] || 'Offline templates'
function settings() {
  view = 'Settings'
  shell(
    'Settings',
    `<section class="panel stack"><h2>Generation provider</h2>${select('provider', 'Provider', providers, db.provider)}
 ${input('model', 'Model ID', db.model)}${input('endpoint', 'Local endpoint (optional)', db.endpoint, 'placeholder="http://127.0.0.1:11434"')}
 <p>Cloud providers use OPENAI_API_KEY or ANTHROPIC_API_KEY. Figma uses FIGMA_TOKEN. Set them in your environment before starting CanvasDeck.</p>
 ${button('applySettings', 'Save settings', 'primary')}</section>
 <section class="panel"><h2>Connect a coding assistant</h2><p>Add this stdio server to your MCP client. Replace the executable with its absolute path.</p>
 <pre>${esc(JSON.stringify({ mcpServers: { canvasdeck: { command: 'canvasdeck-mcp', args: [p && !p.host ? p.root : 'ABSOLUTE_PROJECT_PATH'] } } }, null, 2))}</pre>
 <p>Assistants can list and read components and submit proposals to the local inbox. Review each proposal under Components.</p></section>`,
    '',
    '<h3>Data sharing</h3><p>Offline templates run locally. Model generation sends your brief and optional image to the selected provider. Revisions also include the open component source.</p>',
  )
  on('applySettings', async () => {
    for (const k of ['provider', 'endpoint', 'model']) db[k] = $(k).value.trim()
    await save()
    p ? library() : projects()
  })
}
function fields(c) {
  try {
    return parseFields(c.yaml)
  } catch {
    return []
  }
}
function addDraft(c) {
  const draft = {
    ...c,
    original: { yaml: c.yaml, twig: c.twig, css: c.css },
    values: { en: {}, ar: {} },
    id: crypto.randomUUID(),
  }
  p.drafts.unshift(draft)
  save()
  edit(draft)
}
const ai = (prompt, image = null) =>
  invoke('propose', {
    prompt,
    image,
    provider: db.provider,
    model: db.model || '',
    endpoint: db.endpoint || '',
  })
function create() {
  view = 'Create'
  const modes = ['Brief', 'SDC', 'HTML', 'Twig', 'Screenshot', 'Figma']
  const label = {
    Brief: 'Describe the component and its editable content',
    HTML: 'HTML with optional style block',
    Twig: 'Twig template',
    Screenshot: 'Instructions for the vision model',
    Figma: 'Figma selection URL or node JSON',
  }[source]
  shell(
    'Create component',
    `<div class="tabs">${modes.map((s) => button('mode' + s, s, source === s ? 'active' : '')).join('')}</div>
 <section class="panel stack">${input('name', 'Component name (optional)', '', 'placeholder="Event spotlight"')}
 ${source === 'SDC' ? input('sdc', 'Select a .component.yml, .twig and optional .css together', '', 'type="file" multiple accept=".yml,.twig,.css"') : area('brief', label, p.briefs?.[source] || '', 8, source === 'HTML' || source === 'Twig' ? 'code' : '')}
 ${source === 'Screenshot' ? input('image', 'Reference image', '', 'type="file" accept="image/png,image/jpeg,image/webp"') : ''}
 <div class="notice">${source === 'Brief' && (!db.provider || db.provider === 'offline') ? 'Offline templates recognize common patterns such as event, pricing, profile and hero. Try “Dark event card with date, location and a green button”.' : source === 'Figma' ? 'Imports text, basic fills and layout. URLs use the Figma API. Images and effects are omitted.' : source === 'Screenshot' ? 'Select a vision model in Settings. The image and instructions will be sent to that provider.' : source === 'Brief' ? 'This brief will be sent to ' + esc(providerLabel()) + '.' : 'Imported source stays local. Check any Drupal-specific filters in the original theme.'}</div>
 <div class="row">${button('generate', 'Create draft', 'primary', 'sparkles')}${button('back', 'Cancel')}</div><p class="error" id="problem"></p></section>`,
    '',
    `<h3>Generation</h3><p>${esc(providerLabel())}</p>${button('configure', 'Provider settings', 'outline')}<hr><h3>Draft workflow</h3><p>Review the inputs and preview. Export creates a new component and preserves existing files.</p>`,
  )
  modes.forEach((s) =>
    on('mode' + s, () => {
      source = s
      create()
    }),
  )
  on('back', library)
  on('configure', settings)
  bind('brief', (v) => {
    ;(p.briefs ??= {})[source] = v
    save()
  })
  on('generate', async () => {
    const current = p,
      kind = source,
      text = $('brief')?.value.trim() || '',
      name = $('name').value.trim()
    try {
      if (!text && !['Screenshot', 'SDC'].includes(kind))
        throw Error('Enter the source or brief first.')
      const offline = !db.provider || db.provider === 'offline'
      let c
      $('problem').textContent = 'Creating draft…'
      if (kind === 'SDC') {
        const files = Array.from($('sdc').files)
        const yaml = files.find((f) => f.name.endsWith('.component.yml'))
        const slug = yaml?.name.slice(0, -14),
          twig = files.find((f) => f.name === slug + '.twig'),
          css = files.find((f) => f.name === slug + '.css')
        if (!yaml || !twig || files.some((f) => f.size > 1048576))
          throw Error('Select matching YAML and Twig files up to 1 MB each.')
        const raw = await yaml.text()
        c = {
          name: parse(raw)?.name || slug,
          slug,
          yaml: raw,
          twig: await twig.text(),
          css: css ? await css.text() : '',
        }
      } else if (kind === 'Figma')
        c = fromFigma(
          text.startsWith('https://')
            ? await invoke('figma_node', { url: text })
            : text,
          name,
        )
      else if (['Twig', 'HTML'].includes(kind))
        c = importMarkup(text, kind, name || 'Imported component')
      else if (kind === 'Screenshot') {
        if (offline) throw Error('Choose a vision provider in Settings first.')
        const file = $('image').files[0]
        if (!file || file.size > 5e6) throw Error('Choose an image under 5 MB.')
        const image = await new Promise((resolve, reject) => {
          const r = new FileReader()
          r.onload = () => resolve(r.result)
          r.onerror = reject
          r.readAsDataURL(file)
        })
        c = await ai(
          text || 'Recreate this layout with editable fields.',
          image,
        )
      } else c = offline ? generate(text) : await ai(text)
      if (view !== 'Create' || p !== current || kind !== source) return
      if (name) {
        c.name = name
        c.slug =
          name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || c.slug
        const doc = parse(c.yaml)
        doc.name = name
        c.yaml = stringify(doc)
      }
      addDraft(c)
    } catch (e) {
      if ($('problem')) $('problem').textContent = describe(e)
    }
  })
}
function issues() {
  const errors = validate(d)
  if (!/^[a-z][a-z0-9_-]{0,79}$/.test(d.slug))
    errors.push('Use a lowercase machine name starting with a letter.')
  for (const f of fields(d))
    if (f.required && !String(d.values[locale][f.key] ?? f.value).trim())
      errors.push(f.title + ' is required.')
  return errors
}
function previewSource(component, values) {
  const twig = component.twig.replace(
    /{{\s*attributes\.addClass\(['"]([\w -]+)['"]\)\s*}}/g,
    'class="$1"',
  )
  return render({ ...component, twig }, values, locale)
}
function compare() {
  modal(`<div class="row"><h2>Compare versions</h2>${button('cancel', 'Close')}</div>
 <p>${locale === 'ar' ? 'Arabic' : 'English'} · ${width === 'auto' ? 'Fit to panel' : width + ' px'}</p>
 <div class="comparisons">${['Original', 'Draft'].map((label) => `<div><h3>${label}</h3><div class="viewport"><iframe title="${label}" id="compare${label}" sandbox=""></iframe></div></div>`).join('')}</div>`)
  const original = d.original || d
  for (const label of ['Original', 'Draft']) {
    const frame = $('compare' + label)
    frame.style.width = width === 'auto' ? '100%' : width + 'px'
    try {
      frame.srcdoc =
        label === 'Original'
          ? previewSource(original, {})
          : previewSource(d, d.values[locale])
    } catch (e) {
      frame.replaceWith(document.createTextNode(describe(e)))
    }
  }
}
function repaint() {
  const errors = issues()
  try {
    $('preview').srcdoc = previewSource(d, d.values[locale])
  } catch (e) {
    $('preview').srcdoc = ''
    errors.push(describe(e))
  }
  $('preview').style.width = width === 'auto' ? '100%' : width + 'px'
  $('checks').innerHTML = errors.length
    ? errors.map((e) => `<p class="error">${esc(e)}</p>`).join('')
    : '<span class="badge">Local checks passed</span>'
  $('export').disabled = errors.length > 0
}
function edit(c, section = 'Inputs') {
  d = c
  view = 'Edit'
  tab = section
  d.original ??= { yaml: d.yaml, twig: d.twig, css: d.css }
  const props = fields(d)
  const value = (f) => d.values[locale][f.key] ?? f.value
  const sidebar = `<h3>Component settings</h3><div class="stack">${input('slug', 'Machine name', d.slug)}
 <div id="checks"></div><small>Local schema and Twig checks. Confirm discovery in Drupal after export.</small></div>
 <hr><h3>${icon('sparkles')} Assistant</h3><p>${esc(providerLabel())}</p>
 ${db.provider && db.provider !== 'offline' ? area('instruction', 'Request a revision', '', 4) + '<small>Sends this draft’s source and request to your provider. Creates a separate draft.</small>' + button('revise', 'Suggest changes', 'outline') : button('configure', 'Choose an AI provider', 'outline')}
 <hr>${button('duplicate', 'Duplicate draft')}${!p.host && d.theme !== undefined ? button('siteCheck', 'Check installed component', 'outline') : ''}`
  let controls = ''
  if (tab === 'Inputs')
    controls = `<div class="grid">${props
      .map((f, i) => {
        const val = value(f),
          title = esc(f.title) + (f.required ? ' *' : '')
        if (f.type === 'boolean')
          return select(
            'field' + i,
            title,
            [
              ['true', 'True'],
              ['false', 'False'],
            ],
            String(val),
          )
        return input(
          'field' + i,
          title,
          typeof val === 'object' ? JSON.stringify(val) : val,
          'dir="auto"' +
            (['integer', 'number'].includes(f.type) ? ' type="number"' : ''),
        )
      })
      .join(
        '',
      )}</div><div class="row">${button('addField', 'Add text field', 'outline', 'plus')}${button('defaults', 'Reset values')}${button('examples', 'Use values as examples')}</div>`
  else if (tab === 'Design')
    controls = `<div class="grid">${input('bg', 'Background', d.style?.bg || '#ffffff', 'type="color"')}${input('fg', 'Text', d.style?.fg || '#172033', 'type="color"')}${input('radius', 'Corner radius (px)', d.style?.radius ?? 12, 'type="range" min="0" max="60"')}${input('space', 'Padding (px)', d.style?.space ?? 24, 'type="range" min="0" max="90"')}</div><p>Changes apply to the outer element and are written into the CSS.</p>`
  else controls = area('code', tab, d[tab.toLowerCase()], 12, 'code')
  shell(
    d.name,
    `<div class="tabs">${['Inputs', 'Design', 'YAML', 'Twig', 'CSS'].map((s) => button('tab' + s, s, tab === s ? 'active' : '')).join('')}</div>
 <section class="panel stack"><div class="row"><h2>Preview</h2>${button('compare', 'Compare', 'outline')}${select(
   'lang',
   'Language',
   [
     ['en', 'English'],
     ['ar', 'العربية'],
   ],
   locale,
 )}${select(
   'width',
   'Viewport',
   ['auto', '320', '390', '768', '1440'].map((v) => [
     v,
     v === 'auto' ? 'Fit' : v + ' px',
   ]),
   width,
 )}</div>
 <div class="viewport"><iframe sandbox="" id="preview" title="Component preview"></iframe></div>${controls}</section>`,
    button('back', 'Components', '', 'arrow-left') +
      button('export', 'Export component', 'primary', 'download'),
    sidebar,
  )
  on('back', library)
  on('configure', settings)
  on('export', exportDialog)
  on('compare', compare)
  on('siteCheck', () => {
    const slug = d.installed || d.name
    modal(
      `<div class="stack"><h2>Check Canvas discovery</h2><p>Run Drush config:get in this trusted development project? This starts the project’s local PHP, DDEV or Docksal tooling. Only continue if you trust its code.</p><p class="path">${esc(p.root)} · ${esc(slug)}</p><p>Checks the installed version. Draft edits are excluded.</p><div id="report" role="status"></div><div>${button('cancel', 'Close')}${button('checkNow', 'Run Drush', 'primary')}</div></div>`,
    )
    on('checkNow', async () => {
      const report = $('report')
      report.textContent = 'Checking…'
      try {
        report.textContent = (await invoke('canvas_status', {
          root: p.root,
          theme: d.theme,
          slug,
        }))
          ? 'Enabled in Drupal Canvas'
          : 'Disabled in Drupal Canvas'
      } catch (e) {
        report.textContent = describe(e)
      }
    })
  })
  on('duplicate', () => {
    const copy = structuredClone(d)
    copy.slug += '-copy'
    copy.name += ' copy'
    copy.id = crypto.randomUUID()
    p.drafts.unshift(copy)
    save()
    edit(copy)
  })
  on('revise', async () => {
    const old = d
    if (!$('instruction').value.trim()) throw Error('Describe your change.')
    const next = await ai(
      $('instruction').value +
        '\nSource:\n' +
        JSON.stringify({ yaml: d.yaml, twig: d.twig, css: d.css }),
    )
    if (old === d && view === 'Edit') addDraft(next)
  })
  for (const s of ['Inputs', 'Design', 'YAML', 'Twig', 'CSS'])
    on('tab' + s, () => edit(d, s))
  bind('lang', (v) => {
    locale = v
    edit(d, tab)
  })
  bind('width', (v) => {
    width = v
    repaint()
  })
  const changed = () => {
    save()
    repaint()
  }
  bind('slug', (v) => {
    d.slug = v
    changed()
  })
  bind('code', (v) => {
    d[tab.toLowerCase()] = v
    changed()
  })
  props.forEach((f, i) =>
    bind('field' + i, (v) => {
      const val =
        f.type === 'boolean'
          ? v === 'true'
          : ['integer', 'number'].includes(f.type)
            ? Number(v)
            : typeof f.value === 'object'
              ? JSON.parse(v)
              : v
      d.values[locale][f.key] = val
      changed()
    }),
  )
  on('defaults', () => {
    d.values[locale] = {}
    save()
    edit(d)
  })
  on('examples', () => {
    const doc = parse(d.yaml)
    for (const f of props) doc.props.properties[f.key].examples = [value(f)]
    d.yaml = stringify(doc)
    save()
    repaint()
    toast('Updated YAML examples')
  })
  on('addField', () => {
    modal(
      `<div class="stack"><h2>Add text field</h2>${input('key', 'Field key', '', 'placeholder="subtitle"')}${input('example', 'Example text')}<div>${button('cancel', 'Cancel')}${button('insert', 'Add field', 'primary')}</div><p class="error" id="err"></p></div>`,
    )
    on('insert', () => {
      const k = $('key').value.trim(),
        doc = parse(d.yaml)
      if (!/^[a-z][a-z0-9_]*$/.test(k) || k in doc.props.properties)
        return ($('err').textContent = 'Use a unique lowercase field key.')
      doc.props.properties[k] = {
        title: k.replaceAll('_', ' '),
        type: 'string',
        examples: [$('example').value],
      }
      d.yaml = stringify(doc)
      const tag = '<p>{{ ' + k + ' }}</p>'
      d.twig = /<\/[^>]+>\s*$/.test(d.twig)
        ? d.twig.replace(/<\/[^>]+>\s*$/, tag + '\n$&')
        : d.twig + tag
      $('modal').close()
      save()
      edit(d)
    })
  })
  for (const k of ['bg', 'fg', 'radius', 'space'])
    bind(k, (v) => {
      const match = d.twig.match(/<[\w-]+[^>]*\bclass=["']([a-zA-Z_][\w-]*)/)
      if (!match) {
        d.twig = '<div class="deck-' + d.id + '">' + d.twig + '</div>'
      }
      const selector = '.' + (match?.[1] || 'deck-' + d.id)
      const style = (d.style ??= {})
      style[k] = v
      const rules = Object.entries(style)
        .map(
          ([key, val]) =>
            ({
              bg: 'background',
              fg: 'color',
              radius: 'border-radius',
              space: 'padding',
            })[key] +
            ':' +
            val +
            (['space', 'radius'].includes(key) ? 'px' : ''),
        )
        .join(';')
      d.css =
        d.css.replace(/\n\/\* CanvasDeck styles \*\/[^}]*}/g, '') +
        '\n/* CanvasDeck styles */\n' +
        selector +
        ' { ' +
        rules +
        ' }'
      changed()
    })
  repaint()
}
function exportDialog() {
  const themes = p.host ? [] : scan?.themes || []
  modal(`<div class="stack"><h2>Export component</h2>${select('target', 'Destination', [...themes.map((t) => [t.path, t.name + ' · ' + (t.path || '.')]), ...(!p.host && !themes.length && scan ? [['', 'Project folder']] : []), ['@', 'Choose another local folder']], d.theme)}
 <p class="path">components/${esc(d.slug)}/</p><p>Creates .component.yml, .twig and .css files. Existing components are never overwritten. Review any imported code before installation.</p>
 <p>Preview values stay in the project. Use “Use values as examples” to include them in YAML.</p>
 <div class="row">${button('cancel', 'Cancel')}${button('write', 'Write new files', 'primary')}</div><p id="err" class="error"></p></div>`)
  on('write', async () => {
    try {
      const choice = $('target').value,
        root = choice === '@' ? await invoke('folder') : p.root
      if (!root) return
      const result = await invoke('install', {
        root,
        theme: choice === '@' ? '' : choice,
        slug: d.slug,
        yaml: d.yaml,
        twig: d.twig,
        css: d.css,
      })
      $('modal').close()
      toast('Created ' + result)
      if (!p.host && root === p.root) {
        delete d.path
        d.installed = d.slug
        d.theme = choice === '@' ? '' : choice
        await save()
        await refresh()
        edit(d, tab)
      }
    } catch (e) {
      $('err').textContent = describe(e)
    }
  })
}
async function start() {
  try {
    db = await invoke('load')
    projects()
  } catch (e) {
    $('app').textContent =
      'Could not load the desktop workspace. ' + describe(e)
  }
}
start()
