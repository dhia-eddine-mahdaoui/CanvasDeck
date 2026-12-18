// Cross-project component transfer: what breaks when a component moves to
// another project, small pure fixes, and the modal that drives the copy.

const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const rich = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>')
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const machineOf = (c) => String(c?.slug || c?.name || '')
const themeId = (t) => (t ? String(t.id || String(t.path || '').split('/').pop() || '') : '')
const themeLabel = (t) => (t ? String(t.name || themeId(t)) : 'drafts')
const SLUG = /^[a-z][a-z0-9_-]*$/
const listOf = (items, cap = 8) =>
  items.slice(0, cap).map((x) => '`' + x + '`').join(', ') +
  (items.length > cap ? ` and ${items.length - cap} more` : '')

// Twig core plus what Drupal core's Twig extension registers.
const KNOWN_FUNCTIONS = new Set(
  (
    'attribute block constant cycle date dump include max min parent random range source ' +
    'template_from_string html_classes html_cva country_timezones enum ' +
    'render_var url path link file_url attach_library active_theme_path active_theme ' +
    'create_attribute help_route_link help_topic_link add_component_context'
  ).split(' '),
)
const KNOWN_FILTERS = new Set(
  (
    'abs batch capitalize column convert_encoding date date_modify default e escape filter first ' +
    'format join json_encode keys last length lower map merge nl2br number_format raw reduce ' +
    'replace reverse round slice sort spaceless split striptags title trim upper url_encode find ' +
    'shuffle plural singular u ' +
    't trans placeholder drupal_escape safe_join without clean_class clean_id clean_unique_id ' +
    'render format_date add_suggestion add_class set_attribute'
  ).split(' '),
)
const KEYWORDS = new Set('if in and or not is b-and b-or b-xor matches elseif for with only'.split(' '))
const SEVERITY = { blocker: 0, warning: 1, info: 2 }

function stylesOf(theme) {
  return Object.values(theme?.styles || {}).join('\n')
}
function definesClass(css, cls) {
  return new RegExp('\\.' + reEsc(cls) + '(?![\\w-])').test(css)
}
function hasTemplate(theme, rel) {
  const f = theme?.files || {}
  return rel in f || 'templates/' + rel in f
}

