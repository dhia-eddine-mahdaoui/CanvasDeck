import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(4000)
  await page.addInitScript(() => {
    const projects = ['first', 'second'].map((host) => ({
      name: host,
      host,
      root: '/var/www',
      drafts: [],
    }))
    window.__TAURI__ = {
      core: {
        invoke: async (name, args) => {
          if (name === 'load') return { projects }
          if (name === 'mcp_check')
            return new Promise((resolve) => {
              window.finish = () =>
                resolve({
                  tools: [],
                  count: 0,
                  command: 'canvasdeck-mcp.exe',
                  args: ['--ssh', args.host, args.root],
                })
            })
        },
      },
    }
  })
  await page.goto(new URL('./desktop-dist/index.html', import.meta.url).href)
  await page.click('#mcpStart')
  await page.click('#testMcp')
  await page.selectOption('#share', 'second:/var/www')
  await page.evaluate(() => window.finish())
  if (await page.isVisible('#instructions')) throw Error('Stale host accepted')
  console.log('MCP host switch passed')
} finally {
  await browser.close()
}
