// Record the narration: one file per spoken caption, read by a Microsoft
// neural voice through edge-tts (pip install edge-tts). The text of each
// caption is sent to Microsoft. Lines that have not changed are not recorded
// again, so a normal render needs no network.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { promisify } from 'node:util'
import { lines } from './scenes.mjs'
const run = promisify(execFile)
const ff = process.env.FFMPEG || 'ffmpeg'
const VOICE = 'en-US-BrianNeural',
  RATE = '+4%'

// Names and commands as they should be spoken.
const spoken = (text) =>
  text
    .replaceAll('CanvasDeck', 'Canvas Deck')
    .replaceAll('check_component', 'check component')
    .replaceAll('14:02', 'two minutes past two')
    .replaceAll('SDC', 'S D C')

const texts = [...new Set(lines.map((l) => l.text))]
const book = {}
async function record(text) {
  const file =
    createHash('sha1').update([VOICE, RATE, spoken(text)].join('|')).digest('hex').slice(0, 12) + '.mp3'
  const path = 'voice/' + file
  if (!existsSync(path)) {
    const raw = 'out/raw-' + file
    const args = ['-m', 'edge_tts', '--voice', VOICE, '--rate=' + RATE, '--text', spoken(text), '--write-media', raw]
    // The service sometimes answers without audio; ask again before giving up.
    await run('python', args).catch(() => run('python', args)).catch(() => run('python', args))
    // Trim the silence the service adds at both ends.
    const trim = 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.03'
    await run(ff, ['-loglevel', 'error', '-y', '-i', raw, '-af', `${trim},areverse,${trim},areverse`, '-c:a', 'libmp3lame', '-b:a', '96k', path])
  }
  const { stdout } = await run(ff, ['-loglevel', 'error', '-i', path, '-f', 's16le', '-ac', '1', '-ar', '48000', '-'], {
    encoding: 'buffer',
    maxBuffer: 1 << 26,
  })
  book[text] = { file, dur: +(stdout.length / 96000).toFixed(3) }
}
const todo = [...texts]
await Promise.all(
  Array.from({ length: 2 }, async () => {
    while (todo.length) await record(todo.shift())
  }),
)
const ordered = Object.fromEntries(texts.map((t) => [t, book[t]]))
writeFileSync('voice/voice.json', JSON.stringify(ordered, null, 2) + '\n')
const used = new Set(texts.map((t) => book[t].file))
for (const f of readdirSync('voice')) if (f.endsWith('.mp3') && !used.has(f)) rmSync('voice/' + f)
const spokenFor = texts.reduce((s, t) => s + book[t].dur, 0)
console.log(`${texts.length} lines, ${spokenFor.toFixed(1)} s of speech`)
