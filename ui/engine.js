import { projectCss, previewMarkup } from './theme.js'
export { projectCss, previewMarkup }
import { parse, stringify } from 'yaml'
import Twig from 'twig'

const pretty = (key) =>
  key.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase())
const slugify = (name) =>
  String(name)
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
    .replace(/-$/, '') || 'component'
const field = (value, type = 'string', extra = {}) => ({
  type,
  examples: [value],
  ...extra,
})
function component(name, fields, twig, css, required = []) {
  const slug = slugify(name)
  const properties = Object.fromEntries(
    Object.entries(fields).map(([key, data]) => [
      key,
      { title: pretty(key), ...data },
    ]),
  )
  const yaml = stringify({
    name,
    status: 'stable',
    props: {
      type: 'object',
      ...(required.length ? { required } : {}),
      properties,
    },
  })
  return { name, slug, yaml, twig, css }
}
export function parseFields(yaml) {
  const props = parse(yaml)?.props
  return Object.entries(props?.properties || {}).map(([key, p]) => {
    const type = Array.isArray(p?.type)
      ? p.type.find((t) => t !== 'null')
      : p?.type
    const choices =
      type === 'string' &&
      Array.isArray(p?.enum) &&
      p.enum.every((v) => typeof v === 'string')
        ? p.enum
        : []
    return {
      key,
      choices,
      title: p?.title || pretty(key),
      type,
      required: !!props.required?.includes?.(key),
      value:
        p?.examples?.[0] ??
        p?.default ??
        choices[0] ??
        { boolean: false, integer: 0, number: 0 }[type] ??
        '',
    }
  })
}
// Drupal templates use Twig 3 features and Drupal extensions that twig.js
// lacks: arrow functions, filter/map/reduce, the Attribute object, |t,
// |clean_class, |without, {% trans %} and helpers such as attach_library().
// Without them a real theme component fails to compile and the preview stays
// blank, so the preview engine adds close-enough versions of each.
const escapeHtml = (v) =>
  String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
const markup = (html) => Object.assign(new String(html), { twigMarkup: true })
const plain = (v) => (v instanceof String ? v.toString() : v)
const truthy = (v) => {
  v = plain(v)
  if (Array.isArray(v)) return v.length > 0
  return !(v == null || v === false || v === '' || v === 0 || v === '0')
}
const pairs = (v) =>
  Array.isArray(v)
    ? v.map((x, i) => [i, x])
    : v && typeof v === 'object'
      ? Object.entries(v).filter(([k]) => k !== '_keys')
      : []
const rebuild = (v, list) =>
  Array.isArray(v) ? list.map(([, x]) => x) : Object.fromEntries(list)
const cleanClass = (v) =>
  String(plain(v) ?? '')
    .toLowerCase()
    .replace(/[ _/[]/g, '-')
    .replace(/]/g, '')
    .replace(/[^a-z0-9_-]/g, '')

class Attribute {
  constructor(values = {}) {
    this.twigMarkup = true
    this.storage = {}
    if (values instanceof Attribute) values = values.storage
    for (const [k, v] of pairs(values)) this.setAttribute(k, v)
  }
  addClass(...names) {
    const list = Array.isArray(this.storage.class) ? this.storage.class : []
    for (const n of names.flat(Infinity))
      for (const c of String(plain(n) ?? '').split(/\s+/))
        if (c && !list.includes(c)) list.push(c)
    this.storage.class = list
    return this
  }
  removeClass(...names) {
    const drop = names.flat(Infinity).map(String)
    if (Array.isArray(this.storage.class))
      this.storage.class = this.storage.class.filter((c) => !drop.includes(c))
    return this
  }
  hasClass(name) {
    return (this.storage.class || []).includes(name)
  }
  setAttribute(name, value) {
    if (name === 'class') {
      this.storage.class = []
      return this.addClass(value)
    }
    this.storage[name] = Array.isArray(value) ? value.map(plain) : plain(value)
    return this
  }
  removeAttribute(...names) {
    for (const n of names.flat(Infinity)) delete this.storage[n]
    return this
  }
  hasAttribute(name) {
    return Object.hasOwn(this.storage, name)
  }
  getClass() {
    return this.storage.class || []
  }
  toString() {
    return Object.entries(this.storage)
      .map(([k, v]) =>
        v === false || v == null || (Array.isArray(v) && !v.length)
          ? ''
          : v === true
            ? ' ' + escapeHtml(k)
            : ` ${escapeHtml(k)}="${escapeHtml(Array.isArray(v) ? v.join(' ') : v)}"`,
      )
      .join('')
  }
}

