// Drive the built CanvasDeck UI in an isolated browser and save one still per
// shot to out/frames. The Tauri layer is replaced by fixtures: the project scan
// is read from film/site, the readiness report and the terminal output come
// from the real canvasdeck-check binary, and the two Anthropic responses are
// fixed examples. Network requests are blocked and no files are written
// outside out/.
import { chromium } from 'playwright'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, mkdirSync, writeFileSync, rmSync, cpSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { resolve } from 'node:path'

const SITE = 'site',
  THEME = 'web/themes/custom/summit',
  ROOT = 'C:\\sites\\summit',
  HOST = 'summit-staging',
  REMOTE = '/var/www/summit'
const text = (path) =>
  existsSync(path) ? readFileSync(path, 'utf8').replaceAll('\r', '') : ''

mkdirSync('out/frames', { recursive: true })
// ---------- the real checker ----------
const binary = [
  process.env.CANVASDECK_CHECK,
  '../src-tauri/target/release/canvasdeck-check.exe',
  '../src-tauri/target/debug/canvasdeck-check.exe',
  '../src-tauri/target/release/canvasdeck-check',
  '../src-tauri/target/debug/canvasdeck-check',
].find((p) => p && existsSync(p))
if (!binary) throw Error('Build canvasdeck-check first (cargo build).')
const check = (...args) => spawnSync(binary, [SITE, ...args], { encoding: 'utf8' })
const report = JSON.parse(check('--json').stdout)
const cliRun = check()
const here = cliRun.stdout.match(/^Canvas readiness for (.*)$/m)?.[1] ?? ''
// The report saved at 14:02: two issues were not there yet, three are fixed since.
const baseline = structuredClone(report)
const drop = (name, rule) => {
  const c = baseline.components.find((x) => x.name === name)
  c.issues = c.issues.filter((i) => i.rule !== rule)
  if (!c.issues.length) c.status = 'ready'
}
drop('gear-list', 'array-min-items')
drop('weather-strip', 'unused-prop')
const add = (name, status, issue) => {
  const c = baseline.components.find((x) => x.name === name)
  c.status = status
  c.issues.push({ severity: status === 'hidden' ? 'blocker' : 'warning', fix: null, ...issue })
}
add('booking-bar', 'hidden', {
  rule: 'prop-missing-title',
  prop: 'seats_left',
  message: 'Canvas rejects this component because the prop `seats_left` has no `title` to label its field.',
  fix: { kind: 'add-title', prop: 'seats_left', value: 'Seats left' },
})
add('season-dates', 'hidden', {
  rule: 'required-without-example',
  prop: 'closes',
  message: 'Canvas rejects this component because the required prop `closes` has no example to use as its default.',
})
add('photo-credit', 'warnings', {
  rule: 'undeclared-twig-variable',
  prop: 'year',
  message: 'The template uses `year`, but it is not a prop or slot, so Canvas never passes a value and it renders empty.',
})
const count = (s) => baseline.components.filter((c) => c.status === s).length
baseline.summary = { components: 12, hidden: count('hidden'), warnings: count('warnings'), ready: count('ready') }
writeFileSync('out/main.json', JSON.stringify(baseline, null, 2))
const withBaseline = check('--baseline', 'out/main.json')
// A checkout where pull-quote renamed `source` to `source_line`.
const after = 'out/after/' + THEME + '/components/pull-quote/pull-quote'
rmSync('out/after', { recursive: true, force: true })
cpSync(SITE, 'out/after', { recursive: true })
writeFileSync(after + '.component.yml', text(after + '.component.yml').replace('    source:', '    source_line:'))
writeFileSync(after + '.twig', text(after + '.twig').replaceAll('source', 'source_line'))
const against = spawnSync(binary, ['out/after', '--against', SITE], { encoding: 'utf8' })
const againstJson = JSON.parse(
  spawnSync(binary, ['out/after', '--against', SITE, '--json'], { encoding: 'utf8' }).stdout,
)
const schema = againstJson.schemaChanges.find((x) => x.name === 'pull-quote')
const tidy = (out) =>
  out.stdout
    .replaceAll(resolve('out/after'), ROOT)
    .replaceAll(resolve(SITE), ROOT)
    .replace(/against \S+:/, 'against ..\\main:')
    .replaceAll('out/main.json', 'main.json')
    .trimEnd()
