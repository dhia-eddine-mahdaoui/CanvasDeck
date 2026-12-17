import { parse } from 'yaml'

function read(raw) {
  try {
    return (typeof raw === 'string' ? parse(raw) : raw) || {}
  } catch {
    return {}
  }
}

function chain({ themes = [], theme } = {}) {
  const selected = themes.find((t) => t.path === theme) ?? themes[0]
  const result = [],
    seen = new Set()
  for (let t = selected; t && !seen.has(t);) {
    seen.add(t)
    const info = read(t.info)
    result.unshift({ t, info })
    const base = info['base theme']
    t = base && themes.find((x) => x.id === base)
  }
  return result
}

function local(url, owner, path, list) {
  if (!owner || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(url)) return
  let raw = url.split(/[?#]/)[0]
  try {
    raw = decodeURIComponent(raw)
  } catch {
    return
  }
  raw = raw.replaceAll('\\', '/')
  const rooted = raw.match(
    /^(?:\/.*?\/|\/)?themes\/(?:[^/]+\/)*?([^/]+)\/(.+)$/,
  )
  if (rooted) {
    for (const { t } of list) {
      const folder = t.path?.replaceAll('\\', '/').split('/').pop() || t.id
      const marker = '/' + folder + '/'
      const pos = ('/' + raw).indexOf(marker)
      if (pos !== -1) return [t, ('/' + raw).slice(pos + marker.length)]
    }
    return
  }
  const parts = raw.startsWith('/') ? [] : path.split('/').slice(0, -1)
  for (const part of raw.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (!parts.length) return
      parts.pop()
    } else parts.push(part)
  }
  return [owner, parts.join('/')]
}

const allowed =
  /^data:(?:image\/(?:png|gif|jpe?g|webp|avif|svg\+xml|x-icon)|font\/[\w.-]+|application\/(?:font-[\w.-]+|x-font-[\w.-]+|octet-stream))[,;]/i
function asset(url, t, path, list) {
  if (/^#[\w.-]+$/.test(url) || allowed.test(url)) return url
  const [theme, key] = local(url, t, path, list) || []
  const raw = theme?.files?.[key]
  if (typeof raw !== 'string') return ''
  const fragment = url.match(/#[\w.-]+$/)?.[0] || ''
  if (allowed.test(raw)) return raw + fragment
  if (/\.svg$/i.test(key))
    return 'data:image/svg+xml,' + encodeURIComponent(raw) + fragment
  return ''
}

const imports =
  /@import\s+(?:url\(\s*)?(?:"([^"]+)"|'([^']+)'|([^\s;)]+))\s*\)?\s*([^;]*);/gi
const urls = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi
function rewrite(css, t, path, list) {
  return css.replace(urls, (_, a, b, c) => {
    const value = asset((a ?? b ?? c).trim(), t, path, list)
    return (
      'url("' +
      (value || 'data:,').replace(/["\\\r\n<>]/g, encodeURIComponent) +
      '")'
    )
  })
}

export function projectCss(context = {}, component) {
  const list = chain(context)
  const current = list.at(-1)?.t
  const output = [],
    seen = new Set(),
    loaded = new Set()
  const libraries = new Map(
    list.map(({ t }) => [t, read(t.librariesYaml ?? t.libraries_yaml)]),
  )
  function sheet(t, path, raw, media = '', depth = 0) {
    const text = raw ?? t?.styles?.[path]
    if (typeof text !== 'string' || !text.trim() || depth > 40) return ''
    const key = JSON.stringify([t?.path, path, media])
    if (seen.has(key) && raw === undefined) return ''
    seen.add(key)
    const body = text.replace(imports, (_, a, b, c, condition) => {
      const ref = local(a ?? b ?? c, t, path, list)
      return ref ? sheet(...ref, undefined, condition.trim(), depth + 1) : ''
    })
    const css = rewrite(body, t, path, list)
    return media && media !== 'all'
      ? '@media ' + media + '{\n' + css + '\n}'
      : css
  }
  function library(owner, id) {
    if (typeof id !== 'string') return
    const [provider, name] = id.includes('/') ? id.split('/') : [owner.id, id]
    const t = list.find((x) => x.t.id === provider)?.t
    const lib = libraries.get(t)?.[name]
    if (!lib || loaded.has(lib)) return
    loaded.add(lib)
    if (Array.isArray(lib.dependencies))
      lib.dependencies.forEach((x) => library(t, x))
    for (const group of ['base', 'layout', 'component', 'state', 'theme']) {
      const entries = Object.entries(lib.css?.[group] || {})
      entries.sort((a, b) => (a[1]?.weight || 0) - (b[1]?.weight || 0))
      for (const [path, options] of entries) {
        const ref = local(path, t, '', list)
        if (ref && options !== false)
          output.push(sheet(...ref, undefined, options?.media))
      }
    }
  }
  if (!context.customOnly)
    for (const { t, info } of list) {
      const before = output.length
      if (Array.isArray(info.libraries))
        info.libraries.forEach((id) => library(t, id))
      if (!output.slice(before).some(Boolean)) {
        if (t.css) output.push(sheet(t, '', t.css))
        else if (!info.libraries?.length) {
          // A standalone theme may ship a compiled sheet without Drupal metadata.
          for (const path of Object.keys(t.styles || {}))
            if (
              !path.startsWith('components/') &&
              /(?:^|\/)(?:global|main|base|styles?|app|theme|bundle|tokens|variables)(?:\.min)?\.css$/i.test(
                path,
              )
            )
              output.push(sheet(t, path))
        }
      }
    }
  function componentPath(t, c) {
    const name = c.path && c.name ? c.name : c.slug || c.name
    const keys = Object.keys(t?.styles || {})
    return (
      keys.find(
        (x) => x.startsWith('components/') && x.endsWith('/' + name + '.css'),
      ) || 'components/' + name + '/' + name + '.css'
    )
  }
  if (!context.customOnly)
    for (const { t } of list) {
      for (const c of t.components || []) {
        if (
          component &&
          t === current &&
          ((component.path && component.path === c.path) ||
            (c.slug || c.name) === (component.slug || component.name))
        )
          continue
        output.push(
          sheet(
            t,
            componentPath(t, c),
            t.styles?.[componentPath(t, c)] ?? c.css,
          ),
        )
      }
    }
  if (component)
    output.push(
      sheet(
        current,
        componentPath(current, component),
        component.original?.css === component.css && component.path
          ? (current?.styles?.[componentPath(current, component)] ??
              component.css)
          : (component.css ?? ''),
      ),
    )
  return [...new Set(output.filter(Boolean))]
    .join('\n')
    .replace(/<\/style/gi, '\\3c /style')
}

export function previewMarkup(html, context = {}) {
  const list = chain(context),
    t = list.at(-1)?.t
  const template = (
    globalThis.document ?? new DOMParser().parseFromString('', 'text/html')
  ).createElement('template')
  template.innerHTML = html
  const root = template.content
  root
    .querySelectorAll(
      'script,meta,base,link,iframe,frame,object,embed,portal,animate,animateMotion,animateTransform,set,foreignObject,template,noscript',
    )
    .forEach((el) => el.remove())
  for (const el of root.querySelectorAll('*')) {
    if (el.localName === 'style')
      el.textContent = rewrite(
        el.textContent.replace(imports, ''),
        t,
        '',
        list,
      ).replace(/<\/style/gi, '\\3c /style')
    for (const a of [...el.attributes]) {
      const name = a.localName.toLowerCase()
      if (name === 'style') a.value = rewrite(a.value, t, '', list)
      else if (name === 'src' || name === 'poster' || name === 'href') {
        const value = asset(a.value, t, '', list)
        if (
          value &&
          (name !== 'href' || ['image', 'use'].includes(el.localName))
        )
          a.value = value
        else el.removeAttributeNode(a)
      } else if (
        /^(on|action|formaction|target|srcdoc|srcset|ping|background|autofocus)/i.test(
          name,
        )
      )
        el.removeAttributeNode(a)
    }
  }
  return template.innerHTML
}
