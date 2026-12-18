import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const base = mkdtempSync(join(tmpdir(), 'deck-test-'))
const root = join(base, 'site'),
  theme = join(root, 'web/themes/custom/summit'),
  component = join(theme, 'components/alert')
for (const folder of [
  component,
  join(root, '.ddev'),
  join(root, 'config/sync'),
])
  mkdirSync(folder, { recursive: true })
writeFileSync(
  join(theme, 'summit.info.yml'),
  'name: Summit\ntype: theme\nlibraries:\n  - summit/global\n',
)
writeFileSync(
  join(component, 'alert.component.yml'),
  'name: Alert\nprops:\n  type: object\n  properties:\n    message:\n      title: Message\n      type: string\n      examples: [Welcome]\n',
)
writeFileSync(join(component, 'alert.twig'), '<strong>{{ message }}</strong>')
writeFileSync(join(component, 'alert.css'), ':root { --brand-color: red }')
writeFileSync(
  join(root, 'config/sync/field.field.node.page.field_news.yml'),
  'field_name: field_news',
)
writeFileSync(
  join(theme, 'summit.libraries.yml'),
  'global:\n  css:\n    theme:\n      global.css: {}',
)
writeFileSync(
  join(theme, 'global.css'),
  '/*' +
    'a'.repeat(1100000) +
    '*/ h2 {color:rgb(71, 65, 193)} .workshop-style {font:16px/1.5 system-ui;padding:18px 24px;background:#eef2ff;border-radius:12px;margin-block:12px}.workshop-style h2{margin:4px 0}.workshop-style a{display:inline-block;margin-left:18px;color:#2446be}',
)
if (process.env.CANVASDECK_TEST_HTML)
  cpSync(
    'sample/theme/components/episode-teaser',
    join(theme, 'components/episode-teaser'),
    { recursive: true },
  )
