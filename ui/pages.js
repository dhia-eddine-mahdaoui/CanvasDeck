import { projectCss, previewMarkup, render } from './engine.js'

// Only the sanitized body is saved. Never store an authenticated URL,
// Drupal form tokens, live frames or executable page code.
function snapshot(html, context) {
  const fragment = document.createElement('template')
  fragment.innerHTML = html
  const original = fragment.content
  const name =
    original.querySelector('title,h1')?.textContent.trim().slice(0, 120) ||
    'Canvas page'
  original
    .querySelectorAll(
      'title,input[type=hidden],input[type=password],script,template,noscript',
    )
    .forEach((n) => n.remove())
  original.querySelectorAll('input,textarea,option').forEach((n) => {
    n.removeAttribute('value')
    if (n.localName === 'textarea') n.textContent = ''
  })
  const clean = previewMarkup(fragment.innerHTML, context)
  if (!clean.trim())
    throw Error(
      'No rendered content was found. Use the public page rather than the editor URL.',
    )
  return {
    id: crypto.randomUUID(),
    name,
    html: clean,
    placements: [],
    theme: context.theme,
    lang: html.match(/<html[^>]* lang=["']ar/i) ? 'ar' : 'en',
  }
}
const policy =
  "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-src 'none'"
export function pageStudio({
  project,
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
}) {
  const pages = (project.pages ??= [])
  let page = pages.find((x) => x.id === project.pageId) || pages[0],
    width = 'auto',
    selected = null,
    dragging = null
  const themes = scan?.themes || []
  const context = () => ({ themes, theme: page?.theme ?? activeTheme() })
  const items = [
    ...project.drafts.map((c) => ({ c, key: 'draft:' + c.id, label: 'Draft' })),
    ...themes.flatMap((t) =>
      t.components.map((c) => ({
        c: { ...c, theme: t.path },
        key: 'source:' + c.path,
        label: t.name,
      })),
    ),
  ]
  if (draft) items.sort((a, b) => Number(b.c === draft) - Number(a.c === draft))
  const dev = scan?.development || scan?.environment
  const suffix = { Docksal: 'docksal.site', DDEV: 'ddev.site' }[dev]
  const folder = project.root
    ?.replaceAll('\\', '/')
    .split('/')
    .filter(Boolean)
    .pop()
  const suggested =
    suffix && /^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$|^[a-z0-9]$/i.test(folder || '')
      ? 'https://' + folder + '.' + suffix + '/'
      : ''
  function openPage() {
    modal(`<div class="stack"><h2>Load a Canvas page</h2>
    <label>Page URL<input id="pageUrl" type="url" value="${esc(suggested)}" placeholder="https://site.example/about"></label>
    <small>${suggested ? esc(dev) + ' address suggested from the project folder. ' : ''}Browse menu links without cookies or load this URL directly.</small>
    <div class="row">${button('browseSite', 'Browse site', 'outline')}${button('loadPage', 'Load snapshot', 'primary')}</div>
    <p id="pageError" role="status"></p>
    <div id="httpChoice" hidden><p>HTTP is unencrypted. Only use this on a trusted development network.</p>${button('localHttp', 'Try local HTTP', 'outline')}</div>
    <div id="siteMenu" hidden><label>Find a linked page<input id="pageSearch" placeholder="Search by name or path"></label><div id="siteLinks"></div></div>
    <label>Or choose saved HTML<input type="file" accept=".html,.htm" id="pageFile"></label>
    <small>Snapshots stay local. Scripts, external assets and form actions are disabled.</small>
    <div class="row">${button('cancel', 'Cancel')}</div></div>`)
    const error = $('pageError'),
      url = $('pageUrl'),
      menu = $('siteMenu'),
      choice = $('httpChoice')
    let version = 0,
      retry,
      listed = []
    function clear() {
      version++
      menu.hidden = choice.hidden = true
      error.textContent = ''
      listed = []
    }
    function showLinks() {
      const query = $('pageSearch').value.trim().toLowerCase()
      const results = listed.filter((x) =>
        (x.name + ' ' + x.path).toLowerCase().includes(query),
      )
      $('siteLinks').innerHTML =
        results
          .map(
            (x, i) =>
              `<button id="siteLink${i}"><strong>${esc(x.name)}</strong><small>${esc(x.path)}</small></button>`,
          )
          .join('') || '<p>No matching pages.</p>'
      results.forEach((x, i) =>
        on('siteLink' + i, () => {
          url.value = x.address
          return read(false, null, x.html)
        }),
      )
    }
    function index(html, base) {
      const doc = document.createElement('template')
      doc.innerHTML = html
      const links = new Map([
        [
          base.href,
          {
            name:
              doc.content
                .querySelector('title,h1')
                ?.textContent.trim()
                .slice(0, 120) || 'Current page',
            path: base.pathname,
            address: base.href,
            html,
          },
        ],
      ])
      for (const anchor of doc.content.querySelectorAll('a[href]')) {
        if (links.size >= 500) break
        let link
        try {
          link = new URL(anchor.getAttribute('href'), base)
        } catch {
          continue
        }
        if (
          link.origin !== base.origin ||
          link.username ||
          link.password ||
          link.search ||
          link.hash ||
          /\.(pdf|zip|jpg|png|svg|docx?)$|^\/(admin|user|system)(\/|$)/i.test(
            link.pathname,
          )
        )
          continue
        const name = anchor.textContent
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 120)
        if (name && !links.has(link.href))
          links.set(link.href, {
            name,
            path: link.pathname,
            address: link.href,
          })
      }
      listed = [...links.values()]
      $('pageSearch').value = ''
      menu.hidden = false
      error.textContent =
        'Choose a page to preview. Only links from this site are shown.'
      showLinks()
    }
    async function read(browse, file, cached) {
      const ticket = ++version
      const current = () =>
        ticket === version && error.isConnected && $('modal').open
      choice.hidden = true
      if (browse) menu.hidden = true
      error.textContent = browse ? 'Looking for pages…' : 'Loading…'
      error.className = ''
      let address
      try {
        if (file?.size > 5242880) throw Error('Choose a file under 5 MiB.')
        if (!file) address = new URL(url.value.trim())
        const raw =
          cached ??
          (file
            ? await file.text()
            : await invoke('page_html', { address: address.href }))
        if (!current()) return
        if (browse) return index(raw, address)
        const next = snapshot(raw, context())
        pages.unshift(next)
        page = next
        project.pageId = page.id
        $('modal').close()
        draw()
        await save()
      } catch (e) {
        if (!current()) return
        error.className = 'error'
        error.textContent = String(e.message || e)
        if (
          address?.protocol === 'https:' &&
          !address.port &&
          !address.search &&
          !address.username &&
          !address.password &&
          /\.(docksal|ddev)\.site$/.test(address.hostname) &&
          /certificate|Cannot connect/i.test(error.textContent)
        ) {
          choice.hidden = false
          retry = () => {
            address.protocol = 'http:'
            url.value = address.href
            return read(browse)
          }
        }
      }
    }
    bind('pageUrl', () => {
      clear()
      $('pageFile').value = ''
    })
    on('pageFile', clear, 'change')
    bind('pageSearch', showLinks)
    on('browseSite', () => {
      $('pageFile').value = ''
      return read(true)
    })
    on('localHttp', () => retry())
    on('loadPage', () => read(false, $('pageFile').files[0]))
  }
  function draw() {
    selected = dragging = null
    const palette = items
      .map(
        ({ c, label }, i) =>
          `<button id="item${i}" class="paletteItem" draggable="true" title="Drag onto the page or click to append">${icon('blocks')}<span>${esc(c.name)}<small>${esc(label)}</small></span>${icon('plus')}</button>`,
      )
      .join('')
    shell(
      'Canvas pages',
      page
        ? `<section class="panel stack pageWork">
  <div class="row">${select(
    'pageId',
    'Snapshot',
    pages.map((x) => [x.id, x.name]),
    page.id,
  )}
  ${
    themes.length
      ? select(
          'pageTheme',
          'Theme',
          themes.map((x) => [x.path, x.name]),
          context().theme,
        )
      : ''
  }
  ${select(
    'pageLang',
    'Language',
    [
      ['en', 'English'],
      ['ar', 'العربية'],
    ],
    page.lang,
  )}
  ${select(
    'pageWidth',
    'Width',
    ['auto', '390', '768', '1440'].map((x) => [
      x,
      x === 'auto' ? 'Fit' : x + ' px',
    ]),
    width,
  )}</div>
  <div class="row"><span class="badge">Local only</span><small id="placementCount"></small>${button('originalPage', 'Show original', 'outline')}${button('undoDrop', 'Undo last')}${button('removePage', 'Remove snapshot', 'danger')}</div>
  <div class="viewport pageView"><div id="surface"><iframe id="pageFrame" sandbox="allow-same-origin" title="Local page preview"></iframe><div id="dropLayer" hidden></div></div></div></section>`
        : `<div class="panel empty"><div class="heroicon">${icon('panels-top-left')}</div><h2>Try components in a real layout</h2><p>Load a rendered Drupal Canvas page, then drag a component into the layout. Your site stays unchanged.</p>${button('firstPage', 'Load page', 'primary', 'plus')}</div>`,
      button('addPage', 'Load page', 'primary', 'plus'),
      `<h3>Components</h3><p>Drag to a position on the page or click to append. Changes stay in this project.</p>
  <input type="search" id="paletteFilter" placeholder="Find components" aria-label="Find components">
  <div class="palette">${palette || '<p>Open a theme or create a draft to add components.</p>'}</div>
  <div id="placed"></div>`,
    )
    on('firstPage', openPage)
    on('addPage', openPage)
    bind('paletteFilter', (v) =>
      items.forEach(
        ({ c }, i) =>
          ($('item' + i).hidden = !c.name
            .toLowerCase()
            .includes(v.toLowerCase())),
      ),
    )
    if (!page) {
      items.forEach((_, i) => on('item' + i, openPage))
      return
    }
    bind('pageId', (id) => {
      project.pageId = id
      page = pages.find((x) => x.id === id)
      draw()
      save()
    })
    bind('pageTheme', (v) => {
      page.theme = v
      paint()
      save()
    })
    bind('pageLang', (v) => {
      page.lang = v
      paint()
      save()
    })
    bind('pageWidth', (v) => {
      width = v
      $('surface').style.width = v === 'auto' ? '100%' : v + 'px'
    })
    on('removePage', () => {
      modal(
        `<h2>Remove this local snapshot?</h2><p>Removes its placements from this project. The original Drupal page is unaffected.</p><div class="row">${button('cancel', 'Cancel')}${button('forget', 'Remove', 'danger')}</div>`,
      )
      on('forget', () => {
        pages.splice(pages.indexOf(page), 1)
        page = pages[0]
        project.pageId = page?.id
        $('modal').close()
        draw()
        save()
      })
    })
    const frame = $('pageFrame'),
      layer = $('dropLayer')
    $('surface').style.width = width === 'auto' ? '100%' : width + 'px'
    let original = false,
      slots = [],
      doc,
      main,
      indicator
    function place(i, pos) {
      if (!doc || original)
        return toast('Show the draft page to add components.')
      page.placements.push({ key: items[i].key, pos, id: crypto.randomUUID() })
      selected = page.placements.at(-1).id
      paint()
      save()
    }
    function target(e) {
      const bounds = frame.getBoundingClientRect()
      const y = e.clientY - bounds.top
      if (y < 34) doc.defaultView.scrollBy(0, -22)
      if (y > bounds.height - 34) doc.defaultView.scrollBy(0, 22)
      let index = slots.findIndex((n) => {
        const box = n.getBoundingClientRect()
        return y < box.top + box.height / 2
      })
      if (index < 0) index = slots.length
      return index
    }
    function end() {
      layer.hidden = true
      dragging = null
      indicator?.remove()
    }
    items.forEach((_, i) => {
      const el = $('item' + i)
      el.onclick = () => place(i, slots.length)
      el.ondragstart = (e) => {
        if (!doc || original) {
          e.preventDefault()
          return
        }
        e.dataTransfer.setData('text/plain', 'CanvasDeck component')
        e.dataTransfer.effectAllowed = 'copy'
        dragging = i
        layer.hidden = false
      }
      el.ondragend = end
    })
    layer.ondragover = (e) => {
      if (dragging === null) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      const idx = target(e),
        box = (slots[idx] || slots.at(-1) || main).getBoundingClientRect()
      indicator ??= doc.createElement('div')
      indicator.style.cssText =
        'position:fixed;pointer-events:none;z-index:2147483647;height:4px;border-radius:4px;background:#3157ff;left:8px;right:8px;top:' +
        Math.max(
          0,
          Math.min(
            frame.clientHeight - 5,
            slots[idx] ? box.top : box.bottom - 4,
          ),
        ) +
        'px'
      doc.body.append(indicator)
    }
    layer.ondrop = (e) => {
      e.preventDefault()
      const i = dragging,
        pos = target(e)
      end()
      if (i !== null) place(i, pos)
    }
    on('originalPage', () => {
      original = !original
      $('originalPage').textContent = original ? 'Show draft' : 'Show original'
      paint()
    })
    on('undoDrop', () => {
      if (page.placements.length) {
        page.placements.pop()
        paint()
        save()
      }
    })
    function updateList() {
      $('placementCount').textContent = page.placements.length + ' added'
      $('placed').innerHTML =
        '<h3>On this page</h3>' +
        page.placements
          .map((entry, i) => {
            const item = items.find((x) => x.key === entry.key)
            return `<div class="placedRow"><strong>${esc(item?.c.name || 'Source unavailable')}</strong><div>${button('up' + i, 'Earlier')}${button('down' + i, 'Later')}${button('remove' + i, 'Remove', 'danger')}</div></div>`
          })
          .join('')
      page.placements.forEach((entry, i) => {
        for (const [prefix, delta] of [
          ['up', -1],
          ['down', 1],
        ])
          on(prefix + i, () => {
            entry.pos = Math.min(slots.length, Math.max(0, entry.pos + delta))
            selected = entry.id
            paint()
            save()
          })
        on('remove' + i, () => {
          page.placements.splice(i, 1)
          paint()
          save()
        })
      })
    }
    function paint() {
      updateList()
      const oldY = doc?.defaultView?.scrollY || 0
      doc = null
      slots = []
      const ctx = context()
      const styles = projectCss(ctx)
      frame.onload = () => {
        if (!frame.isConnected) return
        doc = frame.contentDocument
        doc.addEventListener('click', (e) => e.preventDefault(), true)
        main = doc.querySelector('main,[role=main],.region-content') || doc.body
        const groups = [
          '[data-component-id]',
          '[data-canvas-component-id]',
          '[data-component-uuid]',
          'article,section',
        ]
        for (const q of groups) {
          slots = [...main.querySelectorAll(q)].filter(
            (n) =>
              !n.parentElement.closest(q) && n.getBoundingClientRect().height,
          )
          if (slots.length) break
        }
        if (!slots.length)
          slots = [...main.children].filter(
            (n) => n.getBoundingClientRect().height,
          )
        let focus
        if (!original)
          for (const entry of page.placements) {
            const item = items.find((x) => x.key === entry.key)
            if (!item) continue
            const c = item.c
            const node = doc.createElement('div')
            node.setAttribute('data-deck-placement', entry.id)
            try {
              const source = render(c, c.values?.[page.lang] || {}, page.lang, {
                ...ctx,
                theme: c.theme ?? ctx.theme,
                skipStyles: true,
              })
              node.innerHTML = source
              const css = c.css
                ? projectCss(
                    { ...ctx, theme: c.theme ?? ctx.theme, customOnly: true },
                    c,
                  )
                : ''
              if (css) {
                const style = doc.createElement('style')
                style.textContent = css
                doc.head.append(style)
              }
            } catch (e) {
              node.textContent =
                'Cannot preview ' + c.name + ': ' + String(e.message || e)
            }
            const anchor = slots[entry.pos]
            if (anchor) anchor.before(node)
            else (slots.at(-1)?.parentElement || main).append(node)
            if (entry.id === selected) focus = node
          }
        doc.defaultView.scrollTo(0, oldY)
        if (focus) {
          focus.scrollIntoView({ block: 'nearest' })
          focus.animate(
            [
              { outline: '3px solid #345fff' },
              { outline: '3px solid transparent' },
            ],
            1500,
          )
          selected = null
        }
      }
      frame.srcdoc = `<!doctype html><html lang="${page.lang === 'ar' ? 'ar' : 'en'}" dir="${page.lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta http-equiv="Content-Security-Policy" content="${policy}"><style>body{margin:0;overflow-wrap:anywhere}img:not([src]){visibility:hidden}${styles}</style></head><body>${previewMarkup(page.html, ctx)}</body></html>`
    }
    paint()
  }
  draw()
}
