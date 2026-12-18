import { build } from 'esbuild'
import { copyFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
mkdirSync('desktop-dist', { recursive: true })
await build({
  entryPoints: ['ui/main.js'],
  outfile: 'desktop-dist/main.js',
  bundle: true,
  loader: { '.twig': 'text', '.yml': 'text', '.css': 'text' },
  platform: 'browser',
  alias: { twig: resolve('node_modules/twig/twig.min.js') },
  legalComments: 'eof',
})
for (const file of ['index.html', 'studio.css', 'details.css', 'readiness.css', 'states.css', 'apply.css', 'transfer.css'])
  copyFileSync('ui/' + file, 'desktop-dist/' + file)