const exe = resolve(
  process.env.CARGO_TARGET_DIR || 'src-tauri/target',
  'debug/canvasdeck.exe',
)
const port = 24000 + Math.floor(Math.random() * 10000)
async function run(reopen) {
  const child = spawn(exe, [], {
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port,
      WEBVIEW2_USER_DATA_FOLDER: join(base, 'profile'),
      CANVASDECK_DATA_DIR: join(base, 'data'),
    },
    stdio: 'inherit',
  })
  let browser
  try {
    for (let i = 0; i < 80 && !browser; i++) {
      await new Promise((r) => setTimeout(r, 250))
      try {
        browser = await chromium.connectOverCDP('http://127.0.0.1:' + port, {
          timeout: 1500,
        })
      } catch {}
    }
    assert.ok(browser, 'No desktop WebView')
    const page = browser.contexts()[0].pages()[0]
    page.setDefaultTimeout(15000)
    page.on('pageerror', (e) => console.log('page error', e.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !msg.text().includes('frame is sandboxed'))
        console.log(msg.text().slice(0, 250))
    })
    await page.waitForURL(/tauri[.]/, { timeout: 25000 })
    await page.locator('#add').waitFor()
    console.log((await page.locator('body').innerText()).slice(0, 310))
    const click = (id) => page.locator('#' + id).click()
    const fill = (id, v) => page.fill('#' + id, v)
    const rpc = (name, args) =>
      page.evaluate(
        ([n, a]) => window.__TAURI__.core.invoke(n, a),
        [name, args],
      )
    const preview = page.frameLocator('#preview').locator('body')
    await page.screenshot({
      path: join(base, reopen ? 'recent.png' : 'home.png'),
    })
    if (reopen) {
      assert.equal(await page.getAttribute('#toggle', 'aria-expanded'), 'false')
      await click('toggle')
      await fill('filterProjects', 'unmatched')
      assert.equal(await page.isVisible('#open0'), false)
      await fill('filterProjects', 'Summit')
      await click('open0')
      await page.locator('#readiness').waitFor()
      await click('library')
      await click('edit0')
      assert.equal(await page.inputValue('#field1'), 'Winter school')
      await page.selectOption('#lang', 'ar')
      assert.equal(await page.inputValue('#field1'), 'مدرسة الشتاء')
      await click('pages')
      await page.frameLocator('#pageFrame').getByText('Winter school').waitFor()
      console.log('Restart passed')
      return
    }
    await click('toggle')
    assert.equal(await page.getAttribute('#toggle', 'aria-expanded'), 'false')
    await page.keyboard.press('Control+b')
    assert.equal(await page.getAttribute('#toggle', 'aria-expanded'), 'true')
    await click('remoteStart')
    assert.equal(await page.isVisible('#browseSSH'), true)
    await click('browseSSH')
    assert.match(await page.innerText('#err'), /known SSH/)
    await click('cancel')
    await click('toggle')
    const proposal = {
      name: 'Notice',
      slug: 'notice',
      yaml: readFileSync(join(component, 'alert.component.yml'), 'utf8'),
      twig: '<p>{{ message }}</p>',
      css: 'p{color:teal}',
    }
    const requests = [
      ['initialize', { protocolVersion: '2025-06-18' }],
      ['tools/list', {}],
      ['tools/call', { name: 'list_components', arguments: {} }],
      ['tools/call', { name: 'propose_component', arguments: proposal }],
    ]
    const out = spawnSync(join(exe, '..', 'canvasdeck-mcp.exe'), [root], {
      input:
        requests
          .map(([method, params], id) =>
            JSON.stringify({ jsonrpc: '2.0', id, method, params }),
          )
          .join('\n') + '\n',
      encoding: 'utf8',
    })
    assert.equal(out.status, 0)
    const replies = out.stdout
      .trim()
      .split('\n')
      .map((r) => JSON.parse(r).result)
    assert.deepEqual(
      replies[1].tools.map((t) => t.name).sort(),
      ['check_component', 'list_components', 'propose_component', 'read_component'],
    )
    assert.match(replies[2].content[0].text, /alert/)
    assert.equal(replies[3].isError, false)
    assert.equal((await rpc('inbox', { root }))[0].slug, 'notice')
    const mock = createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json')
      res.end(
        JSON.stringify({ message: { content: JSON.stringify(proposal) } }),
      )
    })
    await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve))
    try {
      const options = {
        provider: 'ollama',
        endpoint: 'http://127.0.0.1:' + mock.address().port,
        model: 'mock',
        prompt: 'Notice',
        image: null,
      }
      assert.equal((await rpc('propose', options)).name, 'Notice')
      await assert.rejects(
        rpc('propose', { ...options, endpoint: 'https://example.org' }),
      )
    } finally {
      mock.close()
    }
    console.log('MCP and local provider adapter passed')
    const data = await rpc('discover', { root, host: '' })
    assert.equal(data.environment, 'DDEV')
    assert.equal(data.themes[0].name, 'Summit')
    assert.ok(data.tokens.includes('--brand-color'))
    assert.equal(data.fields[0], 'field_news')
    await assert.rejects(
      rpc('install', {
        root,
        theme: '',
        slug: 'alert',
        host: '',
        yaml: 'name: Alert',
        twig: 'change',
        css: '',
        replace: true,
      }),
      /locked/,
    )
    await assert.rejects(
      rpc('replace_once', {
        root: '/site',
        host: 'test',
        dir: 'components/alert',
        slug: 'alert',
        yaml: 'name: Alert',
        twig: 'change',
        css: '',
        enabled: false,
        confirmation: '',
        expected: {},
      }),
      /locked/,
    )
    await click('add')
    await fill('projectName', 'Summit')
    await click('open')
    await click('attach')
    await fill('path', root)
    await click('open')
    await page.locator('#modal').waitFor({ state: 'hidden' })
    await click('railMcp')
    await click('testMcp')
    await page.locator('#config').waitFor({ timeout: 25000 })
    const config = JSON.parse(await page.inputValue('#config'))
    assert.equal(config.mcpServers.canvasdeck.args[0], root)
    assert.match(config.mcpServers.canvasdeck.command, /canvasdeck-mcp.exe$/)
    await page.selectOption('#client', 'vscode')
    assert.equal(
      JSON.parse(await page.inputValue('#config')).servers.canvasdeck.type,
      'stdio',
    )
    await page.screenshot({ path: join(base, 'mcp.png') })
    await click('cancel')
    await click('checks')
    await page.locator('#readiness').waitFor()
    await click('library')
    await click('edit0')
    await preview.getByText('Welcome').waitFor()
    await click('states')
    await page.locator('#states iframe').first().waitFor()
    await click('statesBack')
    await preview.getByText('Welcome').waitFor()
    await click('applySource')
    await page.locator('#apConfirm').waitFor()
    assert.match(await page.innerText('#modal'), /No changes/)
    await click('cancel')
    const alertDir = 'web/themes/custom/summit/components/alert'
    const before = {
      yaml: readFileSync(join(component, 'alert.component.yml'), 'utf8'),
      twig: readFileSync(join(component, 'alert.twig'), 'utf8'),
      css: readFileSync(join(component, 'alert.css'), 'utf8'),
    }
    const applied = await rpc('apply_local', {
      root,
      dir: alertDir,
      slug: 'alert',
      ...before,
      twig: '<strong class="alert">{{ message }}</strong>',
      expected: before,
    })
    assert.equal(
      readFileSync(join(component, 'alert.twig'), 'utf8'),
      '<strong class="alert">{{ message }}</strong>',
    )
    assert.equal(
      readFileSync(join(applied.backup, 'alert.twig'), 'utf8'),
      before.twig,
    )
    await assert.rejects(
      rpc('apply_local', { root, dir: alertDir, slug: 'alert', ...before, expected: before }),
      /changed on disk/,
    )
    await assert.rejects(
      rpc('apply_local', { root, dir: '../outside', slug: 'alert', ...before, expected: before }),
      /./,
    )
    const changes = await rpc('schema_changes', {
      before: before.yaml,
      after: before.yaml.replace(/    message:[\s\S]*/, '    note:\n      title: Note\n      type: string\n'),
    })
    assert(changes.breaking.some((x) => x.kind === 'prop-removed'))
    assert.match(await rpc('fingerprint', { root }), /^\d+-/)
    await click('back')
    for (const [mode, text, expected] of [
      ['HTML', '<h2>Summit news</h2><script>alert(1)</script>', 'Summit news'],
      ['Twig', '<div>{{ headline }}</div>', 'Headline'],
      ['SDC', '', 'Welcome'],
    ]) {
      await click('new')
      await click('mode' + mode)
      if (mode === 'SDC') {
        await page.frameLocator('#mini0').getByText('Night Crossing').waitFor()
        await page.setInputFiles('#sdc', join(component, 'alert.component.yml'))
        await page
          .locator('#problem')
          .getByText(/alert\.twig/)
          .waitFor()
        assert(await page.isDisabled('#generate'))
        await page.setInputFiles(
          '#sdc',
          ['alert.component.yml', 'alert.twig', 'alert.css'].map((f) =>
            join(component, f),
          ),
        )
        await page
          .locator('#inspect')
          .getByText('Message', { exact: true })
          .waitFor()
        await page.evaluate(() => {
          const transfer = new DataTransfer()
          for (const file of document.querySelector('#sdc').files)
            transfer.items.add(file)
          document.querySelector('#sdc').value = ''
          document
            .querySelector('#fileTarget')
            .dispatchEvent(
              new DragEvent('drop', {
                dataTransfer: transfer,
                cancelable: true,
              }),
            )
        })
        await page
          .locator('#inspect')
          .getByText('message', { exact: true })
          .waitFor()
      } else await fill('brief', text)
      await click('generate')
      await preview.getByText(expected).waitFor()
      await click('back')
    }
    console.log('Four import paths passed')
    await click('new')
    await click('modeBrief')
    await fill('name', 'Workshop')
    await fill('brief', 'Dark event card with location and a green button')
    await click('generate')
    await page.frameLocator('#preview').locator('h2').waitFor()
    assert.equal(
      await page
        .frameLocator('#preview')
        .locator('h2')
        .evaluate((el) => getComputedStyle(el).color),
      'rgb(71, 65, 193)',
    )
    await click('tabCSS')
    assert.equal(await page.inputValue('#code'), '')
    await click('tabInputs')
    await fill('field1', 'Winter school')
    await preview.getByText('Winter school').waitFor()
    await click('tabDesign')
    await page.fill('#projectClass', 'workshop-style')
    await click('applyClass')
    await preview.locator('.workshop-style').waitFor()
    await page.locator('#radius').press('ArrowRight')
    await click('tabInputs')
    await page.selectOption('#lang', 'ar')
    await fill('field1', 'مدرسة الشتاء')
    await preview.getByText('مدرسة الشتاء').waitFor()
    await page.selectOption('#lang', 'en')
    assert.equal(await page.inputValue('#field1'), 'Winter school')
    await click('compare')
    await page
      .frameLocator('#compareOriginal')
      .getByText('Design workshop')
      .waitFor()
    await page
      .frameLocator('#compareDraft')
      .getByText('Winter school')
      .waitFor()
    await click('cancel')
    await click('examples')
    await page.locator('main').evaluate((e) => (e.scrollTop = 0))
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(base, 'editor.png') })
    await click('export')
    await click('write')
    await page.locator('#modal').waitFor({ state: 'hidden' })
    await page.locator('#siteCheck').waitFor()
    assert.match(
      readFileSync(
        join(theme, 'components/workshop/workshop.component.yml'),
        'utf8',
      ),
      /Winter school/,
    )
    await click('tryPage')
    await click('firstPage')
    const html = process.env.CANVASDECK_TEST_HTML
      ? readFileSync(process.env.CANVASDECK_TEST_HTML, 'utf8')
      : '<main><section>Story one</section><section>Story two</section></main>'
    assert.ok(html.trim())
    const fixture = createServer((req, res) => {
      res.setHeader('Content-Type', 'text/html')
      res.end(
        (req.url === '/'
          ? '<title>Site</title><a href="/page/1">About us</a><a href="https://elsewhere.example/">Elsewhere</a>'
          : '<title>Canvas test</title>') +
          html +
          '<script>window.bad=true</script>',
      )
    })
    await new Promise((resolve) => fixture.listen(0, '127.0.0.1', resolve))
    try {
      await fill('pageUrl', 'http://127.0.0.1:' + fixture.address().port + '/')
      await click('browseSite')
      await page.locator('#siteLink1').waitFor()
      assert.equal(
        await page.locator('#siteLinks').getByText('Elsewhere').count(),
        0,
      )
      await fill('pageSearch', 'About us')
      await click('siteLink0')
      await page.locator('#surface').waitFor()
    } finally {
      fixture.close()
    }
    const content = page.frameLocator('#pageFrame')
    await content.locator('body').waitFor()
    assert.equal(await content.locator('script').count(), 0)
    const item = page.locator('#item0'),
      box = await page.locator('#surface').boundingBox()
    const start = await item.boundingBox()
    await page.mouse.move(start.x + 15, start.y + 15)
    await page.mouse.down()
    await page.mouse.move(start.x - 40, start.y + 20, { steps: 6 })
    await page.mouse.move(
      box.x + 50,
      box.y + (process.env.CANVASDECK_TEST_HTML ? 167 : 45),
      { steps: 14 },
    )
    await page.mouse.move(
      box.x + 52,
      box.y + (process.env.CANVASDECK_TEST_HTML ? 170 : 48),
    )
    await page.mouse.up()
    await content.getByText('Winter school').waitFor()
    assert.equal(await content.locator('[data-deck-placement]').count(), 1)
    if (process.env.CANVASDECK_TEST_HTML)
      assert.equal(await content.locator('article.episode-teaser').count(), 2)
    await page.waitForTimeout(1700)
    await page.screenshot({ path: join(base, 'canvas.png') })
    await click('originalPage')
    await content.getByText('Winter school').waitFor({ state: 'hidden' })
    await click('originalPage')
    await content.getByText('Winter school').waitFor()
    await click('item0')
    await content.locator('[data-deck-placement]').nth(1).waitFor()
    await click('undoDrop')
    await content
      .locator('[data-deck-placement]')
      .nth(1)
      .waitFor({ state: 'hidden' })
    console.log('Desktop page drag, comparison and undo passed')
    console.log('Desktop workflow passed', base)
  } finally {
    await browser?.close()
    child.kill()
    await new Promise((r) => setTimeout(r, 700))
  }
}
await run(false)
await run(true)
