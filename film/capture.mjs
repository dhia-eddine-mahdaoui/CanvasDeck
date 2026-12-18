// Drive the built CanvasDeck UI in an isolated browser. The two Anthropic
// responses are deterministic examples. No external services or files are changed.
import { chromium } from 'playwright'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
const read = (path) => readFileSync('summit/' + path, 'utf8')
const assets = Object.fromEntries(
  ['dawn', 'stars', 'braies'].map((k) => [
    k + '.jpg',
    'data:image/jpeg;base64,' + readFileSync('summit/' + k + '.jpg', 'base64'),
  ]),
)
const theme = {
  name: 'Summit',
  id: 'summit',
  path: 'web/themes/custom/summit',
  components: [],
  files: assets,
  css: read('global.css'),
}
const base = 'components/field-trip/field-trip'
const yaml = read(base + '.component.yml').replaceAll('\r', '')
const twig = read(base + '.twig')
const first = { name: 'Field trip', slug: 'field-trip', css: '', yaml, twig }
const next = {
  ...first,
  name: 'Sunrise trip',
  slug: 'sunrise-trip',
  yaml: yaml
    .replace('name: Field trip', 'name: Sunrise trip')
    .replace('Reserve a seat', 'Book the sunrise trip')
    .replace(
      '    link_url:',
      "    meeting_point:\n      title: Meeting point\n      type: string\n      examples: ['Boathouse at 06:30']\n    link_url:",
    ),
  twig: twig.replace(
    '    <a href',
    '    <div>{{ meeting_point|escape }}</div>\n    <a href',
  ),
}
const prompt =
  'Create a Lake Braies boat trip card for 18 July. Use the alpine-trip theme class. Include the date, location and a booking link.'
const request =
  'Add an editable meeting point: Boathouse at 06:30. Rename the link to “Book the sunrise trip”.'
