import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { score } from './score.mjs'
import { fps, seconds, chapters } from './timing.mjs'
const ff = process.env.FFMPEG || 'ffmpeg'
const out = 'out'
mkdirSync(out, { recursive: true })
const run = (...args) =>
  execFileSync(ff, ['-loglevel', 'error', '-y', ...args], { stdio: 'inherit' })
const args = process.argv.slice(2)
if (args[0] === 'audio') {
  writeFileSync('out/music.wav', score())
  process.exit(0)
}
if (args[0] === 'finish') {
  writeFileSync('out/music.wav', score())
  run(
    '-i',
    'out/silent.mp4',
    '-i',
    'out/music.wav',
    '-c:v',
    'copy',
    '-af',
    'volume=2.5dB',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    'out/canvasdeck.mp4',
  )
  run(
    // The GIF loops the readiness chapter.
    '-ss',
    String(chapters[1]),
    '-t',
    String(chapters[2] - chapters[1]),
    '-i',
    'out/silent.mp4',
    '-filter_complex',
    '[0:v]fps=8,scale=960:-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    '-loop',
    '0',
    'out/canvasdeck.gif',
  )
  process.exit(0)
}
const bundle = await build({
  entryPoints: ['index.jsx'],
  bundle: true,
  write: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.svg': 'text', '.jpg': 'dataurl', '.css': 'text' },
})
writeFileSync(
  'out/player.html',
  '<!doctype html><meta charset=utf-8><style>body{margin:0;overflow:hidden}</style><div id=root></div>',
)
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--force-color-profile=srgb',
  ],
})
try {
  const worker = async () => {
    const page = await browser.newPage({
      viewport: { width: 2560, height: 1440 },
    })
    page.on('pageerror', (e) => console.error(e))
    await page.goto(pathToFileURL('out/player.html').href)
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    await page.waitForFunction(() => window.ready === 0, null, {
      timeout: 10000,
    })
    return async (frame) => {
      await page.evaluate(async (f) => {
        window.move(f)
        while (window.ready !== f) await new Promise(requestAnimationFrame)
        await Promise.all([...document.images].map((img) => img.decode()))
      }, frame)
      return page.screenshot({ type: 'png', timeout: 20000 })
    }
  }
  if (args.length) {
    const grab = await worker()
    for (const t of args)
      writeFileSync(
        'out/' + t + '.png',
        await grab(Math.round(Number(t) * fps)),
      )
  } else {
    const workers = await Promise.all(Array.from({ length: 3 }, worker))
    const enc = spawn(
      ff,
      [
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-vcodec',
        'png',
        '-i',
        '-',
        '-vf',
        'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-c:v',
        'libx264',
        '-threads',
        '4',
        '-preset',
        'medium',
        '-crf',
        '18',
        'out/silent.mp4',
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] },
    )
    const done = once(enc, 'close')
    for (let i = 0; i < Math.round(seconds * fps); i += workers.length) {
      const frames = await Promise.all(
        workers.filter((_, n) => i + n < Math.round(seconds * fps)).map((w, n) => w(i + n)),
      )
      for (const buf of frames)
        if (!enc.stdin.write(buf)) await once(enc.stdin, 'drain')
      if (i % 60 === 0) console.log(i + '/' + Math.round(seconds * fps))
    }
    enc.stdin.end()
    if ((await done)[0]) throw Error('Encode failed')
  }
} finally {
  await browser.close()
}
