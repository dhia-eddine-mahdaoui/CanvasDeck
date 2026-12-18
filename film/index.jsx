import React, { useLayoutEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { fps, seconds, clicks } from './timing.mjs'
import { scenes } from './scenes.mjs'
import { targets as hit, boxes } from './out/targets.json'
import cli from './out/cli.json'

const W = 2560,
  H = 1440
const smooth = (u) => u * u * (3 - 2 * u)
const progress = (t, a, b) => smooth(Math.max(0, Math.min(1, (t - a) / (b - a))))
function path(t, keys) {
  const i = keys.findIndex((k) => k[0] > t)
  if (i <= 0) return keys[i === 0 ? 0 : keys.length - 1].slice(1)
  const a = keys[i - 1],
    b = keys[i],
    f = progress(t, a[0], b[0])
  return a.slice(1).map((x, j) => x + (b[j + 1] - x) * f)
}
const point = (p) => {
  if (Array.isArray(p)) return p
  if (!hit[p]) throw Error('Unknown target ' + p)
  return hit[p]
}
// A camera spec is [cx, cy, width] or [targetKey, width].
const spec = (c) => (typeof c[0] === 'string' ? [...point(c[0]), c[1]] : c)
const keyframed = (cam) => Array.isArray(cam[0]) && typeof cam[0][0] === 'number' && Array.isArray(cam[0][1])
function camera(s, lt) {
  if (!keyframed(s.cam)) return spec(s.cam)
  return path(lt, s.cam.map(([t, c]) => [t, ...spec(c)]))
}
const at = (list, lt, first) => (list || []).filter((x) => lt >= x[0]).reduce((_, x) => x[1], first)
const captionOf = (s, lt) => (Array.isArray(s.cap) ? at(s.cap, lt, s.cap[0][1]) : s.cap)

// One pointer path across the whole film: it leaves for each target 0.6 s
// before it arrives and rests between moves.
const pointer = []
{
  let last = [930, 300]
  for (const s of scenes) {
    if (s.kind) continue
    for (const [t, target] of s.ptr || []) {
      const to = point(target),
        arrive = s.start + t,
        leave = Math.max(arrive - 0.6, pointer.at(-1)?.[0] ?? 0)
      if (leave < arrive) pointer.push([leave, ...last])
      pointer.push([arrive, ...to])
      last = to
    }
  }
}

function Pointer({ t }) {
  const elapsed = t - Math.max(-1, ...clicks.filter((v) => v <= t))
  const ripple = progress(elapsed, 0, 0.42)
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      {ripple < 1 && (
        <div
          style={{
            position: 'absolute',
            left: -32,
            top: -32,
            height: 60,
            width: 60,
            border: '3px solid #1746cf',
            borderRadius: '50%',
            opacity: 1 - ripple,
            transform: 'scale(' + (0.3 + ripple) + ')',
          }}
        />
      )}
      <svg
        viewBox="0 0 42 50"
        width={46}
        height={54}
        style={{
          position: 'absolute',
          left: -5,
          top: -5,
          filter: 'drop-shadow(0 2px 2px #15151555)',
          transformOrigin: '5px 5px',
          transform: 'scale(' + (0.8 + 0.2 * progress(elapsed, 0, 0.16)) + ')',
        }}
      >
        <path
          d="M5 5L36 26 23 28 30 42 22 46 15 31 5 41Z"
          fill="#131313"
          stroke="white"
          strokeWidth="2.7"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  )
}

const still = (id, clipPath) => (
  <img
    src={'frames/' + id + '.png'}
    style={{ position: 'absolute', width: 1440, height: 900, inset: 0, clipPath }}
  />
)