const sandbox = { theme, first, next, prompt, request }
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--force-color-profile=srgb'],
})
mkdirSync('out/frames', { recursive: true })
const targets = {}
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2.5,
  })
  page.setDefaultTimeout(6000)
  await page.route(/^https?:/, (r) => r.abort())
  page.on('pageerror', (e) => console.log(String(e)))
  await page.addInitScript(({ theme, first, next, prompt, request }) => {
    const db = {
      provider: 'anthropic',
      model: 'claude-sonnet-4-6',
      expanded: false,
      projects: [
        { id: 'demo', name: 'Summit', root: 'Summit', host: '', drafts: [] },
      ],
    }
    window.__TAURI__ = {
      core: {
        invoke: async (name, args) => {
          if (name === 'load') return db
          if (name === 'save') return
          if (name === 'discover')
            return {
              environment: 'DDEV',
              root: 'Summit',
              fields: [],
              tokens: [],
              themes: [theme],
            }
          if (name === 'propose' && args.provider === 'anthropic') {
            if (args.prompt === prompt) return structuredClone(first)
            if (
              args.prompt.startsWith(request) &&
              args.prompt.includes('alpine-trip')
            )
              return structuredClone(next)
          }
          throw Error('Unexpected fixture command ' + name)
        },
      },
    }
  }, sandbox)
  await page.goto(new URL('../desktop-dist/index.html', import.meta.url).href)
  const el = (id) => page.locator('#' + id)
  const click = (id) => el(id).click()
  const take = async (name, ids = []) => {
    await page.waitForTimeout(150)
    for (const id of ids) {
      const box = await el(id).boundingBox()
      if (!box) throw Error(id + ' not visible')
      targets[name + '_' + id] = [box.x + box.width / 2, box.y + box.height / 2]
    }
    await page.screenshot({
      path: 'out/frames/' + name + '.png',
      animations: 'disabled',
      caret: 'hide',
    })
  }
  await click('open0')
  await click('settings')
  await take('provider', ['applySettings'])
  await click('applySettings')
  await click('new')
  await el('name').fill(first.name)
  await el('brief').focus()
  await take('empty', ['brief', 'generate'])
  await el('brief').fill(prompt)
  await take('brief', ['generate'])
  await click('generate')
  const preview = page.frameLocator('#preview')
  await preview.getByText('Lake Braies by boat').waitFor()
  await take('created', ['instruction', 'revise', 'tabTwig'])
  await el('instruction').focus()
  await take('focus')
  await el('instruction').fill(request)
  await take('request', ['revise', 'instruction'])
  await click('revise')
  await preview.getByText('Boathouse at 06:30').waitFor()
  assert.equal(await el('field3').inputValue(), 'Boathouse at 06:30')
  assert.equal(await el('field5').inputValue(), 'Book the sunrise trip')
  await take('edited', ['tryPage', 'tabTwig', 'field3', 'export'])
  await click('tabTwig')
  await take('twig', ['tryPage'])
  await click('tryPage')
  await click('firstPage')
  await el('pageFile').setInputFiles('summit/field-notes.html')
  await click('loadPage')
  const frame = page.frameLocator('#pageFrame')
  await frame.locator('.episode-teaser').first().waitFor()
  await take('before', ['item0', 'surface', 'originalPage'])
  const [x, y] = targets.before_item0
  const box = await el('surface').boundingBox()
  const dx = box.x + box.width * 0.48,
    dy = box.y + 135
  targets.drop = [dx, dy]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 48, y, { steps: 6 })
  await page.mouse.move(dx, dy, { steps: 14 })
  await page.mouse.move(dx, dy + 1)
  await take('drag')
  await page.mouse.up()
  await frame.getByText('Boathouse at 06:30').waitFor()
  assert.equal(await frame.locator('.episode-teaser').count(), 2)
  await take('placed', ['originalPage', 'pageWidth', 'library'])
  await click('originalPage')
  await frame.getByText('Boathouse at 06:30').waitFor({ state: 'hidden' })
  await take('original')
  await click('originalPage')
  await el('pageWidth').selectOption('390')
  await frame.getByText('Boathouse at 06:30').waitFor()
  await take('mobile')
  assert(
    await frame.locator('.alpine-trip').evaluate((e) => e.scrollWidth <= 390),
  )
  await click('library')
  assert.equal(await page.locator('#results tbody tr').count(), 2)
  await take('library', ['edit0'])
  await click('edit0')
  await click('export')
  await take('export', ['write'])
  await click('cancel')
  await click('library')
  await click('importProject')
  await page.frameLocator('#mini0').getByText('Night Crossing').waitFor()
  await take('importer', ['sdc', 'sample0', 'sample1', 'sample2'])
  const bundle = ['component.yml', 'twig', 'css'].map(
    (ext) => '../sample/components/record/record.' + ext,
  )
  await el('sdc').setInputFiles(bundle.slice(0, 1))
  await el('problem')
    .getByText(/record\.twig/)
    .waitFor()
  assert(await el('generate').isDisabled())
  await el('sdc').setInputFiles(bundle)
  await el('inspect').getByText('6 editable fields').waitFor()
  await take('selected', ['generate'])
  await click('generate')
  await preview.getByText('Night Crossing').waitFor()
  await take('album', ['field2', 'field5'])
  await el('field2').selectOption('Digital')
  await preview.getByText(/Digital/).waitFor()
  await take('digital')
  await el('field5').selectOption('false')
  await preview.getByText('Sold out').waitFor()
  await take('sold', ['back'])
  await click('back')
  await click('importProject')
  await click('sample1')
  await preview.getByText('On time').waitFor()
  await take('rail', ['field5'])
  await el('field5').fill('12')
  await preview.getByText('+12 min').waitFor()
  await take('delayed')
  await click('back')
  await click('importProject')
  await click('sample2')
  await preview.getByText('Form & Fold').waitFor()
  await take('exhibit', ['field3', 'field5'])
  await el('field3').fill('4')
  await preview.getByText('Gallery 4').waitFor()
  await take('gallery')
  await el('field5').selectOption('Members only')
  await preview.getByText('Members only').waitFor()
  await preview.getByText('Gallery 4').waitFor()
  await take('members')
  writeFileSync(
    'out/targets.json',
    JSON.stringify({ targets, prompt, request }),
  )
  console.log(targets)
} finally {
  await browser.close()
}
