import React, { useLayoutEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { fps, seconds, clicks } from './timing.mjs'
import { targets as hit } from './out/targets.json'

const W = 2560,
  H = 1440
const smooth = (u) => u * u * (3 - 2 * u)
function progress(t, start, end) {
  return smooth(Math.max(0, Math.min(1, (t - start) / (end - start))))
}
function path(t, keys) {
  const i = keys.findIndex((k) => k[0] > t)
  if (i <= 0) return keys[i === 0 ? 0 : keys.length - 1].slice(1)
  const a = keys[i - 1],
    b = keys[i],
    f = progress(t, a[0], b[0])
  return a.slice(1).map((x, j) => x + (b[j + 1] - x) * f)
}
// Source viewport is 1440 × 900 CSS pixels, captured at 2.5x.
// Each shot gives the time, screenshot and camera (centre X, centre Y, width).
const scenes = [
  [
    0,
    'placed',
    603,
    506,
    1110,
    'CanvasDeck and Claude   /   From brief to Drupal component',
  ],
  [
    2.65,
    'provider',
    600,
    328,
    1100,
    'Choose Anthropic and enter your Claude model ID.',
  ],
  [
    5.3,
    'empty',
    608,
    501,
    1100,
    'Describe the component and name the theme class to reuse.',
  ],
  [9.8, 'created', 600, 343, 1150, 'The first draft uses the Summit theme.'],
  [
    12.0,
    'focus',
    1110,
    520,
    680,
    'Ask Claude for an editable meeting point and a new link label.',
  ],
  [
    17.5,
    'edited',
    587,
    542,
    1050,
    'Claude’s revision adds the field to the form and preview.',
  ],
  [
    21.4,
    'twig',
    532,
    578,
    969,
    'The new Twig expression reads the meeting point.',
  ],
  [
    24.6,
    'before',
    720,
    392,
    1440,
    'Try the revised draft on a local copy of the page.',
  ],
  [27.35, 'drag', 720, 392, 1440, 'Drop it between the two episodes.'],
  [29.4, 'placed', 605, 505, 1150, 'Check the placement against the original.'],
  [32.55, 'original', 605, 488, 1170, 'Original page'],
  [34.35, 'placed', 605, 488, 1170, 'With the revised component'],
  [36.55, 'mobile', 604, 517, 1090, 'Check the same page at 390 pixels.'],
  [
    39.25,
    'library',
    560,
    337,
    1010,
    'The original has five fields. The revision has six.',
  ],
  [41.7, 'edited', 720, 360, 1440, 'Choose the revision to export.'],
  [
    42.6,
    'export',
    720,
    457,
    820,
    'Export a new folder. Keep the original component intact.',
  ],
  [45, 'importer', 720, 450, 1440, 'Already have a Drupal component?'],
  [
    47.4,
    'selected',
    720,
    450,
    1440,
    'Check its fields before importing a copy.',
  ],
  [50, 'album', 605, 560, 1190, 'Change the format and stock status.'],
  [
    52.3,
    'sold',
    605,
    560,
    1190,
    'The template replaces the price with “Sold out”.',
  ],
  [55, 'rail', 605, 550, 1180, 'Enter a delay in minutes.'],
  [56.8, 'delayed', 605, 550, 1180, 'The departure board updates immediately.'],
  [58.8, 'exhibit', 605, 562, 1200, 'Change the gallery and admission rule.'],
  [60.6, 'members', 605, 562, 1200, 'The changes stay in your local draft.'],
]
const points = [
  [0, 944, 516],
  [2.65, 385, 306],
  [3.5, 326, 303],
  [4.78, ...hit.provider_applySettings],
  [5.3, ...hit.provider_applySettings],
  [5.83, 178, 448],
  [6.38, 469, 539],
  [8.34, 469, 539],
  [9.14, ...hit.brief_generate],
  [9.8, ...hit.brief_generate],
  [10.4, 448, 526],
  [11, 450, 526],
  [12.37, ...hit.created_instruction],
  [13.05, 1404, 570],
  [15.99, 1404, 570],
  [16.74, ...hit.request_revise],
  [17.5, ...hit.request_revise],
  [18.15, 866, 714],
  [18.83, 866, 714],
  [19.64, 343, 456],
  [20.15, 343, 456],
  [21.16, ...hit.edited_tabTwig],
  [21.45, ...hit.edited_tabTwig],
  [22.14, 480, 735],
  [22.98, 480, 735],
  [24.28, ...hit.twig_tryPage],
  [24.62, ...hit.twig_tryPage],
  [25.76, 947, 321],
  [27.06, ...hit.before_item0],
  [27.5, ...hit.before_item0],
  [28.36, 879, 352],
  [29.24, ...hit.drop],
  [29.6, ...hit.drop],
  [30.22, 1120, 573],
  [31.47, 1120, 573],
  [32.42, ...hit.placed_originalPage],
  [33.78, 817, 227],
  [34.23, ...hit.placed_originalPage],
  [34.85, ...hit.placed_originalPage],
  [35.92, ...hit.placed_pageWidth],
  [36.55, ...hit.placed_pageWidth],
  [37.38, 874, 540],
  [39.25, 874, 540],
  [40, 680, 361],
  [41.5, ...hit.library_edit0],
  [41.7, ...hit.library_edit0],
  [42.46, ...hit.edited_export],
  [42.8, ...hit.edited_export],
  [43.62, ...hit.export_write],
  [44.99, ...hit.export_write],
  [45, 300, 696],
  [46.1, ...hit.importer_sample2],
  [47.35, ...hit.importer_sdc],
  [47.5, ...hit.importer_sdc],
  [48.25, 1260, 213],
  [48.72, 1260, 352],
  [49.92, ...hit.selected_generate],
  [50.06, ...hit.selected_generate],
  [51.12, ...hit.album_field2],
  [52.24, ...hit.album_field5],
  [52.5, ...hit.album_field5],
  [53.43, 1030, 548],
  [54.99, 1030, 548],
  [55, 628, 726],
  [56.68, ...hit.rail_field5],
  [56.95, ...hit.rail_field5],
  [57.8, 245, 515],
  [58.79, 245, 515],
  [58.8, 581, 700],
  [59.57, ...hit.exhibit_field3],
  [60.54, ...hit.exhibit_field5],
  [60.77, ...hit.exhibit_field5],
  [61.55, 1007, 585],
]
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
function Film() {
  const frame = useCurrentFrame(),
    t = frame / fps
  const [start, name, cx, cy, width, caption] = scenes
    .filter((s) => t >= s[0])
    .at(-1)
  let keys = [[start, cx, cy, width]]
  if (name === 'placed' && start === 0) keys.push([2.65, 605, 501, 1010])
  if (name === 'empty') keys.push([8.25, 608, 501, 1100], [9.33, 413, 604, 804])
  if (start === 9.8) keys.push([11.08, 600, 343, 1150], [12, 1110, 520, 680])
  if (start === 17.5)
    keys.push([19.83, 587, 542, 1050], [21.12, 570, 356, 1030])
  if (name === 'twig')
    keys.push([23.25, 532, 578, 969], [24.25, 652, 330, 1170])
  if (name === 'drag') keys.push([28, 720, 392, 1440], [29.4, 605, 505, 1150])
  if (start === 29.4)
    keys.push(
      [30.6, 605, 533, 1060],
      [31.37, 605, 533, 1060],
      [32.4, 605, 488, 1170],
    )
  if (start === 34.35)
    keys.push([35.2, 605, 488, 1170], [36.27, 690, 435, 1240])
  if (name === 'mobile')
    keys.push([37.38, 604, 515, 1020], [39.25, 604, 515, 1020])
  if (name === 'sold')
    keys.push([53.1, 605, 560, 1190], [54.77, 605, 443, 1020])
  if (name === 'delayed') keys.push([58.55, 605, 427, 1010])
  if (name === 'members') keys.push([62.25, 605, 449, 1030])
  const [u, v, w] = path(t, keys),
    scale = W / w
  const x = Math.max(0, Math.min(1440 - w, u - w / 2)),
    y = Math.max(0, Math.min(900 - H / scale, v - H / scale / 2))
  const [px, py] = path(t, points)
  const photo = (id, clipPath) => (
    <img
      src={'frames/' + id + '.png'}
      style={{
        position: 'absolute',
        width: 1440,
        height: 900,
        inset: 0,
        clipPath,
      }}
    />
  )
  const typing = name === 'empty' || name === 'focus'
  const subtitleAlpha = Math.min(
    progress(t, start, start + 0.14),
    1 - progress(t, seconds - 0.3, seconds),
  )
  useLayoutEffect(() => {
    window.ready = frame
  }, [frame])
  return (
    <AbsoluteFill
      style={{ overflow: 'hidden', fontFamily: 'Segoe UI, sans-serif' }}
    >
      <div
        style={{
          position: 'absolute',
          transformOrigin: '0 0',
          transform:
            'translate(' +
            -x * scale +
            'px,' +
            -y * scale +
            'px) scale(' +
            scale +
            ')',
        }}
      >
        {photo(
          name === 'album' && t >= 51.15
            ? 'digital'
            : name === 'exhibit' && t >= 59.6
              ? 'gallery'
              : name,
        )}
        {typing &&
          (name === 'empty'
            ? [[5.91, 8.33, 133, 425, 787, 31]]
            : [
                [12.71, 13.84, 1178, 457, 213, 21],
                [13.84, 15.04, 1178, 478, 236, 21],
                [15.04, 16.03, 1178, 499, 201, 25],
              ]
          ).map(([a, b, l, top, len, h], i) => {
            const k = Math.min(1, Math.max(0, (t - a) / (b - a)))
            return (
              <React.Fragment key={i}>
                {photo(
                  name === 'empty' ? 'brief' : 'request',
                  'inset(' +
                    top +
                    'px ' +
                    (1440 - l - len * k) +
                    'px ' +
                    (900 - top - h) +
                    'px ' +
                    l +
                    'px)',
                )}
                {k > 0 && k < 1 && (
                  <div
                    style={{
                      position: 'absolute',
                      left: l + len * k,
                      top: top + 4,
                      height: 16,
                      width: 1,
                      background: '#111',
                    }}
                  />
                )}
              </React.Fragment>
            )
          })}
        {name === 'drag' && (
          <div
            style={{
              position: 'absolute',
              left: px - 118,
              top: py - 53,
              width: 240,
              height: 46,
              boxShadow: '0 3px 10px #0002',
              background: 'white',
              overflow: 'hidden',
              opacity: 0.9,
            }}
          >
            <img
              src="frames/drag.png"
              style={{
                position: 'absolute',
                width: 1440,
                left: -1175,
                top: -182,
              }}
            />
          </div>
        )}
      </div>
      <div
        style={{
          position: 'absolute',
          left: (px - x) * scale,
          top: (py - y) * scale,
          opacity: t < 2.65 ? 0 : 1,
        }}
      >
        <Pointer t={t} />
      </div>
      <div
        style={{
          position: 'absolute',
          ...(t >= 45 ? { top: 28 } : { bottom: 28 }),
          width: '100%',
          display: 'flex',
          justifyContent: 'center',
          opacity: subtitleAlpha,
        }}
      >
        <div
          style={{
            padding: '12px 24px 15px',
            fontSize: 43,
            fontWeight: 500,
            color: '#fff',
            background: '#101010ed',
          }}
        >
          {caption}
        </div>
      </div>
      {t < 24.6 && (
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
function Root() {
  const ref = useRef(null)
  window.move = (f) => ref.current.seekTo(f)
  return (
    <Player
      ref={ref}
      component={Film}
      durationInFrames={fps * seconds}
      fps={fps}
      compositionWidth={W}
      compositionHeight={H}
      style={{ width: W, height: H }}
    />
  )
}
createRoot(document.getElementById('root')).render(<Root />)