const cli = {
  runs: [
    { command: 'canvasdeck-check .', text: tidy(cliRun), exit: cliRun.status },
    { command: 'canvasdeck-check . --baseline main.json', text: tidy(withBaseline), exit: withBaseline.status },
    { command: 'canvasdeck-check . --against ..\\main', text: tidy(against), exit: against.status },
  ],
  mcp: {
    ...report,
    components: report.components.filter((c) => c.name === 'hut-card'),
    summary: { components: 1, hidden: 1, warnings: 0, ready: 0 },
  },
}
assert.equal(cliRun.status, 1)
assert.equal(report.summary.hidden, 3)

// ---------- the scan, read from film/site ----------
const assets = Object.fromEntries(
  ['dawn', 'stars', 'braies'].map((k) => [
    k + '.jpg',
    'data:image/jpeg;base64,' + readFileSync('summit/' + k + '.jpg', 'base64'),
  ]),
)
const theme = {
  id: 'summit',
  name: 'Summit',
  path: THEME,
  files: assets,
  css: text('summit/global.css'),
  styles: { 'global.css': text('summit/global.css') },
  librariesYaml: '',
  incomplete: false,
  components: report.components.map(({ name, path }) => {
    const base = `${SITE}/${path}/${name}`
    return {
      name,
      path,
      yaml: text(base + '.component.yml'),
      twig: text(base + '.twig'),
      css: text(base + '.css'),
    }
  }),
}
const scan = {
  root: ROOT,
  environment: 'DDEV',
  fields: ['field_trip_date', 'field_location', 'field_hero_image'],
  tokens: ['--summit-ink', '--summit-paper'],
  incomplete: false,
  themes: [theme],
}

// ---------- assistant fixtures (simulated) ----------
const yaml = text('summit/components/field-trip/field-trip.component.yml')
const twig = text('summit/components/field-trip/field-trip.twig')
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
const proposal = {
  name: 'Trail closure',
  slug: 'trail-closure',
  css: '.trail-closure{padding:14px 18px;border-left:4px solid #111;font:15px/1.4 Arial,sans-serif}',
  yaml: "name: Trail closure\nstatus: stable\ngroup: Travel\nprops:\n  type: object\n  required: [trail]\n  properties:\n    trail:\n      title: Trail\n      type: string\n      examples: ['Seekofel north ridge']\n    until:\n      title: Closed until\n      type: string\n      examples: ['12 August']\n",
  twig: "<aside {{ attributes.addClass('trail-closure') }}><strong>{{ trail|escape }}</strong> is closed until {{ until|escape }}.</aside>",
}
const prompt =
  'Create a Lake Braies boat trip card for 18 July. Use the alpine-trip theme class. Include the date, location and a booking link.'
const request =
  'Add an editable meeting point: Boathouse at 06:30. Rename the link to “Book the sunrise trip”.'
const ssh = {
  hosts: [HOST, 'summit-dev'],
  dirs: {
    '': {
      path: '/home/deploy',
      parent: '/home',
      entries: [
        { name: 'backups', path: '/home/deploy/backups', directory: true },
        { name: 'summit', path: REMOTE, directory: true, drupal: true },
        { name: '.bashrc', path: '/home/deploy/.bashrc', directory: false },
      ],
    },
    [REMOTE]: {
      path: REMOTE,
      parent: '/var/www',
      entries: ['config', 'vendor', 'web'].map((name) => ({
        name,
        path: REMOTE + '/' + name,
        directory: true,
      })).concat([{ name: 'composer.json', path: REMOTE + '/composer.json', directory: false }]),
    },
  },
}
// The second project: a Field Notes site with its own theme. It already has a
// field-trip and a photo-credit component and defines different tokens.
const other = {
  root: 'C:\\sites\\field-notes',
  environment: 'DDEV',
  fields: [],
  tokens: ['--notes-ink', '--notes-paper'],
  incomplete: false,
  themes: [
    {
      id: 'field_notes',
      name: 'Field Notes',
      path: 'web/themes/custom/field_notes',
      files: {},
      css: '.episode-teaser{display:flex;gap:16px}.photo-credit{color:#666}',
      styles: { 'css/notes.css': '.episode-teaser{display:flex;gap:16px}.photo-credit{color:#666}' },
      librariesYaml: '',
      incomplete: false,
      components: ['episode-teaser', 'field-trip', 'photo-credit'].map((name) => ({
        name,
        path: 'web/themes/custom/field_notes/components/' + name,
        yaml: 'name: ' + name + '\nprops:\n  type: object\n  properties: {}\n',
        twig: '<div></div>',
        css: '',
      })),
    },
  ],
}
const local = (y, m, d, h, min) => new Date(y, m - 1, d, h, min).toISOString()
const history = { current: baseline, currentAt: local(2026, 12, 18, 14, 2) }
const fixture = { scan, other, report, history, schema, first, next, prompt, request, proposal, ssh, ROOT, HOST, REMOTE }

