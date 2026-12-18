// States view: renders one component in every meaningful combination of its
// props, one change at a time from the default, so broken states show up at a
// glance. stateCases() is pure and reads the schema itself (no engine.js
// import), statesView() builds the markup and bindStates() measures frames.
import { parse } from 'yaml'

const LONG_TEXT =
  'Registration for the autumn field programme closes on Friday, so departments should confirm numbers, dietary needs and transport by noon.'
const LONG_TITLE =
  'Spring open day for prospective students, families and visiting teachers'
const ODD_URL =
  'https://sub.example.co.uk:8443/path/with-a-very-long-segment-that-never-breaks-anywhere/and/more?utm_source=newsletter&utm_medium=email#section-2'
const TITLE_KEY = /title|heading|headline|label|name|eyebrow|kicker|button|cta|tag/i
const URI_FORMATS = new Set(['uri', 'uri-reference', 'iri', 'iri-reference'])
const SPECIAL_GROUPS = new Set(['Default', 'Layout', 'Language'])
const EMPTY_NOTICE = 'rendered no markup with the current values'

// Selection priority when capping: Default, enums and booleans survive first.
const RANK = {
  default: 0,
  enum: 1,
  boolean: 2,
  layout: 3,
  language: 4,
  empty: 5,
  long: 6,
  number: 7,
  uri: 8,
  slot: 9,
}

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const typeOf = (p) =>
  Array.isArray(p?.type) ? p.type.find((t) => t !== 'null') : p?.type

function defaultValue(p) {
  const type = typeOf(p)
  return (
    p?.examples?.[0] ??
    p?.default ??
    (Array.isArray(p?.enum) ? p.enum[0] : undefined) ??
    { boolean: false, integer: 0, number: 0, array: [], object: null }[
      type
    ] ??
    ''
  )
}

const show = (v) =>
  v === '' ? 'empty' : v === null ? 'null' : typeof v === 'object' ? JSON.stringify(v) : String(v)

/**
 * @param {{name:string,yaml:string,twig?:string,css?:string}} component
 * @param {{langs?:string[], limit?:number, values?:object}} [options]
 *   values: optional base values (e.g. the user's current edits) applied over
 *   the schema examples before any variation.
 * @returns {Array<{id,label,group,values,lang,width}>} with `.omitted` = number
 *   of cases dropped by the limit.
 */
