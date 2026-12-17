import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { join } from 'node:path'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
const out = mkdtempSync(join(tmpdir(), 'ssh-ui-'))
console.log(out)
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1180, height: 900 } })
  page.setDefaultTimeout(4500)
  await page.addInitScript(() => {
    const db = { projects: [] }
    const entries = [
      {
        name: 'Drupal site',
        directory: true,
        path: '/home/dev/Drupal site',
        drupal: true,
      },
      { name: 'theme', directory: true, path: '/home/dev/theme' },
      {
        name: 'composer.json',
        directory: false,
        path: '/home/dev/composer.json',
      },
    ]
    window.__TAURI__ = {
      core: {
        invoke: async (name, args) => {
          switch (name) {
            case 'load':
              return db
            case 'save':
              return
            case 'ssh_hosts':
              return ['staging']
            case 'ssh_browse':
              return !args.path || args.path === '/home/dev'
                ? { path: '/home/dev', parent: '/home', entries }
                : { path: args.path, parent: '/home/dev', entries: [] }
            case 'discover':
              return {
                root: args.root,
                environment: 'SSH',
                themes: [
                  {
                    path: 'theme',
                    name: 'Summit',
                    id: 'summit',
                    components: [
                      {
                        name: 'card',
                        path: 'theme/components/card',
                        yaml: 'name: Card\nprops:\n  type: object\n  properties:\n    title: {type: string, title: Title, examples: [Welcome]}',
                        twig: '<div>{{ title }}</div>',
                        css: '',
                      },
                    ],
                  },
                ],
                tokens: [],
                fields: [],
              }
            default:
              throw Error('Unexpected invocation ' + name)
          }
        },
      },
    }
  })
  await page.goto(new URL('./desktop-dist/index.html', import.meta.url).href)
  const click = (id) => page.click('#' + id)
  await click('remoteStart')
  await click('hosts')
  await click('alias0')
  await page.locator('#dir0').waitFor()
  await page.screenshot({ path: join(out, 'browse.png') })
  await page.fill('#findDir', 'theme')
  assert.ok(await page.isHidden('#dir0'))
  await page.fill('#findDir', '')
  await click('dir0')
  assert.equal(await page.inputValue('#remote'), '/home/dev/Drupal site')
  await click('upDir')
  await click('dir0')
  await click('open')
  await page.locator('#new').waitFor()
  assert.match(
    await page.innerText('aside'),
    /staging:\/home\/dev\/Drupal site/,
  )
  await click('edit0')
  assert.equal(await page.inputValue('#slug'), 'card-copy')
  await click('tabTwig')
  await page.fill('#code', '<h2>{{ title }}</h2>')
  await click('saveServer')
  assert.ok(await page.isDisabled('#write'))
  await page.check('#unlockOnce')
  await page.fill('#phrase', 'wrong')
  assert.ok(await page.isDisabled('#write'))
  await page.fill('#phrase', 'REPLACE staging/card')
  assert.ok(await page.isEnabled('#write'))
  await click('cancel')
  await click('saveServer')
  assert.ok(await page.isDisabled('#write'))
  assert.ok(!(await page.isChecked('#unlockOnce')))
  await click('cancel')
  await click('duplicate')
  assert.equal(await page.locator('#saveServer').count(), 0)
  await click('home')
  for (const i of [0, 1, 2, 3]) {
    await click('template' + i)
    await page.locator('#preview').waitFor()
    assert.equal(await page.isEnabled('#export'), true)
    await click('home')
  }
  await page.setViewportSize({ width: 930, height: 630 })
  assert.equal(
    await page
      .locator('main')
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
    true,
  )
  console.log('SSH browser fixture and all templates passed')
} finally {
  await browser.close()
}