// ---------- browser ----------
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--force-color-profile=srgb'],
})
mkdirSync('out/frames', { recursive: true })
// 16:9, like the film, so a still shows the whole window.
const VIEW = { width: 1280, height: 720 }
const targets = {},
  boxes = {},
  missing = [],
  outside = []
const page = await browser.newPage({
  viewport: VIEW,
  deviceScaleFactor: 2.5,
})
page.setDefaultTimeout(6000)
await page.clock.setFixedTime(new Date(2026, 11, 18, 14, 26))
await page.route(/^https?:/, (r) => r.abort())
page.on('pageerror', (e) => console.log('page:', String(e)))
await page.addInitScript((f) => {
  const db = {
    provider: 'anthropic',
    model: 'claude-sonnet-4-6',
    expanded: false,
    projects: [
      {
        id: 'summit',
        name: 'Summit',
        root: f.ROOT,
        host: '',
        drafts: [],
        ...(location.hash === '#history' ? { reports: structuredClone(f.history) } : {}),
      },
      { id: 'journal', name: 'Field Notes', root: 'C:\\sites\\field-notes', host: '', drafts: [] },
    ],
  }
  const copy = (x) => structuredClone(x)
  window.__TAURI__ = {
    core: {
      invoke: async (name, args = {}) => {
        switch (name) {
          case 'load':
            return db
          case 'save':
            return
          case 'discover':
            if (args.root === f.other.root) return copy(f.other)
            return copy({
              ...f.scan,
              root: args.host ? f.REMOTE : f.ROOT,
              environment: args.host ? 'SSH' : 'DDEV',
            })
          case 'readiness':
            return copy(f.report)
          case 'fingerprint':
            return 'v1'
          case 'folder':
            return f.ROOT
          case 'ssh_hosts':
            return f.ssh.hosts
          case 'ssh_browse':
            return copy(f.ssh.dirs[args.path] || f.ssh.dirs[''])
          case 'mcp_check':
            return {
              command: 'C:\\Program Files\\CanvasDeck\\canvasdeck-mcp.exe',
              args: [args.root || f.ROOT],
              tools: ['list_components', 'read_component', 'check_component', 'propose_component'],
              count: f.scan.themes[0].components.length,
            }
          case 'save_mcp_config':
            return true
          case 'inbox':
            return [copy(f.proposal)]
          case 'schema_changes':
            return copy({ breaking: f.schema.breaking, safe: f.schema.safe })
          case 'readiness_component':
            return { status: 'ready', issues: [] }
          case 'apply_local':
            return {
              backup: 'C:\\Users\\Alex\\AppData\\Local\\com.canvasdeck.studio\\backups\\summit-5f1c09ab27de4410\\' + args.slug + '-1797593160000',
              written: [args.slug + '.component.yml', args.slug + '.twig'],
              removed: [],
            }
          case 'canvas_status':
            return true
          case 'propose':
            if (args.provider === 'anthropic') {
              if (args.prompt === f.prompt) return copy(f.first)
              if (args.prompt.startsWith(f.request) && args.prompt.includes('alpine-trip'))
                return copy(f.next)
            }
        }
        throw Error('Unexpected fixture command ' + name)
      },
    },
  }
}, fixture)

const app = new URL('../desktop-dist/index.html', import.meta.url).href
const loc = (s) =>
  typeof s !== 'string' ? s : /^[A-Za-z][\w-]*$/.test(s) ? page.locator('#' + s) : page.locator(s)
