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
    return {
      key,
      title: p?.title || pretty(key),
      type,
      required: !!props.required?.includes?.(key),
      value:
        p?.examples?.[0] ??
        p?.default ??
        { boolean: false, integer: 0, number: 0 }[type] ??
        '',
    }
  })
}
function compile(source) {
  return Twig.twig({
    data: source,
    autoescape: true,
    rethrow: true,
    allowInlineIncludes: false,
  })
}
export function validate(c) {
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
      !Object.keys(defs).length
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
      compile(c.twig)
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
export function render(c, values = {}, lang = 'en') {
  const ar = /^ar/i.test(lang)
  const markup = compile(c.twig).render({
    ...Object.fromEntries(parseFields(c.yaml).map((p) => [p.key, p.value])),
    ...values,
  })
  const doc = new DOMParser().parseFromString(markup, 'text/html')
  doc
    .querySelectorAll(
      'script,meta,base,link,iframe,frame,object,embed,portal,animate,animateTransform,set,foreignObject',
    )
    .forEach((el) => el.remove())
  for (const el of doc.querySelectorAll('*'))
    for (const attr of [...el.attributes]) {
      if (
        /^(on|href|xlink:href|action|formaction|target|srcdoc|srcset|ping)/i.test(
          attr.name,
        ) ||
        (attr.name === 'src' &&
          !/^data:image\/(png|jpeg|webp|gif);base64,/i.test(attr.value))
      )
        el.removeAttribute(attr.name)
    }
  return `<!DOCTYPE html><html lang="${ar ? 'ar' : 'en'}" dir="${ar ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'; frame-src 'none'"><style>body{margin:0;padding:24px;font:16px/1.5 system-ui;overflow-wrap:anywhere}body>*{margin-inline:auto}img:not([src]){visibility:hidden}
${c.css.replace(/</g, '\\3c ')}</style></head><body>${doc.body.innerHTML}</body></html>`
}