// Arrow functions are rewritten to a marker string before twig.js parses the
// template; the filters below turn the marker back into a callable. Bodies see
// the arrow's own parameters plus the template's top-level variables.
const lambdas = [],
  lambdaIds = new Map()
let scope = {}
const ARROW = '__canvasdeck_arrow_'
function lambda(params, body) {
  const key = params.join(',') + '=>' + body
  if (!lambdaIds.has(key)) {
    const tpl = Twig.twig({
      data: '{{ __canvasdeck_return(' + shortTernary(body) + ') }}',
      rethrow: true,
    })
    lambdas.push((...args) => {
      let out
      tpl.render({
        ...scope,
        ...Object.fromEntries(params.map((p, i) => [p, args[i]])),
        __canvasdeck_return: (v) => {
          out = v
          return ''
        },
      })
      return out
    })
    lambdaIds.set(key, lambdas.length - 1)
  }
  return `'${ARROW}${lambdaIds.get(key)}'`
}
const callable = (v) => {
  const m =
    typeof plain(v) === 'string' && plain(v).match(/^__canvasdeck_arrow_(\d+)$/)
  if (m) return lambdas[+m[1]]
  if (typeof v === 'function') return v
  return null
}
// Index just past the quoted string that starts at i.
function skipString(s, i) {
  const q = s[i]
  for (i++; i < s.length && s[i] !== q; i++) if (s[i] === '\\') i++
  return i + 1
}
function rewriteArrows(code) {
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '"' || code[i] === "'") {
      i = skipString(code, i) - 1
      continue
    }
    if (code[i] !== '=' || code[i + 1] !== '>') continue
    // Parameters: `x` or `(x, y)` directly before the arrow.
    let start = i
    while (start > 0 && /\s/.test(code[start - 1])) start--
    let params
    if (code[start - 1] === ')') {
      const open = code.lastIndexOf('(', start - 1)
      if (open < 0) continue
      params = code
        .slice(open + 1, start - 1)
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)
      start = open
    } else {
      const m = code.slice(0, start).match(/([A-Za-z_]\w*)$/)
      if (!m) continue
      params = [m[1]]
      start -= m[1].length
    }
    // Body: up to the first unmatched closing bracket or top-level comma.
    let end = i + 2,
      depth = 0
    for (; end < code.length; end++) {
      const c = code[end]
      if (c === '"' || c === "'") {
        end = skipString(code, end) - 1
        continue
      }
      if ('([{'.includes(c)) depth++
      else if (')]}'.includes(c)) {
        if (!depth) break
        depth--
      } else if (c === ',' && !depth) break
    }
    const body = rewriteArrows(code.slice(i + 2, end).trim())
    const marker = lambda(params, body)
    code = code.slice(0, start) + marker + code.slice(end)
    i = start + marker.length - 1
  }
  return code
}
// End of the expression that starts at i: the first top-level comma or
// unmatched closing bracket.
function segmentEnd(code, i) {
  let depth = 0
  for (; i < code.length; i++) {
    const c = code[i]
    if (c === '"' || c === "'") {
      i = skipString(code, i) - 1
      continue
    }
    if ('([{'.includes(c)) depth++
    else if (')]}'.includes(c)) {
      if (!depth) break
      depth--
    } else if (c === ',' && !depth) break
  }
  return i
}
// Twig allows `cond ? 'x'` without an else branch; twig.js misparses it.
function shortTernary(code) {
  const marks = []
  for (let i = 0; i < code.length; i++) {
    const c = code[i]
    if (c === '"' || c === "'") i = skipString(code, i) - 1
    else if (c === '?') {
      if (code[i + 1] === '?') i++
      else if (!/^\s*:/.test(code.slice(i + 1))) marks.push(i)
    }
  }
  for (const q of marks.reverse()) {
    const end = segmentEnd(code, q + 1)
    let questions = 0,
      colons = 0,
      depth = 0
    for (let i = q + 1; i < end; i++) {
      const c = code[i]
      if (c === '"' || c === "'") i = skipString(code, i) - 1
      else if ('([{'.includes(c)) depth++
      else if (')]}'.includes(c)) depth--
      else if (
        !depth &&
        c === '?' &&
        code[i + 1] !== '?' &&
        code[i - 1] !== '?'
      )
        questions++
      else if (!depth && c === ':' && code[i - 1] !== '?') colons++
    }
    if (colons <= questions) {
      let at = end
      while (at > q + 1 && /\s/.test(code[at - 1])) at--
      code = code.slice(0, at) + " : ''" + code.slice(at)
    }
  }
  return code
}
function drupalSource(source) {
  return source
    .replace(
      /{%-?\s*trans\b[^%]*%}([\s\S]*?){%-?\s*endtrans\s*-?%}/g,
      (_, text) => text.split(/{%-?\s*plural\b/)[0],
    )
    .replace(
      /({{|{%)([\s\S]*?)(}}|%})/g,
      (_, open, code, close) =>
        open +
        shortTernary(code.includes('=>') ? rewriteArrows(code) : code) +
        close,
    )
}

const translate = (v, args) => {
  let s = String(plain(v) ?? '')
  for (const [k, x] of pairs(args?.[0]))
    s = s
      .split(k)
      .join(k[0] === '@' || k[0] === '%' ? escapeHtml(plain(x)) : plain(x))
  return s
}
const filters = {
  filter(v, [f]) {
    const fn = callable(f) || truthy
    return rebuild(
      v,
      pairs(v).filter(([k, x]) => truthy(fn(x, k))),
    )
  },
  map(v, [f]) {
    const fn = callable(f) || ((x) => x)
    return rebuild(
      v,
      pairs(v).map(([k, x]) => [k, fn(x, k)]),
    )
  },
  reduce(v, [f, initial = null]) {
    const fn = callable(f)
    return pairs(v).reduce((acc, [k, x]) => (fn ? fn(acc, x, k) : acc), initial)
  },
  find(v, [f]) {
    const fn = callable(f)
    return pairs(v).find(([k, x]) => fn && truthy(fn(x, k)))?.[1] ?? null
  },
  t: translate,
  trans: translate,
  placeholder: (v) =>
    markup(`<em class="placeholder">${escapeHtml(plain(v) ?? '')}</em>`),
  clean_class: cleanClass,
  clean_id: cleanClass,
  clean_unique_id: cleanClass,
  render: (v) => v,
  add_suggestion: (v) => v,
  format_date: (v) => v,
  safe_join: (v, [sep = '']) =>
    markup(
      pairs(v)
        .map(([, x]) =>
          x?.twigMarkup ? String(x) : escapeHtml(plain(x) ?? ''),
        )
        .join(sep),
    ),
  without(v, keys = []) {
    const drop = keys.flat(Infinity).map(String)
    if (v instanceof Attribute) {
      const copy = new Attribute(v)
      copy.removeAttribute(drop)
      return copy
    }
    return rebuild(
      v,
      pairs(v).filter(([k]) => !drop.includes(String(k))),
    )
  },
  add_class: (v) => v,
  set_attribute: (v) => v,
}
for (const [name, fn] of Object.entries(filters))
  Twig.extendFilter(name, (v, params = []) => fn(v, params || []))
const functions = {
  create_attribute: (values) => new Attribute(values || {}),
  attach_library: () => '',
  active_theme: () => '',
  active_theme_path: () => '',
  path: () => '#',
  url: () => '#',
  file_url: (v) => v ?? '',
  link: (text) => text ?? '',
  // Twig Tweak: site content is unavailable, so these render placeholders.
  drupal_title: () => 'Page title',
  drupal_url: () => '#',
  drupal_link: (text) => text ?? '',
  drupal_menu: () => '',
  drupal_block: () => '',
  drupal_region: () => '',
  drupal_entity: () => '',
  drupal_entity_form: () => '',
  drupal_field: () => '',
  drupal_view: () => '',
  drupal_view_result: () => [],
  drupal_image: () => '',
  drupal_token: () => '',
  drupal_config: () => null,
  drupal_dump: () => '',
  drupal_messages: () => '',
  drupal_breadcrumb: () => '',
  drupal_breakpoint: () => '',
  drupal_contextual_links: () => '',
}
for (const [name, fn] of Object.entries(functions))
  Twig.extendFunction(name, fn)

// Includes, embeds and source() resolve against the scanned theme files:
// `themes/custom/drp/x.svg`, `@drp/x.html.twig`, `drp:card` and paths
// relative to the theme. Each resolved file is registered once under an ID
// scoped to a single compilation. Nested includes can change independently.
const registered = new Map()
const ids = new Map()
let registry
Twig.extend((internals) => {
  registry = internals.Templates.registry
  // Dynamic templates may never fall through to Twig's HTTP or filesystem loaders.
  internals.Templates.loaders = Object.create(null)
})
function resolveTemplate(name, themes = [], current) {
  name = String(name).replace(/^\/+/, '')
  const byId = (id) => themes.find((t) => t.id === id)
  const file = (t, rel) => t?.files?.[rel]
  let m
  if ((m = name.match(/^([a-z0-9_]+):([a-z0-9_-]+)$/i))) {
    const c = byId(m[1])?.components?.find((x) => x.name === m[2])
    return c?.twig
  }
  if ((m = name.match(/^@([a-z0-9_]+)\/(.+)$/i))) {
    const t = byId(m[1])
    return file(t, 'templates/' + m[2]) ?? file(t, m[2])
  }
  if ((m = name.match(/(?:^|\/)themes\/(?:[^/]+\/)*?([a-z0-9_]+)\/(.+)$/i))) {
    for (const t of themes)
      if (t.id === m[1] || t.path?.split('/').pop() === m[1]) {
        const found = file(t, m[2])
        if (found !== undefined) return found
      }
  }
  const own = current ? themes.find((t) => t.path === current) : themes[0]
  return file(own, name) ?? file(own, 'templates/' + name)
}
function registerTemplate(name, context) {
  const source = resolveTemplate(name, context.themes, context.theme)
  if (!ids.has(name)) ids.set(name, '__canvasdeck_tpl_' + ids.size)
  const id = ids.get(name)
  if (!registered.has(id)) {
    // Registered before compiling so a template that includes itself ends.
    registered.set(id, source ?? '')
    try {
      compileInclude(id, name, source, context)
    } catch (e) {
      registered.delete(id)
      throw new Error(name + ': ' + e.message)
    }
  }
  return id
}
function compileInclude(id, name, source, context) {
  Twig.twig({
    id,
    data:
      source === undefined
        ? ''
        : /\.svg$/i.test(name)
          ? source
              .replace(/<\?xml[^>]*>/, '')
              .replace(/{[{%#]/g, (s) => `{{ '${s}' }}`)
          : prepare(source, context),
    autoescape: true,
    rethrow: true,
    allowInlineIncludes: true,
  })
}
const quoted = /^\s*(["'])((?:\\.|(?!\1).)*)\1/
function rewriteIncludes(code, context) {
  // Tags: include/embed/extends/import/from followed by a literal name.
  const tag = code.match(/^(\s*-?\s*)(include|embed|extends|import|from)(\s+)/)
  if (tag) {
    let rest = code.slice(tag[0].length)
    const lit = rest.match(quoted)
    if (lit) {
      const id = registerTemplate(lit[2], context)
      rest = `'${id}'` + rest.slice(lit[0].length)
      // Twig allows `only` without `with`; twig.js does not.
      if (
        tag[2] === 'include' &&
        /^\s*'[^']*'(\s+ignore missing)?\s+only\s*-?\s*$/.test(rest)
      )
        rest = rest.replace(/\s+only(\s*-?\s*)$/, ' with {} only$1')
      code = tag[0] + rest
    }
  }
  // Functions: include('name', ...) and source('name').
  return code.replace(
    /\b(include|source)\(\s*(["'])((?:\\.|(?!\2).)*)\2/g,
    (_, fn, q, name) =>
      `__canvasdeck_${fn}('${registerTemplate(name, context)}'`,
  )
}
function prepare(source, context = {}) {
  return drupalSource(source).replace(
    /{%([\s\S]*?)%}|{{([\s\S]*?)}}/g,
    (m, block, expr) =>
      block !== undefined
        ? '{%' + rewriteIncludes(block, context) + '%}'
        : '{{' + rewriteIncludes(expr, context) + '}}',
  )
}
Twig.extendFunction(
  '__canvasdeck_include',
  (id, vars = {}, withContext = true) =>
    markup(
      Twig.twig({ ref: id }).render({
        ...(withContext === false ? {} : scope),
        ...Object.fromEntries(pairs(vars)),
      }),
    ),
)
Twig.extendFunction('__canvasdeck_source', (id) =>
  markup(registered.get(id) ?? ''),
)

function compile(source, context = {}) {
  for (const id of ids.values()) delete registry[id]
  ids.clear()
  registered.clear()
  return Twig.twig({
    data: prepare(source, context),
    autoescape: true,
    rethrow: true,
    allowInlineIncludes: true,
  })
}
export function validate(c, context = {}) {
  const issues = []
  try {
    const doc = parse(c.yaml),
      props = doc?.props,
      defs = props?.properties
    if (!doc?.name?.trim?.()) issues.push('Add a component name in YAML.')
    if (
      props?.type !== 'object' ||
      !defs ||
      typeof defs !== 'object' ||
      Array.isArray(defs) ||
      // A slot-only container (props: {properties: {}} plus slots) is valid.
      (!Object.keys(defs).length && !doc?.slots)
    )
      issues.push('Define props as an object with editable properties.')
    if (props?.required !== undefined && !Array.isArray(props.required))
      issues.push('props.required must be a list.')
    else
      for (const k of props?.required || [])
        if (!Object.hasOwn(defs || {}, k))
          issues.push('Missing required property ' + k + '.')
    for (const { key, type, required } of parseFields(c.yaml)) {
      const p = defs[key]
      if (!/^[a-zA-Z_]\w*$/.test(key))
        issues.push('Use a Twig variable name for ' + key + '.')
      if (!p?.title) issues.push(key + ' needs a title.')
      if (
        !['string', 'boolean', 'number', 'integer'].includes(type) &&
        !p?.$ref
      )
        issues.push(key + ' may need a Canvas-compatible schema or reference.')
      if (required && (!Array.isArray(p?.examples) || p.examples[0] == null))
        issues.push(key + ' needs an example.')
      if (Array.isArray(p?.examples))
        for (const v of p.examples) {
          if (
            (!p.$ref &&
              (type === 'integer'
                ? !Number.isInteger(v)
                : typeof v !== type)) ||
            (Array.isArray(p.enum) && !p.enum.includes(v))
          ) {
            issues.push(key + ' has an example outside its schema.')
            break
          }
        }
    }
  } catch (e) {
    issues.push('YAML: ' + e.message)
  }
  if (!c.twig?.trim()) issues.push('Add Twig markup.')
  else
    try {
      compile(c.twig, context)
    } catch (e) {
      issues.push('Twig: ' + e.message)
    }
  return issues
}
export function generate(prompt = '') {
  const q = prompt.toLowerCase(),
    has = (re) => re.test(q)
  const kind =
    [
      'testimonial',
      'pricing',
      'product',
      'event',
      'profile',
      'article',
      'newsletter',
      'hero',
      'banner',
      'alert',
      'feature',
      'card',
    ].find((k) => q.includes(k)) || 'card'
  const name = pretty(
    prompt.match(/(?:called|named)\s+["']?([\w -]{1,40})/i)?.[1]?.trim() ||
      prompt
        .trim()
        .split(/[,.;\n]/)[0]
        .replace(
          /^(?:(?:build|make|create|design|a|an|the|please|responsive|simple|modern)\s+)+/i,
          '',
        )
        .split(/\s+/)
        .slice(0, 5)
        .join(' ') ||
      kind,
  )
  const slug = slugify(name),
    s = '.' + slug
  const dark = has(/dark|black|night/),
    horizontal =
      has(/horizontal|side.by.side|split|two.column|media left|hero|banner/) &&
      !has(/vertical|stacked/)
  const colors = {
    purple: '#713ac2',
    violet: '#6941c6',
    green: '#127555',
    red: '#b42338',
    orange: '#ba4800',
    blue: '#2055bd',
    teal: '#007574',
    pink: '#b42575',
    yellow: '#956300',
  }
  const accent =
    q.match(/#(?:[\da-f]{6}|[\da-f]{3})\b/)?.[0] ||
    Object.entries(colors).find(([k]) => q.includes(k))?.[1] ||
    '#3854bc'
  const fields = {},
    parts = []
  function add(key, value, tag = 'p') {
    fields[key] = field(value)
    parts.push(
      '<' +
        tag +
        ' class="' +
        slug +
        '__' +
        key +
        '">{{ ' +
        key +
        ' }}</' +
        tag +
        '>',
    )
  }
  let media = ''
  if (
    has(/image|photo|avatar|thumbnail|cover|product|portrait|hero/) &&
    !has(/(?:no|without) (?:an? )?(image|photo|avatar)/)
  ) {
    fields.image_url = field('https://example.org/image.jpg', 'string', {
      format: 'uri',
    })
    fields.image_alt = field('Cover')
    media =
      '<div class="' +
      slug +
      '__media">{% if image_url %}<img src="{{ image_url }}" alt="{{ image_alt }}">{% endif %}</div>'
  }
  if (has(/badge|tag|category|eyebrow|label/)) add('badge', 'Featured', 'span')
  if (has(/date|event|published/)) add('date', 'September 24, 2027', 'small')
  add(
    'title',
    prompt.match(/["“]([^"”]+)["”]/)?.[1] ||
      {
        event: 'Design workshop',
        product: 'Studio headphones',
        pricing: 'Professional',
        newsletter: 'The monthly digest',
        profile: 'Sam Rivera',
        testimonial: 'A simpler workflow',
        article: 'Designing for clarity',
        alert: 'Scheduled maintenance',
      }[kind] ||
      name,
    'h2',
  )
  if (has(/subtitle|subheading/)) add('subtitle', 'A closer look', 'h3')
  if (!has(/no description|title only/))
    add(
      'description',
      kind === 'testimonial'
        ? 'Our team can publish updates in minutes.'
        : 'Explore the details and discover what comes next.',
      kind === 'testimonial' ? 'blockquote' : 'p',
    )
  for (const [k, re, v] of [
    ['author', /author|speaker|host|testimonial/, 'Alex Morgan'],
    ['duration', /duration|length|read time/, '12 min'],
    ['location', /location|venue|event/, 'Main hall'],
    ['price', /price|pricing|product/, '$49'],
    ['role', /role|job title|profile/, 'Designer'],
  ])
    if (has(re)) add(k, v, 'small')
  if (
    has(/button|cta|link|action|hero|product|pricing|event|newsletter/) &&
    !has(/no (button|cta|link)/)
  ) {
    fields.link_url = field('https://example.org', 'string', { format: 'uri' })
    fields.link_label = field(
      kind === 'event'
        ? 'Register'
        : kind === 'newsletter'
          ? 'Subscribe'
          : 'Learn more',
    )
    parts.push(
      '{% if link_url %}<a href="{{ link_url }}">{{ link_label }}</a>{% endif %}',
    )
  }
  return component(
    name,
    fields,
    `<article class="${slug}">
  ${media}
  <div class="${slug}__body">
    ${parts.join('\n    ')}
  </div>
</article>`,
    `${s} {
  display: grid;
  ${horizontal && media ? 'grid-template-columns: repeat(auto-fit,minmax(min(100%,260px),1fr));' : ''}
  max-width: ${horizontal ? '960' : '460'}px;
  overflow: hidden;
  border: 1px solid ${dark ? '#414655' : '#dce1eb'};
  border-radius: ${has(/square|sharp/) ? 0 : has(/rounded/) ? 24 : 14}px;
  background: ${dark ? '#171b26' : 'white'};
  color: ${dark ? '#f5f6ff' : '#182035'};
  text-align: ${has(/center/) ? 'center' : 'start'};
  ${has(/shadow/) ? 'box-shadow:0 12px 32px #14173022;' : ''}
}
${s}__media { min-height:180px; background:linear-gradient(125deg,${accent},#cbd9f5); position:relative }
${s} img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover }
${s}__body { padding:${has(/compact/) ? 16 : 32}px; display:grid; gap:14px; align-content:center; justify-items:${has(/center/) ? 'center' : 'start'} }
${s}__body > * { margin:0 }
${s} h2 { font-size:${kind === 'hero' ? 42 : 28}px; line-height:1.15 }
${s}__badge, ${s} a { background:${accent}; color:white; border-radius:8px; padding:10px 18px; text-decoration:none }
${s}__badge { padding:4px 10px; font-size:13px; border-radius:99px }
${s}__price { font-size:24px; font-weight:bold }`,
    ['title'],
  )
}
export function importMarkup(source, kind, name = 'Imported component') {
  const fields = {},
    styles = []
  let twig = source.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_, css) => {
    styles.push(css)
    return ''
  })
  if (!/twig/i.test(kind) && !/{[{%]/.test(twig)) {
    const doc = new DOMParser().parseFromString(twig, 'text/html')
    doc
      .querySelectorAll('script,iframe,base,meta,object,embed,link')
      .forEach((el) => el.remove())
    function bind(base, value) {
      let key = base,
        i = 1
      while (Object.hasOwn(fields, key)) key = base + '_' + ++i
      fields[key] = field(value)
      return '{{ ' + key + ' }}'
    }
    for (const el of doc.body.querySelectorAll('*')) {
      for (const a of [...el.attributes]) {
        if (/^on/i.test(a.name)) el.removeAttribute(a.name)
        else if (
          ['src', 'href', 'alt', 'title', 'placeholder'].includes(a.name) &&
          a.value
        )
          el.setAttribute(a.name, bind(a.name, a.value))
      }
      for (const n of el.childNodes)
        if (n.nodeType === 3 && n.data.trim())
          n.data = n.data.replace(
            n.data.trim(),
            bind(
              /^H\d$/.test(el.tagName)
                ? 'title'
                : /^(A|BUTTON)$/.test(el.tagName)
                  ? 'label'
                  : 'text',
              n.data.trim(),
            ),
          )
    }
    twig = doc.body.innerHTML
  } else
    for (const [, key] of twig.matchAll(/{{-?\s*(\w+)(?!\w|\s*\()/g)) {
      if (!['attributes', 'true', 'false', 'null'].includes(key))
        fields[key] = field(pretty(key))
    }
  return component(name, fields, twig, styles.join('\n'))
}
export function fromFigma(json, name) {
  const data = typeof json === 'string' ? JSON.parse(json) : json
  let root =
    data.document || Object.values(data.nodes || {})[0]?.document || data
  while (['DOCUMENT', 'CANVAS'].includes(root?.type))
    root = root.children?.find((n) => n.visible !== false)
  if (!root?.type) throw Error('Expected a Figma node or file response.')
  name = name || root.name || 'Figma frame'
  const fields = {},
    css = [],
    prefix = 'fig-' + slugify(name)
  let i = 0
  function visit(n) {
    if (n.visible === false) return ''
    const cls = prefix + '-' + ++i,
      text = n.type === 'TEXT',
      style = n.style || {}
    const fill = n.fills?.find?.(
        (f) => f.visible !== false && f.type === 'SOLID',
      ),
      c = fill?.color
    const rules = ['box-sizing:border-box', 'margin:0']
    if (c)
      rules.push(
        (text ? 'color' : 'background') +
          ':rgba(' +
          [c.r, c.g, c.b].map((x) => Math.round(x * 255)).join(',') +
          ',' +
          Number(fill.opacity ?? 1) +
          ')',
      )
    for (const [prop, val] of Object.entries({
      'font-size': style.fontSize,
      'border-radius': n.cornerRadius,
      gap: n.itemSpacing,
      'padding-left': n.paddingLeft,
      'padding-right': n.paddingRight,
      'padding-top': n.paddingTop,
      'padding-bottom': n.paddingBottom,
      'max-width': n.absoluteBoundingBox?.width,
    }))
      if (Number.isFinite(val)) rules.push(prop + ':' + val + 'px')
    if (style.fontWeight) rules.push('font-weight:' + Number(style.fontWeight))
    if (!text)
      rules.push(
        'display:flex',
        'flex-direction:' + (n.layoutMode === 'HORIZONTAL' ? 'row' : 'column'),
        'flex-wrap:wrap',
      )
    css.push('.' + cls + ' { ' + rules.join('; ') + ' }')
    if (text) {
      const key = 'text_' + i
      fields[key] = {
        ...field(n.characters || ''),
        title: n.name || pretty(key),
      }
      return '<p class="' + cls + '">{{ ' + key + ' }}</p>'
    }
    return (
      '<div class="' +
      cls +
      '">\n' +
      (n.children || []).map(visit).join('\n') +
      '\n</div>'
    )
  }
  const twig = visit(root)
  return component(name, fields, twig, css.join('\n'))
}
// Global stylesheets of the component's theme (from its info.yml libraries).
const stubsUsed = new Set()
export function render(c, values = {}, lang = 'en', context = {}) {
  const ar = /^ar/i.test(lang)
  const template = compile(c.twig, context)
  let doc0 = {}
  try {
    doc0 = parse(c.yaml) || {}
  } catch {}
  const defs = doc0.props?.properties || {}
  const vars = {
    attributes: new Attribute(),
    // Slots render as labelled placeholders so containers are visible.
    ...Object.fromEntries(
      Object.entries(doc0.slots || {}).map(([k, s]) => [
        k,
        markup(
          `<div style="border:2px dashed #94a3b8;border-radius:8px;padding:16px;color:#64748b;font:14px system-ui;text-align:center">${escapeHtml(s?.title || pretty(k))} slot</div>`,
        ),
      ]),
    ),
    ...Object.fromEntries(parseFields(c.yaml).map((p) => [p.key, p.value])),
    ...values,
  }
  // Drupal Canvas passes formatted-text props as markup, not escaped text.
  for (const [k, def] of Object.entries(defs))
    if (def?.contentMediaType === 'text/html' && typeof vars[k] === 'string')
      vars[k] = markup(vars[k])
  let html
  stubsUsed.clear()
  // Functions and filters a theme defines in PHP cannot run here: stand in
  // with functions that return nothing and filters that pass values through.
  for (let attempt = 0; ; attempt++) {
    scope = vars
    try {
      html = template.render(vars)
      break
    } catch (e) {
      const m = String(e.message).match(
        /^(\w+) function does not exist|^Unable to find filter (\w+)/,
      )
      if (!m || attempt > 30) throw e
      const name = m[1] || m[2]
      if (m[1]) Twig.extendFunction(name, () => (stubsUsed.add(name), null))
      else Twig.extendFilter(name, (v) => (stubsUsed.add(name), v))
    } finally {
      scope = {}
    }
  }
  const used = [...stubsUsed]
  stubsUsed.clear()
  if (!html.replace(/<!--[\s\S]*?-->/g, '').trim())
    html = `<div style="font:14px/1.5 system-ui;color:#64748b;border:1px dashed #cbd5e1;border-radius:8px;padding:24px;text-align:center">This component rendered no markup with the current values.${used.length ? ` It reads site data through ${used.map((n) => '<code>' + escapeHtml(n) + '</code>').join(', ')}, which only Drupal can provide.` : ''}</div>`
  if (context.skipStyles) return previewMarkup(html, context)
  return `<!DOCTYPE html><html lang="${ar ? 'ar' : 'en'}" dir="${ar ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'; frame-src 'none'"><style>@layer canvasdeck-preview{body{margin:0;padding:24px;font:16px/1.5 system-ui;overflow-wrap:anywhere}body>*{margin-inline:auto}}img:not([src]){visibility:hidden}
${projectCss(context, c)}
/* The preview frame is sized to its content: no forced scrollbar. */
html{overflow-y:auto!important;scrollbar-gutter:auto!important}</style></head><body>${previewMarkup(html, context)}</body></html>`
}