const el = loc
const click = (s) => loc(s).first().click()
const preview = page.frameLocator('#preview')
// Scroll just far enough to show a control that sits below the window edge.
const reveal = (s) =>
  loc(s).first().evaluate((e) => {
    e.style.scrollMarginBottom = '28px'
    e.scrollIntoView({ block: 'end' })
  })
// marks: { key: selector } — the centre and box of each are saved for the film.
async function take(name, marks = {}) {
  await page.waitForTimeout(200)
  if (Array.isArray(marks)) marks = Object.fromEntries(marks.map((m) => [m, m]))
  for (const [key, s] of Object.entries(marks)) {
    const box = await loc(s).first().boundingBox()
    if (!box) throw Error(name + ': ' + key + ' not visible')
    const cx = box.x + box.width / 2,
      cy = box.y + box.height / 2
    if (cx < 0 || cy < 0 || cx > VIEW.width || cy > VIEW.height) outside.push(name + '_' + key)
    targets[name + '_' + key] = [box.x + box.width / 2, box.y + box.height / 2]
    boxes[name + '_' + key] = [box.x, box.y, box.width, box.height]
  }
  await page.screenshot({
    path: 'out/frames/' + name + '.png',
    animations: 'disabled',
    caret: 'hide',
  })
}
async function section(name, fn, hash = '') {
  try {
    await page.goto('about:blank')
    await page.goto(app + hash)
    await fn()
  } catch (e) {
    console.log('SECTION ' + name + ' FAILED: ' + e.message.split('\n')[0])
    missing.push(name)
  }
}
const row = (name) => `.rd-row:has([data-component="summit/${name}"])`
const act = (action, name) => `[data-action="${action}"][data-component="summit/${name}"]`

// 1. Canvas readiness
await section('readiness', async () => {
  await take('home', ['open0'])
  await click('open0')
  await el('.rd-headline').waitFor()
  assert.match(await el('.rd-headline').innerText(), /3 of 12 components/)
  await take('report', {
    headline: '.rd-headline',
    counters: '.rd-counters',
    hidden: '[data-filter="hidden"]',
    hut: row('hut-card'),
    gear: row('gear-list'),
  })
  await click('[data-filter="hidden"]')
  await take('hidden', {
    hut: row('hut-card'),
    fixall: act('fix-all', 'hut-card'),
    promo: row('promo-banner'),
  })
  await click(act('fix-all', 'hut-card'))
  await el('tabYAML').waitFor()
  await take('fixed', ['tabYAML', 'compare'])
  await click('tabYAML')
  const code = await el('code').inputValue()
  assert.match(code, /title: Altitude/)
  await reveal('code')
  await take('fixedYaml', { code: 'code', compare: 'compare' })
})

// 2. States grid
await section('states', async () => {
  await click('open0')
  await click(act('states', 'route-card'))
  await el('[data-st-root]').waitFor()
  await page.waitForTimeout(1200)
  await take('states', { summary: '[data-st-summary]', only: '[data-st-only]' })
  const card = (label) => `[data-st-card]:has(.st-label:text-is("${label}"))`
  const long = el('[data-st-card]:has-text("title: long text")').first()
  await long.scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  await take('statesLong', { long: long })
  const rtl = el('[data-st-card]:has-text("Arabic")').first()
  await rtl.scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  await take('statesRtl', { rtl: rtl })
  await page.locator('main').evaluate((m) => m.scrollTo(0, 0))
  await el('[data-st-only]').check()
  await page.waitForTimeout(400)
  await page.evaluate(() => scrollTo(0, 0))
  await take('statesProblems', { summary: '[data-st-summary]', only: '[data-st-only]' })
})

// 3. MCP setup and the proposals inbox
await section('mcp', async () => {
  await click('open0')
  await el('.rd-headline').waitFor()
  await click('railMcp')
  await el('testMcp').waitFor()
  await take('mcpSetup', ['testMcp'])
  await click('testMcp')
  await el('config').waitFor({ state: 'visible' })
  await el('modal').evaluate((m) => m.scrollTo(0, m.scrollHeight))
  await take('mcpReady', ['config', 'copyConfig'])
  await page.keyboard.press('Escape')
  await click('railInbox')
  await el('proposal0').waitFor()
  await take('inbox', ['proposal0'])
  await click('proposal0')
  await preview.getByText('Seekofel north ridge').waitFor()
  await take('proposal', ['export'])
})

