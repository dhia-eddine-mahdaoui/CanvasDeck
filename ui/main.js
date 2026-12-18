import { readBundle, bindImport, importPanel } from './import.js'
import { pageStudio } from './pages.js'
import { readinessView, bindReadiness, applyFixes } from './readiness.js'
import { applyView, bindApply } from './apply.js'
import {
  portability,
  rewriteTheme,
  renameComponent,
  transferView,
  bindTransfer,
} from './transfer.js'
import { stateCases, statesView, bindStates } from './states.js'
import {
  createIcons,
  House,
  Server,
  Folder,
  Plug,
  CalendarDays,
  PanelsTopLeft,
  BadgeDollarSign,
  Quote,
  CodeXml,
  Copy,
  ArrowUp,
  File,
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
  Upload,
  Sparkles,
  Monitor,
  Boxes,
  Inbox,
  Pencil,
  Search,
  ArrowRight,
  ShieldCheck,
  LayoutGrid,
} from 'lucide'
import { parse, stringify } from 'yaml'
import {
  generate,
  fromFigma,
  importMarkup,
  validate,
  render,
  projectCss,
  parseFields,
} from './engine.js'

const icons = {
  House,
  Server,
  Folder,
  Plug,
  CalendarDays,
  PanelsTopLeft,
  BadgeDollarSign,
  Quote,
  CodeXml,
  Copy,
  ArrowUp,
  File,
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
  Upload,
  Sparkles,
  Monitor,
  Boxes,
  Inbox,
  Pencil,
  Search,
  ArrowRight,
  ShieldCheck,
  LayoutGrid,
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
function rail() {
  const nav = (id, ico, label, active = false) =>
    `<button id="${id}" class="${active ? 'active' : ''}" title="${label}" aria-label="${label}" ${active ? 'aria-current="page"' : ''}>${icon(ico)}<span>${label}</span></button>`
  const recent = db.projects
    .slice(0, 5)
    .map((x, i) =>
      nav('recent' + i, x.host ? 'server' : 'folder', esc(x.name), x === p),
    )
    .join('')
  return `<nav class="rail" aria-label="Main">
 <div class="brand"><button id="home" title="CanvasDeck home" aria-label="CanvasDeck home"><b class="mark"><i></i></b><span>CanvasDeck</span></button></div>
 ${nav('toggle', 'panel-left', 'Collapse sidebar')}
 <small>Workspace</small>
 ${nav('projects', 'house', 'Home', view === 'Projects')}
 ${nav('railAdd', 'folder-plus', 'New project')}
 ${p?.root ? nav('checks', 'shield-check', 'Canvas readiness', view === 'Readiness') : ''}
 ${p ? nav('library', 'blocks', 'Components', ['Components', 'Edit', 'Create'].includes(view)) + nav('pages', 'panels-top-left', 'Canvas pages', view === 'Pages') + nav('resources', 'layers', 'Theme and fields', view === 'Resources') + nav('railCreate', 'plus', 'Add component') : ''}
 <small>Connections</small>
 ${nav('railLocal', 'folder-open', 'Open folder')}
 ${nav('railSSH', 'server', 'Browse SSH')}
 ${nav('railMcp', 'plug', 'MCP setup')}
 ${p?.root ? nav('railInbox', 'inbox', 'Proposals') : ''}
 ${recent ? '<div class="recentLinks"><small>Recent projects</small>' + recent + '</div>' : ''}
 <div class="spacer"></div>
 ${nav('settings', 'settings', 'Settings', view === 'Settings')}</nav>`
}
function setRail() {
  const open = db.expanded !== false
  $('app').classList.toggle('expanded', open)
  $('toggle').setAttribute('aria-expanded', String(open))
  const label = open ? 'Collapse sidebar' : 'Expand sidebar'
  $('toggle').title = label + ' (Ctrl+B)'
  $('toggle').setAttribute('aria-label', label)
  $('toggle').querySelector('span').textContent = label
}
function wireRail() {
  setRail()
  on('toggle', () => {
    db.expanded = db.expanded === false
    setRail()
    save()
  })
  on('railAdd', () => connect(false))
  on('railLocal', () => connect(true))
  on('railSSH', () => connect(true, false, true))
  on('railMcp', mcp)
  on('railInbox', inbox)
  on('railCreate', () => create())
  const openPages = () => {
    const draft = view === 'Edit' ? d : null
    view = 'Pages'
    pageStudio({
      project: p,
      scan,
      activeTheme,
      save,
      shell,
      modal,
      invoke,
      esc,
      button,
      select,
      on,
      bind,
      toast,
      icon,
      $,
      draft,
    })
  }
  on('pages', openPages)
  on('tryPage', openPages)
  db.projects
    .slice(0, 5)
    .forEach((x, i) => on('recent' + i, () => openProject(x)))
}
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 'b' && !$('modal').open) {
    e.preventDefault()
    $('toggle')?.click()
  }
})
function shell(title, body, actions = '', side = '') {
  const home = view === 'Projects'
  $('app').classList.toggle('dashboard', home)
  $('app').innerHTML =
    rail() +
    `<main>${home ? '' : `<div class="crumb">CanvasDeck ${p ? ' / ' + esc(p.name) : ''}<span id="status">${revision ? 'Saved locally' : ''}</span></div>`}
 <div class="heading"><h1>${esc(title)}</h1>${actions}</div>${body}</main>
 ${home ? '' : `<aside>${side || projectInfo()}</aside>`}`
  createIcons({ icons })
  wireRail()
  on('home', projects)
  on('projects', projects)
  on('settings', settings)
  on('library', library)
  on('checks', readiness)
  on('resources', resources)
  on('importProject', () => {
    source = 'SDC'
    create()
  })
  on('new', () => {
    source = 'Brief'
    create()
  })
  on('refresh', async () => {
    await refresh()
    library()
  })
  on('inbox', inbox)
  on('attach', () => connect(true, true))
}
const counted = (list, noun) =>
  `${list?.length ?? '–'} ${noun}${list?.length === 1 ? '' : 's'}`