export function stateCases(component, { langs = ['en'], limit = 24, values = {} } = {}) {
  let doc = {}
  try {
    doc = parse(component?.yaml || '') || {}
  } catch {}
  const props = doc.props?.properties || {}
  const required = new Set(Array.isArray(doc.props?.required) ? doc.props.required : [])
  const base = {}
  for (const [k, p] of Object.entries(props)) base[k] = defaultValue(p)
  for (const [k, v] of Object.entries(values || {})) if (k in props) base[k] = v
  const lang0 = langs.find((l) => !/^ar/i.test(l)) || 'en'

  const raw = []
  let order = 0
  const add = (kind, group, label, patch = {}, extra = {}) =>
    raw.push({
      kind,
      group,
      label,
      values: { ...base, ...patch },
      lang: extra.lang || lang0,
      width: extra.width ?? null,
      order: order++,
    })

  add('default', 'Default', 'Default')

  for (const [key, p] of Object.entries(props)) {
    const type = typeOf(p)
    const optional = !required.has(key)
    const metaEnum = p?.['meta:enum'] || {}
    if (Array.isArray(p?.enum) && p.enum.length) {
      for (const v of p.enum)
        add('enum', key, `${key}: ${metaEnum[v] ?? show(v)}`, { [key]: v })
    } else if (type === 'boolean') {
      add('boolean', key, `${key}: on`, { [key]: true })
      add('boolean', key, `${key}: off`, { [key]: false })
    }
    if (optional && type !== 'boolean') {
      const empty = type === 'string' ? '' : type === 'array' ? [] : null
      add('empty', key, `${key}: empty`, { [key]: empty })
    }
    if (
      type === 'string' &&
      !Array.isArray(p?.enum) &&
      !p?.format &&
      !p?.pattern
    ) {
      let text = TITLE_KEY.test(key) ? LONG_TITLE : LONG_TEXT
      if (Number.isInteger(p?.maxLength)) text = text.slice(0, p.maxLength)
      if (p?.contentMediaType === 'text/html') text = `<p>${text}</p>`
      add('long', key, `${key}: long text`, { [key]: text })
    }
    if ((type === 'integer' || type === 'number') && !Array.isArray(p?.enum)) {
      const low = Number.isFinite(p?.minimum) && p.minimum > 0 ? p.minimum : 0
      let high = type === 'integer' ? 9999999 : 1234567.89
      if (Number.isFinite(p?.maximum)) high = p.maximum
      add('number', key, `${key}: ${low}`, { [key]: low })
      add('number', key, `${key}: large (${high})`, { [key]: high })
    }
    if (type === 'string' && URI_FORMATS.has(p?.format) && optional)
      add('uri', key, `${key}: odd URL`, { [key]: ODD_URL })
  }

  for (const key of Object.keys(doc.slots || {}))
    add('slot', key, `${key}: empty slot`, { [key]: '' })

  add('layout', 'Layout', 'Phone 375', {}, { width: 375 })
  add('layout', 'Layout', 'Desktop 1280', {}, { width: 1280 })
  if (langs.some((l) => /^ar/i.test(l)))
    add('language', 'Language', 'Arabic (RTL)', {}, { lang: langs.find((l) => /^ar/i.test(l)) })

  // Dedupe identical renders: same values, language and width.
  const seen = new Set()
  const unique = raw.filter((c) => {
    const id = JSON.stringify([c.values, c.lang, c.width])
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
  const kept = [...unique]
    .sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.order - b.order)
    .slice(0, Math.max(1, limit))
    .sort((a, b) => a.order - b.order)
  const used = new Map()
  const cases = kept.map(({ group, label, values, lang, width }) => {
    const stem =
      String(group).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'case'
    const n = (used.get(stem) || 0) + 1
    used.set(stem, n)
    return { id: `${stem}-${n}`, label, group, values, lang, width }
  })
  cases.omitted = unique.length - kept.length
  return cases
}

function labelHtml(label, group) {
  const i = label.indexOf(': ')
  if (SPECIAL_GROUPS.has(group) || i < 0 || label.slice(0, i) !== group)
    return esc(label)
  return `<code>${esc(group)}</code>: ${esc(label.slice(i + 2))}`
}

/**
 * @param {object} component
 * @param {Array} cases from stateCases()
 * @param {(c) => string} renderCase returns a full HTML document; may throw.
 * @returns {string} markup; call bindStates(container) after inserting it.
 */
export function statesView(component, cases, renderCase) {
  const groups = new Map()
  for (const c of cases) {
    if (!groups.has(c.group)) groups.set(c.group, [])
    groups.get(c.group).push(c)
  }
  const chip = (key, text, n, pressed) =>
    `<button type="button" class="st-chip" data-st-chip="${esc(key)}" aria-pressed="${pressed}">${text} <span class="st-chip-count">${n}</span><span class="st-chip-problems" data-st-chip-problems></span></button>`
  const chips = [
    chip('', 'All', cases.length, true),
    ...[...groups].map(([g, list]) =>
      chip(g, SPECIAL_GROUPS.has(g) ? esc(g) : `<code>${esc(g)}</code>`, list.length, false),
    ),
  ].join('')

  const card = (c) => {
    let doc = null
    let error = null
    try {
      doc = renderCase(c)
    } catch (e) {
      error = String(e?.message || e)
    }
    const width = c.width ? `${c.width} px` : 'fit'
    const body = error
      ? `<pre class="st-error">${esc(error)}</pre>`
      : `<div class="st-stage" data-st-stage><div class="st-viewport" data-st-viewport><iframe class="st-frame" title="${esc(`${component?.name || 'Component'}: ${c.label}`)}" sandbox="allow-same-origin" loading="lazy" srcdoc="${esc(doc)}"></iframe></div></div>`
    return `<article class="st-card${error ? ' st-problem' : ''}" data-st-card data-st-id="${esc(c.id)}"${c.width ? ` data-st-width="${c.width}"` : ''}${error ? ' data-st-error' : ''} dir="ltr">
<header class="st-card-head"><span class="st-label">${labelHtml(c.label, c.group)}</span><span class="st-meta">${esc(width)}${/^ar/i.test(c.lang) ? ' · RTL' : ''}</span></header>
<div class="st-flags" data-st-flags>${error ? '<span class="st-flag">Twig error</span>' : ''}</div>
${body}
</article>`
  }

  const sections = [...groups]
    .map(
      ([g, list]) => `<section class="st-group" data-st-group="${esc(g)}">
<h3 class="st-group-title">${SPECIAL_GROUPS.has(g) ? esc(g) : `<code>${esc(g)}</code>`} <span class="st-group-count">${list.length} ${list.length === 1 ? 'state' : 'states'}</span></h3>
<div class="st-grid">${list.map(card).join('')}</div>
</section>`,
    )
    .join('')

  const omitted = cases.omitted
    ? `<span class="st-note">${cases.omitted} more ${cases.omitted === 1 ? 'state' : 'states'} not shown</span>`
    : ''
  return `<div class="st-root" data-st-root>
<div class="st-toolbar">
<div class="st-chips" role="group" aria-label="Filter states by prop">${chips}</div>
<div class="st-tools"><span class="st-summary" data-st-summary aria-live="polite">${cases.length} states</span>${omitted}
<label class="st-toggle"><input type="checkbox" data-st-only> Show only problems</label></div>
</div>
<div class="st-flow">${sections}</div>
<p class="st-empty" data-st-empty hidden>No problems found in these states.</p>
</div>`
}

function hasVisibleContent(doc) {
  const body = doc.body
  if (!body) return false
  if (body.textContent.includes(EMPTY_NOTICE)) return false
  if ((body.innerText || '').trim()) return true
  const view = doc.defaultView
  const els = body.querySelectorAll('*')
  for (let i = 0; i < els.length && i < 3000; i++) {
    const el = els[i]
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) continue
    if (/^(IMG|SVG|VIDEO|CANVAS|PICTURE|IFRAME|OBJECT|INPUT|SELECT|TEXTAREA|BUTTON)$/i.test(el.tagName))
      return true
    const cs = view?.getComputedStyle(el)
    if (cs && cs.visibility !== 'hidden' && cs.backgroundImage && cs.backgroundImage !== 'none')
      return true
  }
  return false
}