// 4. Assistant generation and revision, Try on page, export (simulated responses)
await section('assistant', async () => {
  await click('open0')
  await el('.rd-headline').waitFor()
  await click('settings')
  await take('provider', ['applySettings'])
  await click('applySettings')
  await click('library')
  await click('new')
  await el('name').fill(first.name)
  await el('brief').focus()
  await take('empty', ['brief', 'generate'])
  await el('brief').fill(prompt)
  await take('brief', ['brief', 'generate'])
  await click('generate')
  await preview.getByText('Lake Braies by boat').waitFor()
  await take('created', ['instruction', 'revise', 'tabTwig'])
  await el('instruction').fill(request)
  await take('request', ['revise', 'instruction'])
  await click('revise')
  await preview.getByText('Boathouse at 06:30').waitFor()
  assert.equal(await el('field3').inputValue(), 'Boathouse at 06:30')
  await take('edited', ['tryPage', 'tabTwig', 'tabDesign', 'field1', 'lang', 'export', 'compare'])
  // Bilingual values and right-to-left preview
  await el('lang').selectOption('ar')
  await el('field1').fill('رحلة بالقارب على بحيرة برايس')
  await el('field2').fill('جنوب تيرول، إيطاليا · ٣ ساعات')
  await preview.getByText('رحلة بالقارب').waitFor()
  await take('arabic', ['field1', 'compare', 'lang'])
  await click('compare')
  await page.frameLocator('#compareDraft').getByText('رحلة بالقارب').waitFor()
  await take('compareAr', ['compareOriginal', 'compareDraft'])
  await page.keyboard.press('Escape')
  await el('lang').selectOption('en')
  // Design tab: reuse a class from the theme stylesheet
  await click('tabDesign')
  await el('projectClass').fill('alpine-trip')
  await take('design', ['projectClass', 'applyClass'])
  await click('tabTwig')
  await reveal('code')
  await take('twig', ['code', 'tryPage'])
  // Try on page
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
  await take('placed', ['originalPage', 'pageWidth', 'library'])
  await click('originalPage')
  await frame.getByText('Boathouse at 06:30').waitFor({ state: 'hidden' })
  await take('original', ['originalPage'])
  await click('originalPage')
  await el('pageWidth').selectOption('390')
  await frame.getByText('Boathouse at 06:30').waitFor()
  await take('mobile', ['pageWidth'])
  await click('library')
  await take('library', ['edit0'])
  await click('edit0')
  await click('export')
  await take('export', ['write'])
  await click('cancel')
})

// 5. Import an SDC component and the three editable examples
await section('import', async () => {
  await click('open0')
  await el('.rd-headline').waitFor()
  await click('library')
  await click('importProject')
  await page.frameLocator('#mini0').getByText('Night Crossing').waitFor()
  await take('importer', ['sdc', 'sample0', 'sample1', 'sample2'])
  const bundle = ['component.yml', 'twig', 'css'].map(
    (ext) => '../sample/components/record/record.' + ext,
  )
  await el('sdc').setInputFiles(bundle)
  await el('inspect').getByText('6 editable fields').waitFor()
  await take('selected', ['generate', 'inspect'])
  await click('generate')
  await preview.getByText('Night Crossing').waitFor()
  await reveal('field5')
  await take('album', ['field2', 'field5'])
  await el('field2').selectOption('Digital')
  await preview.getByText(/Digital/).waitFor()
  await take('digital', ['field5'])
  await el('field5').selectOption('false')
  await preview.getByText('Sold out').waitFor()
  await take('sold', ['back'])
  await click('back')
  await click('importProject')
  await click('sample1')
  await preview.getByText('On time').waitFor()
  await reveal('field5')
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
  await el('field5').selectOption('Members only')
  await preview.getByText('Members only').waitFor()
  await take('members')
})

// 6. Check the installed component with Drush (local project)
await section('drush', async () => {
  await click('open0')
  await click(act('open', 'field-trip'))
  await el('siteCheck').waitFor()
  await take('opened', ['siteCheck'])
  await click('siteCheck')
  await take('drushAsk', ['checkNow'])
  await click('checkNow')
  await el('report').getByText('Enabled in Drupal Canvas').waitFor()
  await take('drush', ['report', 'checkNow'])
})

