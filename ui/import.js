import { parse } from 'yaml'
import { examples } from './examples.js'
import { parseFields, render, importMarkup } from './engine.js'

export async function readBundle(files) {
  const manifest = files.find((f) => f.name.endsWith('.component.yml'))
  if (!manifest)
    throw Error('Choose a .component.yml manifest and its matching .twig file.')
  const slug = manifest.name.slice(0, -14)
  const twig = files.find((f) => f.name === slug + '.twig')
  const css = files.find((f) => f.name === slug + '.css')
  if (!slug || !twig)
    throw Error('Add ' + slug + '.twig alongside ' + manifest.name + '.')
  if (files.length !== (css ? 3 : 2))
    throw Error(
      'Choose one component at a time. All files must share the same base name.',
    )
  if (files.some((f) => f.size > 1048576))
    throw Error('Each file must be 1 MiB or smaller.')
  const yaml = await manifest.text(),
    meta = parse(yaml)
  if (!meta || typeof meta !== 'object' || Array.isArray(meta))
    throw Error('Invalid component manifest.')
  const template = await twig.text()
  if (!template.trim()) throw Error('The Twig file is empty.')
  return {
    name: typeof meta.name === 'string' ? meta.name : slug,
    slug,
    yaml,
    twig: template,
    css: css ? await css.text() : '',
  }
}

export function importPanel({
  kind,
  esc,
  icon,
  button,
  sourceForm,
  theme,
  input,
}) {
  const sdc = kind === 'SDC'
  return `<section class="intake">
 <div class="intakeIntro"><h2>${sdc ? 'Component files' : kind + ' source'}</h2><p>${sdc ? 'Select files from a single Drupal component folder.' : 'Paste your source to inspect its editable fields.'}</p></div>
 ${
   sdc
     ? `<label class="fileTarget" id="fileTarget">${icon('folder-open')}<strong>Drop component files here</strong><span>or <u>browse files</u> on this computer</span><input id="sdc" type="file" multiple accept=".yml,.twig,.css"></label>
 <div class="fileList" id="fileList">${['.component.yml', '.twig', '.css'].map((ext, i) => `<span>${icon('file-code')} ${ext} <small>${i === 2 ? 'Optional' : 'Required'}</small></span>`).join('')}</div>`
     : sourceForm
 }
 <div class="intakeMeta">${input('name', 'Component name (optional)', '', 'placeholder="Use the source name"')}${theme}</div>
 <p class="error" id="problem" role="alert"></p>
 <div class="row">${button('generate', 'Create draft', 'primary', 'plus')}${button('back', 'Cancel')}</div></section>
 <section class="sampleShelf"><h2>Try an example</h2><p>Open a local draft to explore its layout and fields.</p>
 <div class="sampleRow">${examples.map((c, i) => `<button class="sampleChoice" id="sample${i}"><div class="mini"><iframe tabindex="-1" aria-hidden="true" sandbox="allow-same-origin" title="${esc(c.name)} preview" id="mini${i}"></iframe></div><strong>${esc(c.name)}</strong><small>${parseFields(c.yaml).length} fields</small></button>`).join('')}</div></section>`
}
export function bindImport({ kind, $, on, esc, open }) {
  const sdc = kind === 'SDC',
    target = $('fileTarget'),
    report = $('inspect'),
    issue = $('problem'),
    go = $('generate')
  let selection = [],
    generation = 0
  const resetText = report.innerHTML
  const inspect = (c) => {
    const props = parseFields(c.yaml)
    report.innerHTML =
      `<h3>${esc(c.name)}</h3><p>${props.length} editable field${props.length === 1 ? '' : 's'}</p>` +
      props
        .map(
          (f) =>
            `<div class="propInfo"><strong>${esc(f.title)}${f.required ? ' *' : ''}</strong><small>${esc(f.type || 'reference')}</small><code>${esc(f.key)}</code></div>`,
        )
        .join('') +
      (props.some((f) => f.required) ? '<p>* Required</p>' : '')
  }
  async function pick(files) {
    const token = ++generation
    selection = Array.from(files)
    go.disabled = true
    report.innerHTML = resetText
    issue.textContent = ''
    $('fileList').innerHTML = selection
      .map(
        (f) =>
          `<span>${esc(f.name)} <small>${Math.ceil(f.size / 1024)} KiB</small></span>`,
      )
      .join('')
    try {
      const c = await readBundle(selection)
      if (token !== generation || !report.isConnected) return
      inspect(c)
      go.disabled = false
    } catch (e) {
      if (token === generation) issue.textContent = e.message
    }
  }
  if (sdc) {
    go.disabled = true
    $('sdc').onchange = (e) => pick(e.target.files)
    target.ondragover = (e) => {
      e.preventDefault()
      target.classList.add('dragging')
    }
    target.ondragleave = () => target.classList.remove('dragging')
    target.ondrop = (e) => {
      e.preventDefault()
      target.classList.remove('dragging')
      pick(e.dataTransfer.files)
    }
  } else {
    let timer
    const update = () => {
      if (!report.isConnected) return
      const text = $('brief').value.trim()
      report.innerHTML = resetText
      if (!text || text.length > 262144) return
      try {
        inspect(
          importMarkup(
            text,
            kind,
            $('name').value.trim() || 'Imported component',
          ),
        )
      } catch {
        /* Incomplete markup while typing. */
      }
    }
    for (const id of ['name', 'brief'])
      $(id).addEventListener('input', () => {
        clearTimeout(timer)
        timer = setTimeout(update, 220)
      })
    update()
  }
  examples.forEach((c, i) => {
    const frame = $('mini' + i)
    frame.srcdoc = render(c)
    on('sample' + i, () => open({ ...c }))
  })
  return () => selection
}