function projectInfo() {
  if (!p)
    return `<h3>Workspace</h3><p>Open a Drupal directory or start with an empty folder. CanvasDeck keeps your drafts on this computer.</p><hr><h3>Connections</h3><p>Local directory, DDEV and Docksal</p><p>SSH · read only</p><hr><p>Provider keys stay in your environment.</p>`
  if (!p.root)
    return `<h3>${esc(p.name)}</h3><p>Drafts are saved on this computer. Connect a development project to discover themes and install components.</p>${button('attach', 'Connect project', 'outline', 'folder-open')}<hr><h3>Assistant</h3><p>${esc(providerLabel())}</p>`
  return `<h3>${esc(p.name)}</h3><p class="path">${esc((p.host ? p.host + ':' : '') + p.root)}</p>
 <div class="badge">${esc(scan?.environment || 'Disconnected')}</div>
 <hr><h3>Project inventory</h3><p>${counted(scan?.themes, 'theme')}</p><p>${counted(scan?.fields, 'field')}</p><p>${counted(scan?.tokens, 'design token')}</p>
 ${button('refresh', 'Refresh inventory', 'outline', 'refresh-cw')}<hr>
 <h3>Assistant</h3><p>${esc(providerLabel())}</p>${button('inbox', 'MCP proposals', '', 'inbox')}`
}
function projects() {
  p = d = scan = null
  view = 'Projects'
  const action = (id, ico, title, desc) =>
    `<button class="actionTile" id="${id}"><b>${icon(ico)}</b><span><strong>${title}</strong><small>${desc}</small></span>${icon('chevron-right')}</button>`
  const draftCount = db.projects.reduce((n, x) => n + x.drafts.length, 0)
  const list = db.projects
    .map(
      (x, i) =>
        `<button id="open${i}" class="projectRow"><b>${icon(x.host ? 'server' : 'folder-open')}</b><span><strong>${esc(x.name)}</strong><small>${esc((x.host ? x.host + ':' : '') + (x.root || 'Local drafts'))}</small></span><em>${x.drafts.length} draft${x.drafts.length === 1 ? '' : 's'}</em>${icon('chevron-right')}</button>`,
    )
    .join('')
  const recent = list
    ? `<section class="recents"><div class="row"><h2>Recent projects</h2><input type="search" id="filterProjects" placeholder="Find a project" aria-label="Find a project"></div><div class="projectList">${list}<p id="noMatch" hidden>No matching projects</p></div></section>`
    : ''
  shell(
    'Workspace',
    `
 <div class="hero"><div class="heroCopy"><div class="kicker">${icon('shield-check')} Canvas readiness for Drupal SDC</div>
 <h2>${list ? 'Continue with ' + esc(db.projects[0].name) : 'Find out why Canvas hides your components'}</h2>
 <p>${list ? db.projects.length + ' project' + (db.projects.length === 1 ? '' : 's') + ' and ' + draftCount + ' saved draft' + (draftCount === 1 ? '' : 's') + '. Check again after every change to your theme.' : 'Open a Drupal project or theme. CanvasDeck checks every component against the rules Canvas applies, renders each one in every state, and fixes what it can in a local draft.'}</p>
 <div class="row">${button('start', list ? 'Check project' : 'Open Drupal project', 'primary', list ? 'arrow-right' : 'folder-open')}${button('import', 'Check one component', 'outline', 'file-code')}</div></div></div>
 <div class="quick">${action('connect', 'folder-open', 'Open Drupal project', 'Local, DDEV or Docksal')}${action('remoteStart', 'server', 'Browse SSH', 'Explore a remote site')}${action('mcpStart', 'plug', 'Connect MCP', 'Set up a coding assistant')}</div>
 ${recent}`,
    button('add', 'New project', 'primary', 'plus'),
  )
  on('add', () => connect(false))
  on('start', () => (list ? openProject(db.projects[0]) : connect(true)))
  on('import', () => startDraft('SDC'))
  on('connect', () => connect(true))
  on('remoteStart', () => connect(true, false, true))
  on('mcpStart', mcp)
  bind('filterProjects', (v) => {
    let visible = 0
    db.projects.forEach((x, i) => {
      const match = [x.name, x.root, x.host]
        .join(' ')
        .toLowerCase()
        .includes(v.toLowerCase())
      $('open' + i).hidden = !match
      if (match) visible++
    })
    $('noMatch').hidden = visible > 0
  })
  db.projects.forEach((x, i) => on('open' + i, () => openProject(x)))
}
async function startDraft(kind, name, prompt) {
  let item = db.projects.find((x) => x.scratch && !x.root)
  if (!item) {
    item = { scratch: true, name: 'My drafts', host: '', root: '', drafts: [] }
    db.projects.unshift(item)
    await save()
  }
  db.projects = [item, ...db.projects.filter((x) => x !== item)]
  p = item
  scan = null
  source = kind
  if (!prompt) {
    await save()
    return create()
  }
  const c = generate(prompt)
  c.name = name
  const doc = parse(c.yaml)
  doc.name = name
  c.yaml = stringify(doc)
  addDraft(c)
}
function mcp() {
  const available = db.projects.filter((x) => x.root)
  const start = available.includes(p) ? p : available[0]
  // A shared project is a local folder or an SSH host and path.
  let root = start?.root || '',
    host = start?.host || ''
  const key = (x) => (x.host ? x.host + ':' : '') + x.root
  modal(`<div class="stack"><h2>Connect a coding assistant</h2>
 <p>Share a project with your MCP client. It can list and read components and submit new ones for your review under Proposals. It never changes theme files.</p>
 <div class="row">${select('share', 'Project', [['', 'Choose another folder…'], ...available.map((x) => [key(x), x.name + (x.host ? ' · ' + x.host : '')])], start ? key(start) : '')}${button('pickShare', 'Browse', 'outline', 'folder-open')}</div>
 <small id="sharedPath" class="path"></small>
 ${select(
   'client',
   'Client configuration',
   [
     ['generic', 'Claude Desktop, Cursor · MCP JSON'],
     ['claude', 'Claude Code · PowerShell'],
     ['vscode', 'VS Code · mcp.json'],
   ],
   'generic',
 )}
 <div id="verified" role="status"></div>
 <div id="instructions" hidden><label>Server configuration<textarea rows="7" readonly id="config"></textarea></label>
 <p>Paste the JSON into the client’s MCP settings next to any servers you already have, or run the Claude Code command in PowerShell. Then restart the client.</p>
 <div class="row">${button('copyConfig', 'Copy configuration', 'outline', 'copy')}${button('saveConfig', 'Save JSON', 'outline', 'download')}</div></div>
 <div class="row">${button('cancel', 'Close')}${button('testMcp', 'Test connection', 'primary', 'plug')}</div></div>`)
  const report = $('verified')
  let checked,
    generation = 0
  function reset() {
    generation++
    $('instructions').hidden = true
    report.textContent = ''
    checked = null
    $('sharedPath').textContent = root
      ? (host ? host + ':' : '') + root
      : 'Select a Drupal project or theme directory to start.'
    $('testMcp').disabled = !root
  }
  function config() {
    if (!checked) return
    const spec = { command: checked.command, args: checked.args }
    const quote = (v) => "'" + v.replaceAll("'", "''") + "'"
    $('config').value =
      $('client').value === 'claude'
        ? 'claude mcp add --scope user canvasdeck -- ' +
          [spec.command, ...spec.args].map(quote).join(' ')
        : JSON.stringify(
            $('client').value === 'vscode'
              ? { servers: { canvasdeck: { type: 'stdio', ...spec } } }
              : { mcpServers: { canvasdeck: spec } },
            null,
            2,
          )
    $('saveConfig').hidden = $('client').value === 'claude'
  }
  reset()
  bind('share', (v) => {
    const x = available.find((x) => key(x) === v)
    root = x?.root || ''
    host = x?.host || ''
    reset()
  })
  on('pickShare', async () => {
    const dir = await invoke('folder')
    if (!dir || !report.isConnected) return
    root = dir
    host = ''
    $('share').value = ''
    reset()
  })
  bind('client', config)
  on('testMcp', async () => {
    reset()
    const ticket = generation
    $('testMcp').disabled = true
    report.textContent = host
      ? 'Starting the MCP server and scanning ' + host + '…'
      : 'Starting the local MCP server…'
    try {
      const result = await invoke('mcp_check', { root, host })
      if (ticket !== generation || !report.isConnected) return
      checked = result
      report.innerHTML = `<div class="notice">Server verified · ${result.tools.length} tools · ${result.count} component${result.count === 1 ? '' : 's'}</div>`
      $('instructions').hidden = false
      config()
    } catch (e) {
      if (ticket === generation) report.textContent = describe(e)
    }
  })
  on('copyConfig', async () => {
    const text = $('config')
    text.select()
    try {
      await navigator.clipboard.writeText(text.value)
      report.textContent =
        'Copied. Paste the configuration into your MCP client.'
    } catch {
      report.textContent = 'Press Ctrl+C to copy the selected configuration.'
    }
  })
  on('saveConfig', async () => {
    try {
      if (await invoke('save_mcp_config', { content: $('config').value }))
        report.textContent = 'Saved configuration. Load it in your MCP client.'
    } catch (e) {
      report.textContent = describe(e)
    }
  })
}
function remoteBrowser() {
  const err = $('err'),
    host = $('host'),
    remote = $('remote'),
    panel = $('browser')
  let serial = 0
  const current = () =>
    err.isConnected && $('modal').open && $('mode').value === 'ssh'
  function clear() {
    serial++
    $('open').disabled = false
    panel.innerHTML = ''
    remote.value = ''
    err.textContent = ''
  }
  bind('host', clear)
  host.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      $('browseSSH').click()
    }
  })
  remote.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      $('goPath').click()
    }
  })
  on('hosts', async () => {
    try {
      const aliases = [
        ...new Set([
          ...db.projects.map((x) => x.host).filter(Boolean),
          ...(await invoke('ssh_hosts')),
        ]),
      ]
      if (!current()) return
      $('aliases').innerHTML =
        aliases
          .map((alias, i) => button('alias' + i, esc(alias), 'outline'))
          .join('') ||
        '<small>No named hosts in ~/.ssh/config. Enter a known host above.</small>'
      aliases.forEach((alias, i) =>
        on('alias' + i, () => {
          clear()
          host.value = alias
          return browse('')
        }),
      )
    } catch (e) {
      err.textContent = describe(e)
    }
  })
  async function browse(path) {
    const address = host.value.trim()
    if (!address) {
      host.focus()
      err.textContent = 'Enter a known SSH host or choose a saved host.'
      return
    }
    const id = ++serial
    err.textContent = ''
    panel.setAttribute('aria-busy', 'true')
    $('open').disabled = true
    panel.innerHTML = '<div class="notice">Reading remote directory…</div>'
    try {
      const data = await invoke('ssh_browse', { host: address, path })
      if (!current() || id !== serial) return
      remote.value = data.path === '/' ? '' : data.path
      const crumbs = data.path.split('/').filter(Boolean)
      const entries = data.entries
      panel.innerHTML = `<div class="bread">${button('rootDir', '/', '')}${crumbs.map((c, i) => button('crumb' + i, esc(c))).join('')}${button('upDir', 'Up', '', 'arrow-up')}</div>
   <input id="findDir" type="search" placeholder="Filter files and folders" aria-label="Filter files and folders">
   <div class="files">${entries.map((x, i) => (x.directory ? `<button id="dir${i}">${icon('folder')}${esc(x.name)}${x.drupal ? '<span class="badge">Drupal</span>' : ''}${icon('chevron-right')}</button>` : `<div id="dir${i}">${icon('file')}${esc(x.name)}</div>`)).join('')}<p id="noFiles" ${entries.length ? 'hidden' : ''}>No visible files or folders.</p></div>
   <small class="path">${remote.value ? 'Selected folder · ' + esc(remote.value) : 'Open a project folder below the root.'}</small>`
      createIcons({ icons })
      on('rootDir', () => browse('/'))
      $('upDir').disabled = data.path === '/'
      on('upDir', () => browse(data.parent))
      crumbs.forEach((c, i) =>
        on('crumb' + i, () => browse('/' + crumbs.slice(0, i + 1).join('/'))),
      )
      entries.forEach((x, i) => {
        if (x.directory) on('dir' + i, () => browse(x.path))
      })
      bind('findDir', (q) => {
        let n = 0
        entries.forEach((x, i) => {
          const match = x.name.toLowerCase().includes(q.toLowerCase())
          $('dir' + i).hidden = !match
          if (match) n++
        })
        $('noFiles').hidden = !!n
      })
    } catch (e) {
      if (id === serial && current()) {
        err.textContent = describe(e)
        panel.innerHTML = ''
        remote.value = ''
      }
    } finally {
      if (id === serial && current()) {
        panel.removeAttribute('aria-busy')
        $('open').disabled = false
      }
    }
  }
  on('browseSSH', () => browse(''))
  on('goPath', () => browse(remote.value.trim()))
  return () => {
    clear()
    $('open').disabled = false
  }
}
function connect(existing, attach = false, sshFirst = false) {
  const blank = !existing && !attach
  const modes = [
    ['local', 'Local directory · DDEV or Docksal'],
    ['ssh', 'SSH · read only'],
  ]
  if (blank) modes.unshift(['blank', 'Start without a directory'])
  modal(`<h2>${attach ? 'Connect project' : existing ? 'Open Drupal project' : 'New project'}</h2><div class="stack">
 ${attach ? '' : input('projectName', 'Project name', '', 'placeholder="Website redesign"')}
 ${select('mode', 'Connection', modes, sshFirst ? 'ssh' : modes[0][0])}
 <div id="local" ${blank || sshFirst ? 'hidden' : ''}>${input('path', 'Absolute path to a Drupal root, theme or empty folder')}${button('browse', 'Choose folder', '', 'folder-open')}</div>
 <div id="ssh" ${sshFirst ? '' : 'hidden'}><div class="row">${input('host', 'Host, alias or user@host:port', '', 'placeholder="deploy@example.org:2222"')}${button('hosts', 'Saved hosts', 'outline', 'server')}</div>
 <div class="row" id="aliases"></div>
 <div class="row">${button('browseSSH', 'Browse home', 'primary', 'folder-open')}<small>Edits components on the server · trusted hosts with key access and Python 3</small></div>
 <div id="browser"></div>
 <details><summary>Enter a path manually</summary><div class="row">${input('remote', 'Absolute project path', '', 'placeholder="/var/www/site"')}${button('goPath', 'Go', 'outline')}</div></details></div>
 <p id="err" role="status" class="error"></p><div class="row">${button('cancel', 'Cancel')}${button('open', sshFirst ? 'Open this folder' : blank ? 'Create project' : 'Open workspace', 'primary')}</div></div>`)
  const clear = remoteBrowser()
  bind('mode', (m) => {
    clear()
    $('local').hidden = m !== 'local'
    $('ssh').hidden = m !== 'ssh'
    $('open').textContent =
      m === 'ssh'
        ? 'Open this folder'
        : blank
          ? 'Create project'
          : 'Open workspace'
  })
  on('browse', async () => {
    const result = await invoke('folder')
    if (result && $('path')) $('path').value = result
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
      if (item && !attach)
        db.projects = [item, ...db.projects.filter((x) => x !== item)]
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
      p.root ? readiness() : library()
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
  db.projects = [x, ...db.projects.filter((item) => item !== x)]
  save()
  p = x
  scan = null
  await refresh()
  if (p === x) (p.root ? readiness() : library())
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
 <section class="panel stack">${scan?.incomplete ? '<p class="notice error">Some project files could not be read. Check file sizes and permissions.</p>' : ''}<div class="row">${themeChoice()}${input('search', 'Component name', '', 'placeholder="Search components"')}${select('filter', 'Provider', [['', 'All providers'], ...Array.from(new Set(all.map((x) => x.source)), (s) => [s, s])], '')}</div>
 <div id="results"></div></section>`,
    button('tryPage', 'Canvas pages', 'outline', 'panels-top-left') +
      button('importProject', 'Import component', 'outline', 'file-code') +
      button('new', 'Add component', 'primary', 'plus'),
  )
  wireTheme()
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
      ? `<table><thead><tr><th>Component</th><th>Provider</th><th>Inputs</th><th>Operations</th></tr></thead><tbody>${rows.map(([c, s, i]) => `<tr><td><strong>${esc(c.name)}</strong></td><td>${esc(s)}</td><td>${fields(c).length}</td><td>${button('edit' + i, all[i].theme === undefined ? 'Edit' : 'Open as draft', 'outline')}${button('copy' + i, 'Copy to…', 'link')}</td></tr>`).join('')}</tbody></table>`
      : `<div class="empty"><h3>${all.length ? 'No matching components' : 'No components yet'}</h3><p>${!p.root || scan ? 'Add a component or import existing markup.' : 'Reconnect to see components on disk.'}</p></div>`
    rows.forEach(([, , i]) =>
      on('copy' + i, () =>
        transferDialog({ ...all[i].draft, theme: all[i].theme ?? all[i].draft.theme }),
      ),
    )
    rows.forEach(([, s, i]) =>
      on('edit' + i, () => {
        const { draft, theme } = all[i]
        if (theme === undefined) edit(draft)
        else
          addDraft({
            ...draft,
            slug: draft.name + '-copy',
            theme,
            ...(p.host ? { server: draft.path, verifiedSource: true } : {}),
          })
      }),
    )
  }
  bind('search', list)
  bind('filter', list)
  list()
}
// Readiness: the project home. Rust checks every scanned component against
// the rules Canvas applies, and each fix opens a local draft to review.
let report = null,
  checkedAt = null,
  stopStates = null
function scanned(entry) {
  for (const t of scan?.themes || [])
    for (const c of t.components)
      if (c.name === entry.name && c.path === entry.path) return [c, t]
  return []
}
function openScanned(entry, yaml) {
  const [c, t] = scanned(entry)
  if (!c) return toast('Check again: this component is no longer in the scan.')
  addDraft({
    ...c,
    ...(yaml ? { yaml } : {}),
    slug: c.name,
    theme: t.path,
    ...(p.host ? { server: c.path, verifiedSource: !yaml } : {}),
  })
}
async function readiness(recheck = false) {
  if (!p?.root) return library()
  view = 'Readiness'
  const current = p
  if (recheck || !scan) await refresh()
  if (current !== p) return
  try {
    report = scan ? await invoke('readiness', { scan }) : null
    checkedAt = new Date()
    // Keep the last different report so the view can say what changed.
    const history = (p.reports ??= {})
    if (report && JSON.stringify(report) !== JSON.stringify(history.current)) {
      if (history.current) {
        history.previous = history.current
        history.previousAt = history.currentAt
      }
      history.current = report
      history.currentAt = checkedAt.toISOString()
      save()
    }
  } catch (e) {
    report = null
    toast(describe(e))
  }
  if (current !== p || view !== 'Readiness') return
  shell(
    'Canvas readiness',
    report
      ? `<section class="panel">${scan?.incomplete ? '<p class="notice error">Some project files could not be read, so some components may be missing from this report.</p>' : ''}<div id="readiness">${readinessView(report, { project: p, checkedAt, previous: p.reports?.previous, previousAt: p.reports?.previousAt, canWatch: !p.host, watching: !!watcher })}</div></section>`
      : `<div class="empty"><h3>Cannot read this project</h3><p>Check the folder or SSH connection, then check again.</p>${button('retryCheck', 'Check again', 'outline', 'refresh-cw')}</div>`,
    button('library2', 'Components', 'outline', 'blocks'),
  )
  on('library2', library)
  on('retryCheck', () => readiness(true))
  if (!report) return
  bindReadiness($('readiness'), report, {
    onFix(entry, fixes) {
      const [c] = scanned(entry)
      if (!c) return toast('Check again: this component is no longer in the scan.')
      try {
        openScanned(entry, applyFixes(c.yaml, fixes))
        toast('Fixed in a local draft. Review it, then export.')
      } catch (e) {
        toast(describe(e))
      }
    },
    onOpen: (entry) => openScanned(entry),
    onStates(entry) {
      const [c, t] = scanned(entry)
      if (c) states({ ...c, theme: t.path }, readiness)
    },
    onRecheck: () => readiness(true),
    onWatch: () => {
      watch(!watcher)
      readiness()
    },
  })
}
// Watch: poll a cheap fingerprint of the component files of a local
// project and check again when it changes.
let watcher = null
function watch(enable) {
  clearInterval(watcher?.timer)
  watcher = null
  if (!enable || !p?.root || p.host) return
  const project = p,
    state = { last: null }
  watcher = { project, timer: null }
  const tick = async () => {
    if (p !== project) return watch(false)
    try {
      const now = await invoke('fingerprint', { root: project.root })
      const changed = state.last !== null && now !== state.last
      state.last = now
      if (changed && view === 'Readiness' && !$('modal').open) readiness(true)
      else if (changed) scan = null
    } catch {}
  }
  tick()
  watcher.timer = setInterval(tick, 2500)
}
// States: one component rendered in every meaningful prop combination.
function states(c, back) {
  stopStates?.()
  view = 'States'
  const cases = stateCases(c, {
    langs: ['en', 'ar'],
    values: c.values?.[locale] || {},
  })
  shell(
    c.name + ' · states',
    `<section class="panel"><div id="states">${statesView(c, cases, (x) => render(c, x.values, x.lang, themeContext(c)))}</div></section>`,
    button('statesBack', 'Back', 'outline', 'arrow-left'),
  )
  stopStates = bindStates($('states'))
  on('statesBack', () => {
    stopStates?.()
    stopStates = null
    back()
  })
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
  const proposals = await invoke('inbox', { root: p.root, host: p.host || '' })
  modal(
    `<h2>MCP proposals</h2><p>Review an assistant’s proposal as a local draft before exporting.</p>${proposals.map((x, i) => button('proposal' + i, esc(x.name), 'outline')).join('') || '<p>No proposals yet. Use MCP setup in the sidebar.</p>'}${button('cancel', 'Close')}`,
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
 <section class="panel stack"><h2>Connect a coding assistant</h2><p>Test the bundled MCP server and generate configuration for your project.</p>${button('setup', 'Set up MCP', 'outline', 'plug')}</section>`,
    '',
    '<h3>Data sharing</h3><p>Offline templates run locally. Model generation sends your brief and optional image to the selected provider. Revisions also include the open component source.</p>',
  )
  on('setup', mcp)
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
    theme: c.theme ?? activeTheme(),
    original: {
      yaml: c.yaml,
      twig: c.twig,
      css: c.css,
      theme: c.theme ?? activeTheme(),
    },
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
  const modes = ['SDC', 'HTML', 'Twig', 'Brief', 'Screenshot']
  const label = {
    Brief: 'Describe the component and its editable content',
    HTML: 'HTML with optional style block',
    Twig: 'Twig template',
    Screenshot: 'Instructions for the vision model',
    Figma: 'Figma selection URL or node JSON',
  }[source]
  const importing = ['SDC', 'HTML', 'Twig'].includes(source)
  const sourceForm =
    source === 'SDC'
      ? ''
      : area('brief', label, p.briefs?.[source] || '', 8, 'code') +
        (scan?.themes.length
          ? '<label><input type="checkbox" id="customCss"> Include component CSS from this source</label>'
          : '')
  const tabs = `<div class="tabs">${modes.map((s) => button('mode' + s, s, source === s ? 'active' : '')).join('')}</div>`
  let getFiles
  if (importing) {
    shell(
      'Import component',
      tabs +
        importPanel({
          kind: source,
          esc,
          icon,
          button,
          sourceForm,
          theme: themeChoice(),
          input,
        }),
      '',
      `<div id="inspect" aria-live="polite"><h3>Editable fields</h3><p>${source === 'SDC' ? 'Select the manifest and Twig template' : 'Paste your source'} to review the field names, types and required values.</p></div><hr><h3>Local draft</h3><p>Review and edit a copy. Importing leaves your source files unchanged.</p>`,
    )
    getFiles = bindImport({ kind: source, $, on, esc, open: addDraft })
  } else
    shell(
      'Create component',
      `${tabs}
 <section class="panel stack">${themeChoice()}${scan?.themes.length && source !== 'SDC' ? '<label><input type="checkbox" id="customCss"> Include additional component CSS from this source</label>' : ''}${input('name', 'Component name (optional)', '', 'placeholder="Event spotlight"')}
 ${area('brief', label, p.briefs?.[source] || '', 8, source === 'HTML' || source === 'Twig' ? 'code' : '')}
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
  wireTheme()
  on('back', library)
  on('configure', settings)
  bind('brief', (v) => {
    ;(p.briefs ??= {})[source] = v
    save()
  })
  on('generate', async () => {
    const origin = $('generate')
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
        c = await readBundle(getFiles())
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
      if (
        !origin.isConnected ||
        view !== 'Create' ||
        p !== current ||
        kind !== source
      )
        return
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
      if ($('customCss') && !$('customCss').checked && kind !== 'SDC') {
        c.suggestedCss = c.css
        c.css = ''
      }
      addDraft(c)
    } catch (e) {
      if (origin.isConnected && $('problem'))
        $('problem').textContent = describe(e)
    }
  })
}
// The scanned themes let previews resolve includes and load theme CSS.
function activeTheme() {
  return (
    scan?.themes.find((t) => t.path === p?.activeTheme)?.path ??
    scan?.themes[0]?.path
  )
}
const themeContext = (c) => ({
  themes: scan?.themes || [],
  theme: c.theme ?? d?.theme ?? activeTheme(),
})
function themeChoice() {
  return scan?.themes.length
    ? select(
        'activeTheme',
        'Preview theme',
        scan.themes.map((t) => [t.path, t.name]),
        activeTheme(),
      )
    : ''
}
function wireTheme() {
  bind('activeTheme', (v) => {
    p.activeTheme = v
    save()
  })
}
function issues() {
  const errors = validate(d, themeContext(d))
  if (!/^[a-z][a-z0-9_-]{0,79}$/.test(d.slug))
    errors.push('Use a lowercase machine name starting with a letter.')
  for (const f of fields(d))
    if (f.required && !String(d.values[locale][f.key] ?? f.value).trim())
      errors.push(f.title + ' is required.')
  return errors
}
function previewSource(component, values) {
  return render(component, values, locale, themeContext(component))
}
function compare() {
  modal(`<div class="row"><h2>Compare versions</h2>${button('cancel', 'Close')}</div>
 <p>${locale === 'ar' ? 'Arabic' : 'English'} · ${width === 'auto' ? 'Fit to panel' : width + ' px'}</p>
 <div class="comparisons">${['Original', 'Draft'].map((label) => `<div><h3>${label}</h3><div class="viewport"><iframe title="${label}" id="compare${label}" sandbox="allow-same-origin"></iframe></div></div>`).join('')}</div>`)
  const original = d.original || d
  for (const label of ['Original', 'Draft']) {
    const frame = $('compare' + label)
    fitFrame(frame)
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
// Previews contain no scripts (render() strips them and sets a CSP), so the
// frame can share our origin for measuring and grow to fit its component.
function fitFrame(frame, min = 160) {
  const fit = () => {
    // The body's own height ignores the frame's height, so it can shrink too.
    const body = frame.contentDocument?.body
    if (!body) return
    frame.style.height =
      Math.min(Math.max(Math.ceil(body.scrollHeight) + 4, min), 2400) + 'px'
  }
  frame.onload = () => {
    fit()
    // Theme fonts are inlined but still swap in after load.
    frame.contentDocument?.fonts?.ready.then(fit)
    setTimeout(fit, 400)
  }
}
function repaint() {
  fitFrame($('preview'))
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
  if ($('saveServer')) $('saveServer').disabled = errors.length > 0
}
function edit(c, section = 'Inputs') {
  d = c
  view = 'Edit'
  tab = section
  d.original ??= { yaml: d.yaml, twig: d.twig, css: d.css }
  const props = fields(d)
  const value = (f) => d.values[locale][f.key] ?? f.value
  const sidebar = `<h3>Component settings</h3><div class="stack">${input('slug', 'Machine name', d.slug)}
 ${
   scan?.themes.length
     ? select(
         'editTheme',
         'Preview theme',
         scan.themes.map((t) => [t.path, t.name]),
         d.theme ?? activeTheme(),
       )
     : ''
 }<div id="checks"></div><small>Local schema and Twig checks. Confirm discovery in Drupal after export.</small></div>
 <hr><h3>${icon('sparkles')} Assistant</h3><p>${esc(providerLabel())}</p>
 ${db.provider && db.provider !== 'offline' ? area('instruction', 'Request a revision', '', 4) + '<small>Sends this draft’s source and request to your provider. Creates a separate draft.</small>' + button('revise', 'Suggest changes', 'outline') : button('configure', 'Choose an AI provider', 'outline')}
 <hr>${!p.host && d.path && d.name && d.original ? button('applySource', 'Apply to source…', 'outline') : ''}${button('copyTo', 'Copy to another project', 'outline')}${button('duplicate', 'Duplicate draft')}${p.host && d.server && d.verifiedSource ? button('saveServer', 'Protected original…', 'outline') : ''}${!p.host && d.theme !== undefined ? button('siteCheck', 'Check installed component', 'outline') : ''}`
  let controls = ''
  if (tab === 'Inputs')
    controls = `<div class="grid">${props
      .map((f, i) => {
        const val = value(f),
          title = esc(f.title) + (f.required ? ' *' : '')
        if (f.choices.length)
          return select(
            'field' + i,
            title,
            [
              ...new Set([
                ...(val !== '' && !f.choices.includes(val) ? [val] : []),
                ...f.choices,
              ]),
            ].map((v) => [v, v]),
            val,
          )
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
    controls = `${scan?.themes.length ? '<div class="row"><label>Reuse a project class<input id="projectClass" list="themeClasses" placeholder="Find a class from the selected theme"><datalist id="themeClasses"></datalist></label><button class="outline" id="applyClass">Add to component</button></div>' : ''}<div class="grid">${input('bg', 'Background', d.style?.bg || '#ffffff', 'type="color"')}${input('fg', 'Text', d.style?.fg || '#172033', 'type="color"')}${input('radius', 'Corner radius (px)', d.style?.radius ?? 12, 'type="range" min="0" max="60"')}${input('space', 'Padding (px)', d.style?.space ?? 24, 'type="range" min="0" max="90"')}</div><p>Changes apply to the outer element and are written into the CSS.</p>`
  else if (tab === 'CSS')
    controls = `<div class="notice">Project styles load automatically. This optional stylesheet belongs to this component only.</div>${d.suggestedCss && !d.css ? button('suggested', 'Use generated styles', 'outline') : ''}${area('code', 'Additional component CSS', d.css, 12, 'code')}`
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
 <div class="viewport"><iframe sandbox="allow-same-origin" id="preview" title="Component preview"></iframe></div>${controls}</section>`,
    button('back', 'Components', '', 'arrow-left') +
      button('states', 'States', 'outline', 'layout-grid') +
      button('tryPage', 'Try on page', 'outline', 'panels-top-left') +
      button('export', 'Export new copy', 'primary', 'download'),
    sidebar,
  )
  on('back', library)
  on('states', () => {
    const draft = d
    states(draft, () => edit(draft, tab))
  })
  on('configure', settings)
  on('export', exportDialog)
  on('saveServer', saveToServer)
  on('suggested', () => {
    if (!d.css) {
      d.css = d.suggestedCss
      save()
      edit(d, 'CSS')
    }
  })
  function listClasses() {
    if (!$('themeClasses')) return
    const css = projectCss(themeContext(d))
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/url\([^)]*\)/g, '')
    const classes = new Set()
    for (const group of css.matchAll(/([^{}]+)\{/g)) {
      for (const m of group[1].matchAll(/\.([a-zA-Z_][a-zA-Z_0-9-]*)/g))
        classes.add(m[1])
      if (classes.size >= 3000) break
    }
    $('themeClasses').innerHTML = [...classes]
      .sort()
      .map((c) => '<option value="' + c + '"></option>')
      .join('')
  }
  listClasses()
  on('applyClass', () => {
    const token = $('projectClass').value.trim().replace(/^\./, '')
    if (!/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(token))
      return toast('Choose a single class name.')
    const root = /^(\s*<[a-zA-Z][\w:-]*)([^>]*)>/
    if (!root.test(d.twig) || root.exec(d.twig)[2].includes('attributes'))
      return toast('This template has a dynamic root. Add the class in Twig.')
    d.twig = d.twig.replace(root, (_, tag, attrs) => {
      if (/\sclass\s*=/.test(attrs)) {
        if (!/\sclass\s*=\s*["']/.test(attrs))
          throw Error('Edit the class in Twig.')
        return (
          tag + attrs.replace(/(\sclass\s*=\s*["'])/, '$1' + token + ' ') + '>'
        )
      }
      return tag + ' class="' + token + '"' + attrs + '>'
    })
    $('projectClass').value = ''
    changed()
  })
  bind('editTheme', (v) => {
    d.theme = v
    listClasses()
    save()
    repaint()
  })
  on('compare', compare)
  on('applySource', applyDialog)
  on('copyTo', () => transferDialog(d))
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
    delete copy.server
    delete copy.verifiedSource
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
    if (old === d && view === 'Edit')
      addDraft({
        ...next,
        theme: old.theme,
        ...(scan?.themes.length
          ? { suggestedCss: next.css, css: old.css }
          : {}),
      })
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
      // Never assign a design override to a shared theme class.
      const scope = 'deck-' + d.id
      if (!d.twig.includes('class="' + scope + '"'))
        d.twig = '<div class="' + scope + '">' + d.twig + '</div>'
      const selector = '.' + scope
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
  const currentDraft = d,
    currentProject = p
  const themes = scan?.themes || []
  modal(`<div class="stack"><h2>Export component</h2>${select('target', 'Destination', [...themes.map((t) => [t.path, t.name + ' · ' + (t.path || '.')]), ...(!p.host && !themes.length && scan ? [['', 'Project folder']] : []), ['@', 'Choose another local folder']], d.theme)}
 <p class="path">components/${esc(d.slug)}/</p><p>Creates a new folder with YAML, Twig and optional CSS. Existing components are never overwritten. Review any imported code before installation.</p>
 <p>Preview values stay in the project. Use “Use values as examples” to include them in YAML.</p>
 <div id="exportChanges"></div>
 <div class="row">${button('cancel', 'Cancel')}${button('write', 'Write new files', 'primary')}</div><p id="err" class="error"></p></div>`)
  if (d.original && d.original.yaml !== d.yaml)
    invoke('schema_changes', { before: d.original.yaml, after: d.yaml })
      .then((changes) => {
        if (!changes.breaking.length || !$('exportChanges')) return
        $('exportChanges').innerHTML = `<div class="notice error"><strong>Breaking for content that uses the original</strong><ul>${changes.breaking.map((x) => `<li>${esc(x.message).replace(/`([^`]+)`/g, '<code>$1</code>')}</li>`).join('')}</ul><p>A new copy leaves existing pages alone. Replacing the original would affect them.</p></div>`
      })
      .catch(() => {})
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
        host: choice === '@' ? '' : p.host || '',
      })
      if (d !== currentDraft || currentProject !== p || view !== 'Edit') return
      $('modal').close()
      toast('Created ' + result)
      if (p.host && choice !== '@') {
        d.theme = choice
        delete d.server
        delete d.verifiedSource
        d.installed = d.slug
        d.original = { yaml: d.yaml, twig: d.twig, css: d.css }
        await save()
        await refresh()
        if (view === 'Edit' && d === currentDraft && p === currentProject)
          edit(d, tab)
      } else if (!p.host && root === p.root) {
        delete d.path
        d.installed = d.slug
        d.theme = choice === '@' ? '' : choice
        await save()
        await refresh()
        if (view === 'Edit' && d === currentDraft && p === currentProject)
          edit(d, tab)
      }
    } catch (e) {
      $('err').textContent = describe(e)
    }
  })
}
// Apply to source: write a draft back over the component it came from in a
// local project, after showing the diff and any breaking schema changes.
async function applyDialog() {
  const draft = d,
    project = p
  if (project.host || !draft.path || !draft.original) return
  const name = draft.name,
    files = [
      { name: name + '.component.yml', before: draft.original.yaml, after: draft.yaml },
      { name: name + '.twig', before: draft.original.twig, after: draft.twig },
      { name: name + '.css', before: draft.original.css || '', after: draft.css || '' },
    ]
  let changes = null,
    check = null
  try {
    ;[changes, check] = await Promise.all([
      invoke('schema_changes', { before: draft.original.yaml, after: draft.yaml }),
      invoke('readiness_component', { name, yaml: draft.yaml, twig: draft.twig, css: draft.css || '' }),
    ])
  } catch (e) {
    toast(describe(e))
  }
  if (d !== draft || p !== project) return
  modal(`<div class="stack ap-modal">${applyView({ name, path: draft.path, files, changes, readiness: check, mode: 'apply' })}</div>`)
  bindApply($('modal'), {
    async onConfirm() {
      const result = await invoke('apply_local', {
        root: project.root,
        dir: draft.path,
        slug: name,
        yaml: draft.yaml,
        twig: draft.twig,
        css: draft.css || '',
        expected: {
          yaml: draft.original.yaml,
          twig: draft.original.twig,
          css: draft.original.css || '',
        },
      })
      draft.original = { ...draft.original, yaml: draft.yaml, twig: draft.twig, css: draft.css }
      await save()
      $('modal').close()
      toast('Applied. Originals backed up to ' + result.backup)
      if (p === project) {
        await refresh()
        if (view === 'Edit' && d === draft) edit(draft, tab)
      }
    },
  })
}
// Copy a component into another project, after checking what it relies on
// in its current theme that the target does not have.
async function transferDialog(component) {
  const sourceProject = p,
    sourceScan = scan,
    sourceTheme =
      sourceScan?.themes.find((t) => t.path === (component.theme ?? activeTheme())) || null
  const targets = db.projects
    .map((x, index) => ({ x, index }))
    .filter(({ x }) => x !== sourceProject)
  if (!targets.length)
    return toast('Open or create another project first, then copy into it.')
  let c = { ...component, slug: component.slug || component.name },
    index = targets[0].index,
    targetScan = null,
    theme = null,
    slug = c.slug,
    bound = false
  async function load() {
    const target = db.projects[index]
    targetScan = null
    if (target.root)
      try {
        targetScan = await invoke('discover', { root: target.root, host: target.host || '' })
      } catch (e) {
        toast(describe(e))
      }
    theme = targetScan?.themes.find((t) => t.path === target.activeTheme)?.path ?? targetScan?.themes[0]?.path ?? null
  }
  function show() {
    const target = db.projects[index],
      targetTheme = targetScan?.themes.find((t) => t.path === theme) || null
    const result = portability(renameComponent(c, slug), {
      sourceTheme,
      targetScan,
      targetTheme,
      targetDrafts: target.drafts,
    })
    modal(`<div class="stack tr-modal">${transferView({
      component: c,
      sourceLabel: sourceProject.name,
      projects: targets.map(({ x, index: i }) => ({ label: x.name + (x.host ? ' · ' + x.host : ''), index: i })),
      targetIndex: index,
      targetThemes: (targetScan?.themes || []).map((t) => ({ path: t.path, name: t.name })),
      targetTheme: theme,
      result,
      slug,
    })}</div>`)
    if (bound) return
    bound = true
    bindTransfer($('modal'), {
      async onProject(i) {
        index = Number(i)
        await load()
        show()
      },
      onTheme(path) {
        theme = path
        show()
      },
      onSlug(value) {
        slug = value
        show()
      },
      onFix(issue) {
        if (issue.fix?.kind === 'rename') slug = issue.fix.value
        else if (issue.fix?.kind === 'rewrite-theme')
          c = rewriteTheme(c, issue.fix.from, issue.fix.to)
        show()
      },
      async onCopy({ index: i, theme: t, slug: s, open }) {
        const target = db.projects[Number(i)],
          copy = renameComponent(c, s)
        const draft = {
          name: copy.name,
          slug: copy.slug,
          yaml: copy.yaml,
          twig: copy.twig,
          css: copy.css || '',
          theme: t ?? undefined,
          original: { yaml: copy.yaml, twig: copy.twig, css: copy.css || '', theme: t ?? undefined },
          values: structuredClone(component.values || { en: {}, ar: {} }),
          copiedFrom: sourceProject.name,
          id: crypto.randomUUID(),
        }
        target.drafts.unshift(draft)
        await save()
        $('modal').close()
        toast('Copied to ' + target.name + ' as a draft.')
        if (open) {
          await openProject(target)
          if (p === target) edit(draft)
        }
      },
    })
  }
  await load()
  show()
}
function saveToServer() {
  if (!p.host || !d.server || !d.verifiedSource || !scan || issues().length)
    return toast(
      'Reopen the original component from the project before requesting access.',
    )
  const project = p,
    draft = d,
    slug = d.server.split('/').pop(),
    phrase = 'REPLACE ' + p.host + '/' + slug
  const { yaml, twig, css } = draft
  const expected = {
    yaml: d.original.yaml,
    twig: d.original.twig,
    css: d.original.css,
  }
  const changes = Object.entries({ yaml, twig, css }).filter(
    ([k, v]) => v !== expected[k],
  )
  if (!changes.length) return toast('The source files have not changed.')
  modal(`<div class="stack"><h2>Protected original</h2>
  <p class="path">${esc(p.host + ':' + p.root + '/' + d.server)}</p>
  <p>Export a copy to keep the original intact. Replacing it requires a matching server version, a private backup and an atomic swap on Linux.</p>
  ${changes.map(([k, v]) => `<details><summary>Review ${esc(k)} · ${expected[k].length} → ${v.length} characters</summary><strong>Original</strong><pre>${esc(expected[k])}</pre><strong>Replacement</strong><pre>${esc(v)}</pre></details>`).join('')}
  <label><input type="checkbox" id="unlockOnce"> Allow one replacement on this development site</label>
  <div id="confirmBox" hidden>${input('phrase', 'Type ' + esc(phrase), '', 'autocomplete="off" spellcheck="false"')}</div>
  <p id="err" role="alert" class="error"></p>
  <div class="row">${button('cancel', 'Cancel')}${button('write', 'Review in Windows', 'danger outline')}</div></div>`)
  const toggle = $('unlockOnce'),
    confirm = $('phrase'),
    submit = $('write'),
    dialog = $('modal'),
    error = $('err')
  function gate() {
    $('confirmBox').hidden = !toggle.checked
    if (!toggle.checked) confirm.value = ''
    submit.disabled = !toggle.checked || confirm.value !== phrase
  }
  gate()
  toggle.onchange = gate
  confirm.oninput = gate
  submit.onclick = async () => {
    if (submit.disabled || !toggle.checked || confirm.value !== phrase) return
    const confirmation = confirm.value
    toggle.checked = false
    gate()
    toggle.disabled = true
    $('cancel').disabled = true
    dialog.oncancel = (e) => e.preventDefault()
    try {
      await invoke('replace_once', {
        root: project.root,
        host: project.host,
        dir: draft.server,
        slug,
        yaml,
        twig,
        css,
        expected,
        enabled: true,
        confirmation,
      })
      draft.original = { yaml, twig, css, theme: draft.theme }
      await save()
      dialog.close()
      toast('Component replaced. Access has been locked again.')
      await refresh()
      if (d === draft && view === 'Edit') edit(draft, tab)
    } catch (e) {
      error.textContent = describe(e)
    } finally {
      dialog.oncancel = null
      toggle.disabled = false
      if (error.isConnected) $('cancel').disabled = false
    }
  }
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