// 7. SSH: saved hosts, remote browsing, protected original
await section('ssh', async () => {
  await click('railSSH')
  await el('hosts').waitFor()
  await click('hosts')
  await el('alias0').waitFor()
  await take('sshHosts', ['hosts', 'alias0'])
  await click('alias0')
  await el('dir1').waitFor()
  await take('sshHome', ['dir1'])
  await click('dir1')
  await page.getByText('Selected folder').waitFor()
  await reveal('open')
  await take('sshPicked', ['open'])
  await click('open')
  await el('.rd-headline').waitFor()
  await take('sshReport', { headline: '.rd-headline' })
  await click(act('open', 'field-trip'))
  await click('tabYAML')
  const source = await el('code').inputValue()
  await el('code').fill(source.replace("examples: ['Reserve a seat']", "examples: ['Reserve a place']"))
  await el('code').blur()
  await el('saveServer').waitFor()
  await reveal('saveServer')
  await take('remoteDraft', ['saveServer'])
  await click('saveServer')
  await el('unlockOnce').check()
  await el('phrase').fill('REPLACE ' + HOST + '/field-trip')
  await take('protected', ['unlockOnce', 'phrase', 'write'])
})

// 8. History since the last check, and watching files
await section(
  'history',
  async () => {
    await click('open0')
    await el('.rd-delta').waitFor()
    await take('delta', {
      delta: '.rd-delta',
      watch: '[data-action="watch"]',
      headline: '.rd-headline',
      newtag: '.rd-issue-new',
    })
    await click('[data-action="watch"]')
    await el('[data-action="watch"][aria-pressed="true"]').waitFor()
    await take('watching', { watch: '[data-action="watch"]', delta: '.rd-delta' })
    const fixed = page.getByText('Fixed since last check').first()
    await fixed.scrollIntoViewIfNeeded()
    await fixed.click()
    await page.waitForTimeout(300)
    await take('fixedSince', { fixed })
  },
  '#history',
)

// 9. A breaking rename: export warning, then apply to source with a backup
await section('apply', async () => {
  await click('open0')
  await click(act('open', 'pull-quote'))
  await click('tabYAML')
  await el('code').fill((await el('code').inputValue()).replace('    source:', '    source_line:'))
  await click('tabTwig')
  await el('code').fill((await el('code').inputValue()).replaceAll('source', 'source_line'))
  await take('renamed', ['code', 'applySource', 'export'])
  await click('export')
  await el('exportChanges').getByText('Breaking for content').waitFor()
  await take('exportBreaking', ['exportChanges', 'write'])
  await click('cancel')
  await click('applySource')
  await el('apConfirm').waitFor()
  await page.waitForTimeout(300)
  await take('apply', { ack: 'apAck', confirm: 'apConfirm', modal: '#modal' })
  await el('apAck').check()
  await take('applyAck', { ack: 'apAck', confirm: 'apConfirm' })
  await click('apConfirm')
  await page.getByText('Originals backed up').waitFor()
  await take('applied')
})

// 10. Copy a component to another project with a portability check
await section('transfer', async () => {
  await click('open0')
  await click(act('open', 'field-trip'))
  await click('copyTo')
  await el('trProject').waitFor()
  if ((await el('trProject').inputValue()) !== '1') {
    await el('trProject').selectOption({ label: 'Field Notes' })
  }
  await el('[data-tr-fix]').first().waitFor()
  await page.waitForTimeout(300)
  await take('transfer', {
    project: 'trProject',
    slug: 'trSlug',
    fix: '[data-tr-fix]',
    copy: 'trCopy',
    modal: '#modal',
  })
  for (let i = 0; i < 4 && (await el('[data-tr-fix]').count()); i++) {
    await el('[data-tr-fix]').first().click()
    await page.waitForTimeout(250)
  }
  await take('transferFixed', { slug: 'trSlug', copy: 'trCopy', summary: 'trSummary' })
  await click('trCopy')
  await page.getByText('Copied to Field Notes').waitFor()
  await take('copied')
})

writeFileSync('out/cli.json', JSON.stringify(cli, null, 2))
writeFileSync('out/targets.json', JSON.stringify({ targets, boxes, prompt, request, missing }))
await browser.close()
console.log(Object.keys(targets).length + ' targets; missing sections: ' + (missing.join(', ') || 'none'))
if (outside.length) console.log('Outside the window: ' + outside.join(', '))