/**
 * Sizes frames to their content, scales fixed-width frames to fit the card,
 * flags problem cards and wires the toolbar. Returns a cleanup function.
 */
export function bindStates(root) {
  const host = root?.matches?.('[data-st-root]') ? root : root?.querySelector('[data-st-root]')
  if (!host) return () => {}
  const timers = new Set()
  const later = (fn, ms) => {
    const t = setTimeout(() => (timers.delete(t), fn()), ms)
    timers.add(t)
  }
  const cards = [...host.querySelectorAll('[data-st-card]')]
  const frames = []
  const only = host.querySelector('[data-st-only]')
  let filter = ''

  function layout(item) {
    const { frame, stage, viewport, width } = item
    const doc = frame.contentDocument
    const stageW = stage.clientWidth
    if (!stageW) return
    const w = width || stageW
    const s = width ? Math.min(1, stageW / width) : 1
    frame.style.width = w + 'px'
    const body = doc?.body
    // The frame is sized to its content; an inner scrollbar would only
    // steal width and trigger a reflow after measuring.
    if (doc?.documentElement) doc.documentElement.style.overflowY = 'hidden'
    const h = body ? Math.min(Math.max(Math.ceil(body.scrollHeight) + 4, 80), 2400) : 160
    frame.style.height = h + 'px'
    frame.style.transform = s < 1 ? `scale(${s})` : ''
    viewport.style.width = Math.round(w * s) + 'px'
    viewport.style.height = Math.round(h * s) + 'px'
  }

  function check(item) {
    const doc = item.frame.contentDocument
    // Skip the initial about:blank document (and lazy frames not loaded yet).
    if (!doc?.body || doc.readyState !== 'complete' || doc.URL !== 'about:srcdoc') return
    const problems = []
    if (!hasVisibleContent(doc)) problems.push('Renders nothing')
    const el = doc.documentElement
    if (Math.max(el.scrollWidth, doc.body.scrollWidth) > el.clientWidth + 1)
      problems.push('Overflows')
    item.card.classList.toggle('st-problem', problems.length > 0)
    item.flags.innerHTML = problems.map((p) => `<span class="st-flag">${p}</span>`).join('')
    item.checked = true
    refresh()
  }

  const settle = (item) => {
    layout(item)
    check(item)
  }

  for (const card of cards) {
    const frame = card.querySelector('iframe')
    if (!frame) continue
    const item = {
      card,
      frame,
      stage: card.querySelector('[data-st-stage]'),
      viewport: card.querySelector('[data-st-viewport]'),
      flags: card.querySelector('[data-st-flags]'),
      width: Number(card.dataset.stWidth) || null,
    }
    item.onload = () => {
      settle(item)
      // Theme fonts are inlined but still swap in after load.
      item.frame.contentDocument?.fonts?.ready.then(() => frames.includes(item) && settle(item))
      later(() => settle(item), 400)
    }
    frame.addEventListener('load', item.onload)
    layout(item)
    frames.push(item)
  }

  // Cards change width with the window: rescale and re-measure.
  let raf = 0
  const ro =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          cancelAnimationFrame(raf)
          raf = requestAnimationFrame(() => frames.forEach((f) => f.checked && settle(f)))
        })
      : null
  frames.forEach((f) => ro?.observe(f.stage))

  function refresh() {
    const problemCards = cards.filter((c) => c.classList.contains('st-problem'))
    const n = problemCards.length
    const summary = host.querySelector('[data-st-summary]')
    if (summary)
      summary.textContent = `${cards.length} ${cards.length === 1 ? 'state' : 'states'}, ${n} ${n === 1 ? 'problem' : 'problems'}`
    for (const chip of host.querySelectorAll('[data-st-chip]')) {
      const key = chip.dataset.stChip
      const count = key
        ? problemCards.filter((c) => c.closest('[data-st-group]')?.dataset.stGroup === key).length
        : n
      chip.querySelector('[data-st-chip-problems]').textContent = count
        ? ` · ${count} ${count === 1 ? 'problem' : 'problems'}`
        : ''
      chip.classList.toggle('st-chip-has-problems', count > 0)
    }
    apply()
  }

  function apply() {
    const onlyProblems = !!only?.checked
    let visible = 0
    for (const section of host.querySelectorAll('[data-st-group]')) {
      const inFilter = !filter || section.dataset.stGroup === filter
      let shown = 0
      for (const card of section.querySelectorAll('[data-st-card]')) {
        const show = inFilter && (!onlyProblems || card.classList.contains('st-problem'))
        card.hidden = !show
        if (show) shown++
      }
      section.hidden = shown === 0
      visible += shown
    }
    const empty = host.querySelector('[data-st-empty]')
    if (empty) empty.hidden = visible > 0 || !onlyProblems
    // Revealed cards were laid out while hidden at zero width.
    frames.forEach((f) => !f.card.hidden && f.checked && layout(f))
  }

  const onClick = (e) => {
    const chip = e.target.closest?.('[data-st-chip]')
    if (!chip || !host.contains(chip)) return
    filter = chip.dataset.stChip
    for (const c of host.querySelectorAll('[data-st-chip]'))
      c.setAttribute('aria-pressed', String(c === chip))
    apply()
  }
  host.addEventListener('click', onClick)
  only?.addEventListener('change', apply)
  // A frame that loaded before binding fires no load event: catch it later.
  later(() => frames.forEach((f) => !f.checked && settle(f)), 1500)
  refresh()

  return () => {
    host.removeEventListener('click', onClick)
    only?.removeEventListener('change', apply)
    frames.forEach((f) => f.frame.removeEventListener('load', f.onload))
    frames.length = 0
    ro?.disconnect()
    cancelAnimationFrame(raf)
    timers.forEach(clearTimeout)
    timers.clear()
  }
}