function UI({ s, lt, t }) {
  const [u, v, w] = camera(s, lt),
    scale = W / w
  const x = Math.max(0, Math.min(1440 - w, u - w / 2)),
    y = Math.max(0, Math.min(900 - H / scale, v - H / scale / 2))
  const shot = at(s.swap, lt, s.shot)
  const [px, py] = path(t, pointer)
  let wipe = null
  if (s.wipe && shot === s.shot) {
    const { to, box, a, b, rows, row, pad } = s.wipe
    const [bx, by, bw] = boxes[box]
    const k = Math.max(0, Math.min(1, (lt - a) / (b - a))) * rows
    wipe = Array.from({ length: rows }, (_, i) => {
      const f = Math.max(0, Math.min(1, k - i))
      if (!f) return null
      const top = by + pad + i * row
      return (
        <React.Fragment key={i}>
          {still(to, `inset(${top}px ${1440 - bx - bw * f}px ${900 - top - row}px ${bx}px)`)}
          {f < 1 && (
            <div style={{ position: 'absolute', left: bx + 10 + (bw - 20) * f, top: top + 4, height: row - 8, width: 1, background: '#111' }} />
          )}
        </React.Fragment>
      )
    })
  }
  return (
    <AbsoluteFill style={{ background: '#f3f4f6', overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          transformOrigin: '0 0',
          transform: `translate(${-x * scale}px,${-y * scale}px) scale(${scale})`,
        }}
      >
        {still(shot)}
        {wipe}
      </div>
      <div style={{ position: 'absolute', left: (px - x) * scale, top: (py - y) * scale }}>
        <Pointer t={t} />
      </div>
      {s.sim && (
        <span
          style={{
            position: 'absolute',
            right: 18,
            top: 16,
            background: '#fff',
            border: '1px solid #999',
            padding: '7px 14px 9px',
            fontSize: 28,
            color: '#151515',
          }}
        >
          Claude · Simulated responses
        </span>
      )}
    </AbsoluteFill>
  )
}

const photo = (name) => '../summit/' + name + '.jpg'
const serif = 'Georgia, serif',
  sans = 'Arial, sans-serif',
  mono = '"Cascadia Mono", Consolas, monospace'

