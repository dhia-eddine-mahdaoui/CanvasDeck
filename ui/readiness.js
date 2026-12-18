// Canvas readiness report: why Canvas hides a component, and one-click fixes.
import { parseDocument, isSeq, isMap, isScalar } from 'yaml'

const PROPS = ['props', 'properties']

const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )

export const componentKey = (c) => `${c.theme}/${c.name}`

function titleCase(prop) {
  return String(prop)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[\s_\-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join(' ')
}

const scalarValue = (node) => (isScalar(node) ? node.value : node)

function load(yaml) {
  const doc = parseDocument(String(yaml ?? ''))
  if (doc.errors.length) throw new Error(`The component YAML could not be read: ${doc.errors[0].message}`)
  if (doc.contents == null) doc.contents = doc.createNode({})
  if (!isMap(doc.contents)) throw new Error('The component YAML is not a mapping.')
  return doc
}

function requireProp(doc, prop) {
  if (!prop) throw new Error('This fix does not name a prop.')
  if (!isMap(doc.getIn([...PROPS, prop]))) throw new Error(`The prop \`${prop}\` is not declared under props.properties.`)
}

function removeRequired(doc, prop, strict) {
  const required = doc.getIn(['props', 'required'])
  const index = isSeq(required) ? required.items.findIndex((item) => scalarValue(item) === prop) : -1
  if (index < 0) {
    if (strict) throw new Error(`The prop \`${prop}\` is not in props.required.`)
    return
  }
  required.items.splice(index, 1)
  if (!required.items.length) doc.deleteIn(['props', 'required'])
}

function fixDoc(doc, fix) {
  if (!fix || typeof fix !== 'object') throw new Error('No fix was provided.')
  const { kind, prop, value } = fix
  switch (kind) {
    case 'add-title': {
      requireProp(doc, prop)
      doc.setIn([...PROPS, prop, 'title'], value ?? titleCase(prop))
      break
    }
    case 'add-example': {
      requireProp(doc, prop)
      const path = [...PROPS, prop, 'examples']
      // Replace rather than prepend: Canvas validates every example, so a
      // wrong one left in the list would keep the component hidden.
      doc.setIn(path, doc.createNode([value ?? 'Example']))
      break
    }
    case 'declare-prop': {
      if (!prop) throw new Error('This fix does not name a prop.')
      if (doc.hasIn([...PROPS, prop])) throw new Error(`The prop \`${prop}\` is already declared.`)
      const props = doc.get('props')
      if (props != null && !isMap(props)) throw new Error('props is not a mapping.')
      if (!doc.hasIn(['props', 'type'])) doc.setIn(['props', 'type'], 'object')
      const properties = doc.getIn(PROPS)
      if (properties != null && !isMap(properties)) throw new Error('props.properties is not a mapping.')
      doc.setIn(
        [...PROPS, prop],
        doc.createNode({ type: value || 'string', title: titleCase(prop), examples: ['Example'] }),
      )
      break
    }
    case 'drop-required': {
      if (!prop) throw new Error('This fix does not name a prop.')
      removeRequired(doc, prop, true)
      break
    }
    case 'remove-prop': {
      if (!prop) throw new Error('This fix does not name a prop.')
      if (!doc.hasIn([...PROPS, prop])) throw new Error(`The prop \`${prop}\` is not declared under props.properties.`)
      doc.deleteIn([...PROPS, prop])
      removeRequired(doc, prop, false)
      break
    }
    default:
      throw new Error(`Unknown fix "${kind}".`)
  }
}

/** Apply one readiness fix to component YAML, keeping comments and key order. */
export function applyFix(yaml, fix) {
  const doc = load(yaml)
  fixDoc(doc, fix)
  return doc.toString()
}

/** Apply several fixes in order; fails as a whole if any fix cannot apply. */
export function applyFixes(yaml, fixes) {
  const doc = load(yaml)
  for (const fix of fixes || []) fixDoc(doc, fix)
  return doc.toString()
}

// ---------- view ----------

const STATUS = {
  hidden: { label: 'Hidden in Canvas', badge: 'Hidden' },
  warnings: { label: 'Needs attention', badge: 'Needs attention' },
  ready: { label: 'Ready', badge: 'Ready' },
}
const SEVERITY = { blocker: 'Blocker', warning: 'Warning' }

function clock(at) {
  const d = at instanceof Date ? at : new Date(at ?? Date.now())
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`

function headline(s) {
  if (!s.components) return 'No components found'
  if (s.hidden) return `${s.hidden} of ${plural(s.components, 'component')} won't appear in Canvas`
  if (s.warnings)
    return `All ${plural(s.components, 'component')} appear in Canvas, ${s.warnings} ${s.warnings === 1 ? 'needs' : 'need'} attention`
  return 'Nothing is hidden from Canvas'
}

const searchText = (c) => esc(`${c.name} ${c.theme} ${c.path}`.toLowerCase())

function badge(status) {
  return `<span class="rd-badge rd-${esc(status)}"><span class="rd-dot" aria-hidden="true"></span>${esc(STATUS[status]?.badge || status)}</span>`
}

const issueKey = (c, issue) => `${componentKey(c)}|${issue.rule}|${issue.prop ?? ''}`

/** Issues that appeared or disappeared between two readiness reports. */
export function compareReports(previous, current) {
  const index = (report) => {
    const map = new Map()
    for (const component of report?.components || [])
      for (const issue of component.issues || []) {
        const key = issueKey(component, issue)
        if (!map.has(key)) map.set(key, { component, issue })
      }
    return map
  }
  if (!previous) return { added: [], fixed: [] }
  const before = index(previous)
  const after = index(current)
  return {
    added: [...after].filter(([k]) => !before.has(k)).map(([, v]) => v),
    fixed: [...before].filter(([k]) => !after.has(k)).map(([, v]) => v),
  }
}

const msgHtml = (issue) =>
  `${issue.prop ? `<code class="rd-prop">${esc(issue.prop)}</code>` : ''}${esc(issue.message).replace(/`([^`]+)`/g, '<code>$1</code>')}`

function issueRow(c, issue, i, fresh) {
  const sev = issue.severity === 'blocker' ? 'blocker' : 'warning'
  const isNew = fresh?.has(issueKey(c, issue))
  return `<li class="rd-issue${isNew ? ' rd-issue-new' : ''}">
    <span class="rd-sev rd-sev-${sev}"><span class="rd-dot" aria-hidden="true"></span>${SEVERITY[sev]}</span>
    <span class="rd-msg">${isNew ? '<span class="rd-new">New</span>' : ''}${msgHtml(issue)}<span class="rd-rule">${esc(issue.rule)}</span></span>
    ${issue.fix ? `<button type="button" class="rd-btn rd-fix" data-action="fix" data-component="${esc(componentKey(c))}" data-issue="${i}">Fix</button>` : '<span class="rd-nofix">Manual</span>'}
  </li>`
}

function componentRow(c, fresh) {
  const key = esc(componentKey(c))
  const fixable = (c.issues || []).filter((x) => x.fix).length
  return `<article class="rd-row" data-row data-status="${esc(c.status)}" data-search="${searchText(c)}">
    <header class="rd-row-head">
      <div class="rd-id"><strong class="rd-name">${esc(c.name)}</strong><span class="rd-where">${esc(c.theme)} · <code>${esc(c.path)}</code></span></div>
      ${badge(c.status)}
      <div class="rd-actions">
        ${fixable ? `<button type="button" class="rd-btn rd-primary" data-action="fix-all" data-component="${key}">Fix all${fixable > 1 ? ` (${fixable})` : ''}</button>` : ''}
        <button type="button" class="rd-btn" data-action="open" data-component="${key}">Open</button>
        <button type="button" class="rd-btn" data-action="states" data-component="${key}">States</button>
      </div>
    </header>
    ${(c.issues || []).length ? `<ul class="rd-issues">${c.issues.map((x, i) => issueRow(c, x, i, fresh)).join('')}</ul>` : ''}
  </article>`
}

function readyRow(c) {
  const key = esc(componentKey(c))
  return `<li class="rd-ready-item" data-row data-status="ready" data-search="${searchText(c)}">
    <span class="rd-dot rd-ready-dot" aria-hidden="true"></span>
    <strong class="rd-name">${esc(c.name)}</strong>
    <span class="rd-where">${esc(c.theme)} · <code>${esc(c.path)}</code></span>
    <span class="rd-actions">
      <button type="button" class="rd-btn rd-quiet" data-action="open" data-component="${key}">Open</button>
      <button type="button" class="rd-btn rd-quiet" data-action="states" data-component="${key}">States</button>
    </span>
  </li>`
}

function group(status, items, body) {
  if (!items.length) return ''
  return `<section class="rd-group" data-group="${status}" aria-label="${esc(STATUS[status].label)}">
    <h2 class="rd-group-title">${esc(STATUS[status].label)} <span class="rd-count">${items.length}</span></h2>
    ${body}
  </section>`
}

/** HTML for the readiness home screen. */
export function readinessView(report, { project, checkedAt, previous, previousAt, watching, canWatch } = {}) {
  const components = report?.components || []
  const by = (s) => components.filter((c) => c.status === s)
  const s = {
    components: report?.summary?.components ?? components.length,
    hidden: report?.summary?.hidden ?? by('hidden').length,
    warnings: report?.summary?.warnings ?? by('warnings').length,
    ready: report?.summary?.ready ?? by('ready').length,
  }
  const time = clock(checkedAt)
  const delta = previous ? compareReports(previous, report) : null
  const fresh = delta ? new Set(delta.added.map((x) => issueKey(x.component, x.issue))) : null
  const since = previousAt ? clock(previousAt) : ''
  const deltaLine = delta
    ? `<p class="rd-delta">${
        delta.added.length || delta.fixed.length
          ? `${since ? `Since ${esc(since)}: ` : 'Since last check: '}${
              delta.added.length ? `<span class="rd-delta-new">${delta.added.length} new</span>` : '0 new'
            }, ${delta.fixed.length ? `<span class="rd-delta-fixed">${delta.fixed.length} fixed</span>` : '0 fixed'}`
          : `No changes since ${since ? esc(since) : 'last check'}`
      }</p>`
    : ''
  const fixedGroup = delta?.fixed.length
    ? `<details class="rd-fixed">
        <summary>Fixed since last check <span class="rd-count">${delta.fixed.length}</span></summary>
        <ul class="rd-fixedlist">${delta.fixed
          .map(
            ({ component, issue }) => `<li class="rd-fixed-item">
              <span class="rd-dot rd-ready-dot" aria-hidden="true"></span>
              <strong class="rd-name">${esc(component.name)}</strong>
              <span class="rd-msg">${msgHtml(issue)}<span class="rd-rule">${esc(issue.rule)}</span></span>
            </li>`,
          )
          .join('')}</ul>
      </details>`
    : ''
  const top = `<div class="rd-top">
    <div>
      ${project ? `<div class="rd-project">${esc(typeof project === 'string' ? project : project.name)}</div>` : ''}
      <p class="rd-headline">${esc(headline(s))}</p>
      ${deltaLine}
      ${time ? `<p class="rd-checked">Checked ${esc(time)}</p>` : ''}
    </div>
    <div class="rd-topactions">
      ${watching ? '<span class="rd-live" role="status"><span class="rd-live-dot" aria-hidden="true"></span>Watching for file changes</span>' : ''}
      ${canWatch ? `<button type="button" class="rd-btn" data-action="watch" aria-pressed="${watching ? 'true' : 'false'}">${watching ? 'Stop watching' : 'Watch files'}</button>` : ''}
      <button type="button" class="rd-btn" data-action="recheck">Check again</button>
    </div>
  </div>`

  if (!components.length)
    return `<div class="rd">${top}${fixedGroup}<div class="rd-empty">No components found in this project. Open a theme or an SDC folder.</div></div>`

  const counter = (status, n) =>
    `<button type="button" class="rd-counter rd-${status}" data-action="filter" data-filter="${status}" aria-pressed="false">
      <span class="rd-counter-n">${n}</span><span class="rd-counter-label"><span class="rd-dot" aria-hidden="true"></span>${esc(STATUS[status].label)}</span>
    </button>`

  const allReady = !s.hidden && !s.warnings && by('hidden').length + by('warnings').length === 0
  return `<div class="rd">
    ${top}
    <div class="rd-counters" role="group" aria-label="Filter by status">
      ${counter('hidden', s.hidden)}${counter('warnings', s.warnings)}${counter('ready', s.ready)}
    </div>
    <div class="rd-tools">
      <input type="search" class="rd-search" data-action="search" placeholder="Filter by name, theme or path" aria-label="Filter components" spellcheck="false" />
    </div>
    ${allReady ? `<div class="rd-allready"><span class="rd-dot" aria-hidden="true"></span>All ${plural(components.length, 'component')} ${components.length === 1 ? 'is' : 'are'} ready for Canvas.</div>` : ''}
    ${group('hidden', by('hidden'), `<div class="rd-list">${by('hidden').map((c) => componentRow(c, fresh)).join('')}</div>`)}
    ${group('warnings', by('warnings'), `<div class="rd-list">${by('warnings').map((c) => componentRow(c, fresh)).join('')}</div>`)}
    ${group('ready', by('ready'), `<ul class="rd-readylist">${by('ready').map(readyRow).join('')}</ul>`)}
    ${fixedGroup}
    <div class="rd-nomatch" data-nomatch hidden>No components match this filter.</div>
  </div>`
}

/** Delegated events for the readiness view. Returns a function that detaches them. */
export function bindReadiness(root, report, handlers = {}) {
  const components = new Map((report?.components || []).map((c) => [componentKey(c), c]))
  let filter = null
  let query = ''

  const apply = () => {
    let shown = 0
    root.querySelectorAll('[data-row]').forEach((row) => {
      const ok = (!filter || row.dataset.status === filter) && (!query || row.dataset.search.includes(query))
      row.hidden = !ok
      if (ok) shown++
    })
    root.querySelectorAll('[data-group]').forEach((g) => {
      g.hidden = !g.querySelector('[data-row]:not([hidden])')
    })
    root.querySelectorAll('[data-action="filter"]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.filter === filter))
    })
    const none = root.querySelector('[data-nomatch]')
    if (none) none.hidden = shown > 0 || !root.querySelector('[data-row]')
  }

  const run = async (button, fn) => {
    if (!fn) return
    button.disabled = true
    try {
      await fn()
    } finally {
      if (button.isConnected) button.disabled = false
    }
  }

  const onClick = (e) => {
    const button = e.target.closest('[data-action]')
    if (!button || !root.contains(button) || button.disabled) return
    const action = button.dataset.action
    if (action === 'filter') {
      filter = filter === button.dataset.filter ? null : button.dataset.filter
      return apply()
    }
    if (action === 'recheck') return run(button, handlers.onRecheck && (() => handlers.onRecheck()))
    if (action === 'watch') return run(button, handlers.onWatch && (() => handlers.onWatch()))
    const c = components.get(button.dataset.component)
    if (!c) return
    if (action === 'fix') {
      const fix = c.issues?.[Number(button.dataset.issue)]?.fix
      if (fix) return run(button, handlers.onFix && (() => handlers.onFix(c, [fix])))
    } else if (action === 'fix-all') {
      const fixes = (c.issues || []).map((x) => x.fix).filter(Boolean)
      if (fixes.length) return run(button, handlers.onFix && (() => handlers.onFix(c, fixes)))
    } else if (action === 'open') return run(button, handlers.onOpen && (() => handlers.onOpen(c)))
    else if (action === 'states') return run(button, handlers.onStates && (() => handlers.onStates(c)))
  }

  const onInput = (e) => {
    if (e.target.dataset?.action !== 'search') return
    query = e.target.value.trim().toLowerCase()
    apply()
  }

  root.addEventListener('click', onClick)
  root.addEventListener('input', onInput)
  return () => {
    root.removeEventListener('click', onClick)
    root.removeEventListener('input', onInput)
  }
}