function twigClasses(twig) {
  const found = new Set()
  const add = (text) => {
    for (const w of text.split(/\s+/)) if (/^-?[_a-zA-Z][\w-]*$/.test(w)) found.add(w)
  }
  for (const m of twig.matchAll(/\bclass\s*=\s*(["'])([\s\S]*?)\1/g))
    add(m[2].replace(/{{[\s\S]*?}}|{%[\s\S]*?%}/g, ' '))
  for (const m of twig.matchAll(/\baddClass\(([^)]*)\)/g))
    for (const s of m[1].matchAll(/(["'])([^"']*)\1/g)) add(s[2])
  for (const m of twig.matchAll(/["']class["']\s*:\s*\[([^\]]*)\]/g))
    for (const s of m[1].matchAll(/(["'])([^"']*)\1/g)) add(s[2])
  return [...found].slice(0, 80)
}

function twigCalls(twig) {
  const fns = new Set()
  const filters = new Set()
  const local = new Set()
  for (const m of twig.matchAll(/{%-?\s*macro\s+(\w+)/g)) local.add(m[1])
  for (const m of twig.matchAll(/{%-?\s*from\s+\S+\s+import\s+([^%]+)%}/g))
    for (const part of m[1].split(','))
      local.add(part.trim().split(/\s+as\s+/).pop().replace(/-$/, '').trim())
  for (const block of twig.matchAll(/{{[\s\S]*?}}|{%[\s\S]*?%}/g)) {
    const code = block[0].replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""')
    for (const m of code.matchAll(/(^|[^.\w])([a-z_]\w*)\s*\(/gi)) {
      const n = m[2]
      if (!KEYWORDS.has(n) && !KNOWN_FUNCTIONS.has(n) && !local.has(n)) fns.add(n)
    }
    for (const m of code.matchAll(/\|\s*([a-z_]\w*)/gi))
      if (!KNOWN_FILTERS.has(m[1])) filters.add(m[1])
  }
  return { fns: [...fns], filters: [...filters] }
}

function freeName(base, taken, sourceShort) {
  const stem = base.replace(/-\d+$/, '')
  for (let i = 2; i < 100; i++) if (!taken.has(`${stem}-${i}`)) return `${stem}-${i}`
  const alt = `${stem}-${sourceShort || 'copy'}`
  return taken.has(alt) ? `${alt}-${Date.now() % 1000}` : alt
}

export function portability(
  component,
  { sourceTheme, targetScan, targetTheme, targetDrafts = [] } = {},
) {
  const issues = []
  const name = machineOf(component)
  const twig = String(component?.twig || '')
  const css = String(component?.css || '')
  const yaml = String(component?.yaml || '')
  const src = themeId(sourceTheme)
  const tgt = themeId(targetTheme)
  const tLabel = themeLabel(targetTheme)
  const sLabel = sourceTheme ? themeLabel(sourceTheme) : 'the source project'

  // Name collisions.
  const taken = new Set()
  for (const d of targetDrafts) taken.add(typeof d === 'string' ? d : machineOf(d))
  for (const c of targetTheme?.components || []) taken.add(c.name)
  taken.delete('')
  if (taken.has(name))
    issues.push({
      kind: 'name-collision',
      severity: 'blocker',
      name,
      taken: [...taken],
      message: `A component named \`${name}\` already exists in ${targetTheme ? tLabel : 'the target drafts'}.`,
      fix: { kind: 'rename', value: freeName(name, taken, src.split('_')[0]) },
    })

  const references = { themes: [], tokens: [], classes: [], libraries: [], calls: [] }
  if (!targetScan) {
    issues.push({
      kind: 'no-target-scan',
      severity: 'info',
      message:
        'The target project has no connected site, so theme references, tokens and styles are not checked.',
    })
    return finish(issues, references)
  }
  const targetThemes = targetScan.themes || []
  const byId = (id) => targetThemes.find((t) => themeId(t) === id)

  // Theme references (component ids and @theme/ template paths).
  const seen = new Set()
  const refs = []
  const lead = String.raw`\b(?:include|embed|extends|source|import|from)\s*\(?\s*`
  for (const m of twig.matchAll(new RegExp(lead + String.raw`(["'])([a-z0-9_]+):([a-z0-9_-]+)\1`, 'gi')))
    refs.push({ type: 'component', theme: m[2], target: m[3] })
  for (const m of twig.matchAll(new RegExp(lead + String.raw`(["'])@([a-z0-9_]+)\/([^"']+)\1`, 'gi')))
    refs.push({ type: 'template', theme: m[2], target: m[3] })
  for (const r of refs) {
    const key = r.type + r.theme + r.target
    if (seen.has(key)) continue
    seen.add(key)
    references.themes.push(r)
    const shown = r.type === 'component' ? `${r.theme}:${r.target}` : `@${r.theme}/${r.target}`
    const has = (t) =>
      r.type === 'component'
        ? (t?.components || []).some((c) => c.name === r.target)
        : hasTemplate(t, r.target)
    if (r.theme === src && src !== tgt) {
      if (targetTheme && has(targetTheme))
        issues.push({
          kind: 'theme-reference',
          severity: 'info',
          ref: r,
          message: `\`${shown}\` points at ${sLabel}; ${tLabel} has a matching \`${r.target}\`.`,
          fix: { kind: 'rewrite-theme', from: src, to: tgt },
        })
      else
        issues.push({
          kind: 'theme-reference',
          severity: 'blocker',
          ref: r,
          message: `\`${shown}\` comes from ${sLabel} and ${targetTheme ? tLabel + ' has no' : 'the target has no theme with a'} \`${r.target}\`. Copy that ${r.type} first or remove the reference.`,
        })
    } else if (!has(byId(r.theme)) && !(r.theme === tgt && has(targetTheme)))
      issues.push({
        kind: 'theme-reference',
        severity: 'blocker',
        ref: r,
        message: `\`${shown}\` does not resolve in the target project.`,
      })
  }

  // Custom properties.
  const own = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]))
  const known = new Set(targetScan.tokens || [])
  const bare = new Set()
  const fallback = new Set()
  for (const m of (css + '\n' + twig).matchAll(/var\(\s*(--[\w-]+)\s*([,)])/g))
    (m[2] === ',' ? fallback : bare).add(m[1])
  const missing = [...bare].filter((t) => !own.has(t) && !known.has(t))
  const soft = [...fallback].filter((t) => !bare.has(t) && !own.has(t) && !known.has(t))
  references.tokens = [...new Set([...bare, ...fallback])]
  if (missing.length)
    issues.push({
      kind: 'missing-token',
      severity: 'warning',
      tokens: missing,
      message: `${missing.length} custom ${missing.length === 1 ? 'property is' : 'properties are'} not defined in the target project: ${listOf(missing)}.`,
    })
  if (soft.length)
    issues.push({
      kind: 'fallback-token',
      severity: 'info',
      tokens: soft,
      message: `Falls back to default values for ${listOf(soft)}.`,
    })

  // Classes styled by the source theme only.
  const classes = twigClasses(twig)
  references.classes = classes
  if (sourceTheme) {
    const srcCss = stylesOf(sourceTheme)
    const tgtCss = targetThemes.map(stylesOf).join('\n')
    const lost = classes.filter(
      (c) => !definesClass(css, c) && definesClass(srcCss, c) && !definesClass(tgtCss, c),
    )
    for (const c of lost.slice(0, 8))
      issues.push({
        kind: 'missing-class',
        severity: 'warning',
        className: c,
        message: `Styling for \`.${c}\` came from ${sLabel} and is not in ${tLabel}.`,
      })
    if (lost.length > 8)
      issues.push({
        kind: 'missing-class',
        severity: 'warning',
        message: `${lost.length - 8} more classes lose their ${sLabel} styling.`,
      })
  }

  // Libraries from the source theme.
  const libs = new Map()
  for (const m of twig.matchAll(/attach_library\(\s*(["'])([\w]+)\/([\w.-]+)\1/g))
    libs.set(m[2] + '/' + m[3], [m[2], m[3]])
  for (const m of yaml.matchAll(/^\s*-\s*["']?([a-z0-9_]+)\/([\w.-]+)["']?\s*$/gim))
    libs.set(m[1] + '/' + m[2], [m[1], m[2]])
  for (const [full, [owner, lib]] of libs) {
    references.libraries.push(full)
    if (owner !== src || src === tgt) continue
    const defined =
      targetTheme &&
      new RegExp('^' + reEsc(lib) + '\\s*:', 'm').test(targetTheme.librariesYaml || '')
    issues.push(
      defined
        ? {
            kind: 'attach-library',
            severity: 'info',
            library: full,
            message: `\`${full}\` exists as \`${tgt}/${lib}\` in ${tLabel}.`,
            fix: { kind: 'rewrite-theme', from: src, to: tgt },
          }
        : {
            kind: 'attach-library',
            severity: 'warning',
            library: full,
            message: `Attaches \`${full}\`, which ${tLabel} does not define.`,
          },
    )
  }

  // Functions and filters outside Twig and Drupal core.
  const { fns, filters } = twigCalls(twig)
  references.calls = [...fns.map((f) => f + '()'), ...filters.map((f) => '|' + f)]
  for (const f of fns)
    issues.push({
      kind: 'php-only',
      severity: 'info',
      message: `Needs a module or theme that provides \`${f}()\`.`,
    })
  for (const f of filters)
    issues.push({
      kind: 'php-only',
      severity: 'info',
      message: `Needs a module or theme that provides the \`${f}\` filter.`,
    })

  return finish(issues, references)
}

function finish(issues, references) {
  issues.sort((a, b) => SEVERITY[a.severity] - SEVERITY[b.severity])
  return { issues, references }
}

export function rewriteTheme(component, from, to) {
  if (!from || !to || from === to) return { ...component }
  const f = reEsc(from)
  const twig = String(component.twig || '')
    .replace(new RegExp(`(["'])${f}:([a-z0-9_-]+)\\1`, 'gi'), `$1${to}:$2$1`)
    .replace(new RegExp(`(["'])@${f}/`, 'g'), `$1@${to}/`)
    .replace(new RegExp(`(attach_library\\(\\s*["'])${f}/`, 'g'), `$1${to}/`)
  const yaml = String(component.yaml || '').replace(
    new RegExp(`^(\\s*-\\s*["']?)${f}/([\\w.-]+)`, 'gm'),
    `$1${to}/$2`,
  )
  return { ...component, twig, yaml }
}

export function renameComponent(component, newName) {
  const old = machineOf(component)
  const next = { ...component }
  if (component.slug) {
    next.slug = newName
    if (component.name === old) next.name = newName
  } else next.name = newName
  next.yaml = String(component.yaml || '').replace(
    new RegExp(`^(name\\s*:\\s*)(["']?)${reEsc(old)}\\2\\s*$`, 'm'),
    `$1$2${newName}$2`,
  )
  return next
}

let lastIssues = []

function slugState(slug, issues) {
  const valid = SLUG.test(slug || '')
  const collisions = issues.filter((i) => i.kind === 'name-collision')
  const clashes = collisions.some((i) => (i.taken || [i.name]).includes(slug))
  const other = issues.filter((i) => i.severity === 'blocker' && i.kind !== 'name-collision')
  return { valid, clashes, blockers: other.length + (clashes ? collisions.length : 0) }
}

export function transferView({
  component,
  sourceLabel,
  projects = [],
  targetIndex,
  targetThemes = [],
  targetTheme,
  result,
  slug,
} = {}) {
  const issues = result?.issues || []
  lastIssues = issues
  const name = machineOf(component)
  slug = slug ?? name
  const state = slugState(slug, issues)
  const warnings = issues.filter((i) => i.severity === 'warning').length
  const summary = !state.valid
    ? 'Enter a valid machine name'
    : state.blockers
      ? `${state.blockers} ${state.blockers === 1 ? 'thing' : 'things'} to fix first`
      : warnings
        ? `Copies with ${warnings} ${warnings === 1 ? 'warning' : 'warnings'}`
        : 'Ready to copy'
  const tone = !state.valid || state.blockers ? 'blocker' : warnings ? 'warning' : 'ok'
  const projectOptions = projects
    .map(
      (p) =>
        `<option value="${esc(p.index)}"${p.index === targetIndex ? ' selected' : ''}${p.disabled ? ' disabled' : ''}>${esc(p.label)}</option>`,
    )
    .join('')
  const themeOptions = targetThemes.length
    ? targetThemes
        .map(
          (t) =>
            `<option value="${esc(t.path)}"${t.path === targetTheme ? ' selected' : ''}>${esc(t.name || t.path)}</option>`,
        )
        .join('')
    : '<option value="">Drafts only</option>'
  const groups = ['blocker', 'warning', 'info']
    .map((sev) => {
      const rows = issues
        .map((issue, i) => ({ issue, i }))
        .filter(({ issue }) => issue.severity === sev)
      if (!rows.length) return ''
      const title = { blocker: 'Must fix', warning: 'Warnings', info: 'Notes' }[sev]
      return `<section class="tr-group tr-${sev}"><h4><span class="tr-dot"></span>${title}<span class="tr-count">${rows.length}</span></h4><ul>${rows
        .map(({ issue, i }) => {
          const resolved =
            issue.kind === 'name-collision' && state.valid && !state.clashes
          const fix = issue.fix
          const label =
            fix?.kind === 'rename'
              ? `Rename to ${esc(fix.value)}`
              : fix?.kind === 'rewrite-theme'
                ? `Point to ${esc(fix.to)}`
                : 'Apply'
          return `<li class="${resolved ? 'tr-resolved' : ''}"><p>${rich(issue.message)}${resolved ? ' <span class="tr-tag">Fixed by new name</span>' : ''}</p>${fix && !resolved ? `<button type="button" class="outline tr-fix" data-tr-fix="${i}">${label}</button>` : ''}</li>`
        })
        .join('')}</ul></section>`
    })
    .join('')
  return `<div class="tr stack">
<h2>Copy <span class="tr-mono">${esc(name)}</span> to another project</h2>
<p class="tr-from">From ${esc(sourceLabel)}</p>
<div class="tr-fields">
<label>Project<select id="trProject">${projectOptions}</select></label>
<label>Theme<select id="trTheme"${targetThemes.length ? '' : ' disabled'}>${themeOptions}</select></label>
<label>Machine name<input id="trSlug" class="tr-mono" value="${esc(slug)}" spellcheck="false" autocomplete="off" aria-invalid="${!state.valid || state.clashes}"></label>
</div>
<p class="tr-summary tr-${tone}" id="trSummary" role="status"><span class="tr-dot"></span>${esc(summary)}</p>
<div class="tr-issues">${groups || '<p class="tr-empty">Nothing in this component depends on the source project.</p>'}</div>
<label class="tr-check"><input type="checkbox" id="trOpen" checked> Open the draft after copying</label>
<div class="row"><button id="cancel">Cancel</button><button id="trCopy" class="primary"${!state.valid || state.blockers ? ' disabled' : ''}>Copy as draft</button></div>
</div>`
}

export function bindTransfer(root, { onProject, onTheme, onSlug, onFix, onCopy } = {}) {
  const val = (id) => root.querySelector('#' + id)
  root.addEventListener('change', (e) => {
    const id = e.target.id
    if (id === 'trProject') onProject?.(Number(e.target.value))
    else if (id === 'trTheme') onTheme?.(e.target.value)
    else if (id === 'trSlug') onSlug?.(e.target.value.trim())
  })
  // Typing updates the copy button in place; the lead re-renders on change.
  root.addEventListener('input', (e) => {
    if (e.target.id !== 'trSlug') return
    const state = slugState(e.target.value.trim(), lastIssues)
    const copy = val('trCopy')
    if (copy) copy.disabled = !state.valid || state.blockers > 0
    e.target.setAttribute('aria-invalid', String(!state.valid || state.clashes))
  })
  root.addEventListener('click', (e) => {
    const fix = e.target.closest?.('[data-tr-fix]')
    if (fix) {
      const i = Number(fix.dataset.trFix)
      const issue = lastIssues[i]
      if (issue) onFix?.(issue, i)
      return
    }
    if (e.target.closest?.('#trCopy')) {
      const theme = val('trTheme')?.value || null
      onCopy?.({
        index: Number(val('trProject')?.value),
        theme,
        slug: val('trSlug')?.value.trim(),
        open: !!val('trOpen')?.checked,
      })
    }
  })
}