function Title({ lt }) {
  const a = progress(lt, 0.2, 1)
  return (
    <AbsoluteFill style={{ background: `center 60% / cover url(${photo('braies')})` }}>
      <div
        style={{
          position: 'absolute',
          left: 120,
          bottom: 120,
          width: 1180,
          padding: '56px 64px 60px',
          background: '#fff',
          color: '#111',
          opacity: a,
          transform: `translateY(${(1 - a) * 24}px)`,
        }}
      >
        <div style={{ font: `22px/1 ${sans}`, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#555' }}>
          Windows app for Drupal Single Directory Components
        </div>
        <div style={{ font: `normal 132px/1 ${serif}`, letterSpacing: '-0.045em', margin: '28px 0 26px' }}>CanvasDeck</div>
        <div style={{ font: `40px/1.3 ${sans}`, color: '#222' }}>
          Find out why Drupal Canvas hides a component. Fix it, test every state and ship the change safely.
        </div>
      </div>
    </AbsoluteFill>
  )
}

function Chapter({ s, lt }) {
  const a = progress(lt, 0, 0.5)
  return (
    <AbsoluteFill style={{ background: '#fff', color: '#111' }}>
      <div style={{ position: 'absolute', left: 1460, top: 0, right: 0, bottom: 0, background: `center / cover url(${photo(s.photo)})` }} />
      <div style={{ position: 'absolute', left: 170, top: 560, width: 1180, opacity: a, transform: `translateY(${(1 - a) * 20}px)` }}>
        <div style={{ font: `30px/1 ${sans}`, color: '#666', letterSpacing: '0.12em' }}>{s.n}</div>
        <div style={{ height: 1, background: '#262626', margin: '30px 0 34px' }} />
        <div style={{ font: `normal 104px/1.05 ${serif}`, letterSpacing: '-0.04em' }}>{s.title}</div>
      </div>
    </AbsoluteFill>
  )
}

const typed = (text, lt, a, b) => text.slice(0, Math.round(text.length * Math.max(0, Math.min(1, (lt - a) / (b - a)))))
const tone = (line) =>
  /^HIDDEN/.test(line)
    ? '#b3261e'
    : /^WARNINGS/.test(line)
      ? '#8a5a00'
      : /^READY/.test(line)
        ? '#1a7f37'
        : /^(New|Fixed) since|^Prop changes|^\d+ components|^Canvas readiness/.test(line)
          ? '#111'
          : '#333'
function Window({ title, children, scroll = 0 }) {
  return (
    <AbsoluteFill style={{ background: '#ecebe7' }}>
      <div
        style={{
          position: 'absolute',
          left: 70,
          top: 54,
          right: 70,
          bottom: 150,
          background: '#fff',
          border: '1px solid #c9c8c3',
          boxShadow: '0 10px 40px #0000001a',
          overflow: 'hidden',
        }}
      >
        <div style={{ height: 58, borderBottom: '1px solid #ddd', font: `24px/58px ${sans}`, color: '#444', paddingLeft: 26 }}>{title}</div>
        <div style={{ position: 'absolute', top: 59, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
          <div style={{ padding: '26px 34px', font: `28px/1.45 ${mono}`, whiteSpace: 'pre-wrap', color: '#222', transform: `translateY(${-scroll}px)` }}>
            {children}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  )
}
const PROMPT = 'PS C:\\sites\\summit> '
function Run({ lt, run, a, out, lines, max = 99, exit }) {
  const all = run.text.split('\n').slice(0, max)
  return (
    <>
      <div>
        <span style={{ color: '#777' }}>{PROMPT}</span>
        <span style={{ color: '#111', fontWeight: 600 }}>{typed(run.command, lt, a, a + 0.9)}</span>
      </div>
      {all
        .filter((_, i) => lt >= out + i * 0.035)
        .map((l, i) => (
          <div key={i} style={{ color: tone(l), fontWeight: tone(l) === '#333' ? 400 : 600 }}>
            {l || ' '}
          </div>
        ))}
      {lines && lt >= out + all.length * 0.035 && all.length < run.text.split('\n').length && <div style={{ color: '#888' }}>…</div>}
      {exit !== undefined && lt >= exit && (
        <>
          <div style={{ marginTop: 10 }}>
            <span style={{ color: '#777' }}>{PROMPT}</span>
            <span style={{ color: '#111', fontWeight: 600 }}>{typed('$LASTEXITCODE', lt, exit, exit + 0.5)}</span>
          </div>
          {lt >= exit + 0.8 && <div style={{ color: '#b3261e', fontWeight: 700 }}>{run.exit}</div>}
        </>
      )}
    </>
  )
}
function Terminal({ s, lt }) {
  const [one, two, three] = cli.runs
  return (
    // The exit code would fall below the window on the first page, so it scrolls.
    <Window title="Windows PowerShell" scroll={s.page === 0 ? 110 * progress(lt, 4.4, 4.7) : 0}>
      {s.page === 0 ? (
        <Run lt={lt} run={one} a={0.3} out={1.5} exit={4.6} />
      ) : (
        <>
          <Run lt={lt} run={two} a={0.3} out={1.4} max={9} lines exit={3.1} />
          {lt >= 4.1 && (
            <div style={{ marginTop: 18 }}>
              <Run lt={lt} run={three} a={4.1} out={5.1} max={3} lines />
            </div>
          )}
        </>
      )}
    </Window>
  )
}
function Mcp({ lt }) {
  // The request on one line, then the response with each fix on one line and
  // long messages shortened, large enough to read. The two issues fill the page.
  const request = JSON.stringify({ name: 'check_component', arguments: { name: 'hut-card' } })
  const response = JSON.stringify(cli.mcp, null, 2)
    .replace(/\{\n\s+"kind"[^}]*\}/g, (m) => m.replace(/\s*\n\s*/g, ' '))
    .replace(/("message": ")([^"]{58})[^"]*"/g, '$1$2…"')
    .split('\n')
  const LH = 48,
    view = 18,
    shown = Math.min(view, response.filter((_, i) => lt >= 1.6 + i * 0.07).length),
    scroll = 0
  return (
    <Window title="canvasdeck-mcp · stdio">
      <div style={{ font: `22px/1 ${sans}`, color: '#666', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
        Coding assistant → CanvasDeck · tools/call
      </div>
      <div style={{ font: `36px/1.4 ${mono}`, color: '#111', fontWeight: 600, margin: '14px 0 26px' }}>
        {typed(request, lt, 0.3, 1.2)}
      </div>
      <div style={{ font: `22px/1 ${sans}`, color: '#666', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 14 }}>
        CanvasDeck → coding assistant
      </div>
      <div style={{ height: view * LH, overflow: 'hidden', font: `33px/${LH}px ${mono}`, WebkitMaskImage: 'linear-gradient(#000 88%, transparent)' }}>
        <div style={{ transform: `translateY(${-scroll}px)` }}>
          {response.slice(0, shown).map((l, i) => (
            <div
              key={i}
              style={{
                color: /"(rule|status|severity)"/.test(l) ? '#b3261e' : /"fix"/.test(l) ? '#1a7f37' : '#333',
                fontWeight: /"(rule|fix|status)"/.test(l) ? 600 : 400,
                whiteSpace: 'pre',
              }}
            >
              {l}
            </div>
          ))}
        </div>
      </div>
    </Window>
  )
}
function End({ lt }) {
  const a = progress(lt, 0, 0.7)
  const items = [
    'Canvas readiness with one-click fixes',
    'States: every value, phone width and Arabic',
    'canvasdeck-check for CI, check_component over MCP',
    'Apply to source with a diff and a backup',
    'Copy components between projects',
    'Import, generate, try on a page, export a copy',
  ]
  return (
    <AbsoluteFill style={{ background: '#fff', color: '#111' }}>
      <div style={{ position: 'absolute', left: 1600, top: 0, right: 0, bottom: 0, background: `center / cover url(${photo('stars')})` }} />
      <div style={{ position: 'absolute', left: 170, top: 230, width: 1300, opacity: a }}>
        <div style={{ font: `normal 120px/1 ${serif}`, letterSpacing: '-0.045em' }}>CanvasDeck</div>
        <div style={{ height: 1, background: '#262626', margin: '46px 0 40px' }} />
        {items.map((x, i) => (
          <div key={i} style={{ font: `38px/1.7 ${sans}`, opacity: progress(lt, 0.3 + i * 0.12, 0.8 + i * 0.12) }}>
            {x}
          </div>
        ))}
        <div style={{ font: `24px/1.4 ${sans}`, color: '#666', marginTop: 50 }}>
          Windows desktop app for Drupal 10.3 and 11. Claude responses in this film are simulated.
        </div>
      </div>
    </AbsoluteFill>
  )
}

function SceneView({ s, t }) {
  const lt = t - s.start
  if (s.kind === 'title') return <Title lt={lt} />
  if (s.kind === 'chapter') return <Chapter s={s} lt={lt} />
  if (s.kind === 'term') return <Terminal s={s} lt={lt} />
  if (s.kind === 'mcp') return <Mcp lt={lt} />
  if (s.kind === 'end') return <End lt={lt} />
  return <UI s={s} lt={lt} t={t} />
}

const FADE = 0.3
function Film() {
  const frame = useCurrentFrame(),
    t = frame / fps
  const i = scenes.findLastIndex((s) => t >= s.start)
  const s = scenes[i],
    prev = scenes[i - 1],
    lt = t - s.start
  const fading = prev && lt < FADE && (s.kind || prev.kind)
  const caption = s.kind && !['term', 'mcp'].includes(s.kind) ? null : captionOf(s, lt)
  const capStart = s.start + (Array.isArray(s.cap) ? Math.max(0, ...s.cap.filter((x) => lt >= x[0]).map((x) => x[0])) : 0)
  const same = !Array.isArray(s.cap) && prev && !prev.kind && captionOf(prev, prev.dur) === caption
  const capAlpha = Math.min(same ? 1 : progress(t, capStart, capStart + 0.15), 1 - progress(t, seconds - 0.3, seconds))
  useLayoutEffect(() => {
    window.ready = frame
  }, [frame])
  return (
    <AbsoluteFill style={{ overflow: 'hidden', fontFamily: 'Segoe UI, sans-serif', background: '#fff' }}>
      {fading && <SceneView s={prev} t={s.start - 1 / fps} />}
      <AbsoluteFill style={{ opacity: fading ? progress(lt, 0, FADE) : 1 }}>
        <SceneView s={s} t={t} />
      </AbsoluteFill>
      {caption && (
        <div
          style={{
            position: 'absolute',
            bottom: 28,
            width: '100%',
            display: 'flex',
            justifyContent: 'center',
            opacity: capAlpha,
          }}
        >
          <div style={{ padding: '12px 24px 15px', fontSize: 43, fontWeight: 500, color: '#fff', background: '#101010ed' }}>
            {caption}
          </div>
        </div>
      )}
    </AbsoluteFill>
  )
}
function Root() {
  const ref = useRef(null)
  window.move = (f) => ref.current.seekTo(f)
  return (
    <Player
      ref={ref}
      component={Film}
      durationInFrames={Math.round(fps * seconds)}
      fps={fps}
      compositionWidth={W}
      compositionHeight={H}
      style={{ width: W, height: H }}
    />
  )
}
createRoot(document.getElementById('root')).render(<Root />)
