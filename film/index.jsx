import React, { useLayoutEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import sheet from './summit/global.css'
import dawn from './summit/dawn.jpg'
import stars from './summit/stars.jpg'
import braies from './summit/braies.jpg'
import waveText from './summit/wave.svg'
import playText from './summit/play.svg'
const wave = 'data:image/svg+xml,' + encodeURIComponent(waveText),
  play = 'data:image/svg+xml,' + encodeURIComponent(playText)
const styles = sheet
  .replaceAll('dawn.jpg', dawn)
  .replaceAll('stars.jpg', stars)
  .replaceAll('braies.jpg', braies)
  .replaceAll('wave.svg', wave)
  .replaceAll('play.svg', play)
import { clicks, fps, seconds } from './timing.mjs'

const blue = '#1547db',
  ink = '#14203c',
  mint = '#ffe0ab'
const smooth = (x) => x * x * (3 - 2 * x)
const ease = (t, a, b) => smooth(Math.min(1, Math.max(0, (t - a) / (b - a))))
const pos = (left, top, width, height) => ({
  position: 'absolute',
  left,
  top,
  width,
  height,
})
const mix = (a, b, p) => a + (b - a) * p
function track(t, points) {
  const i = points.findIndex((p) => p[0] > t)
  if (i < 1) return points[i === 0 ? 0 : points.length - 1].slice(1)
  const a = points[i - 1],
    b = points[i]
  return a.slice(1).map((x, j) => mix(x, b[j + 1], ease(t, a[0], b[0])))
}
const css = `
.narrow .episode-teaser::after{width:34px;height:34px;background-size:14px}.narrow .alpine-trip{background-size:cover}.unformatted {font:17px 'Segoe UI';color:#183b36;padding:12px 24px;border-left:3px solid #a8bdb5}
.unformatted h2{font:normal 37px Georgia;letter-spacing:-1px;margin:9px 0}
.unformatted p{margin:10px 0}.unformatted a{margin-left:24px;color:#145e60;text-decoration:underline}.episode-teaser,.episode-teaser.night{margin:0}

*{box-sizing:border-box}
.film{font:20px 'Segoe UI',Arial;color:#fff;background:radial-gradient(ellipse at 68% 60%,#174b47 0%,#102c2d 46%,#06191d 92%)}
.ui{position:absolute;background:#f3f6fb;color:#17243d;width:1440px;height:850px;overflow:hidden;border-radius:20px;box-shadow:0 28px 85px #01071d99,0 0 0 1px #ffffff59;transform-origin:0 0;font-size:18px}
.panel,.aside{background:white;border:1px solid #dbe1ed;border-radius:16px;box-shadow:0 4px 12px #14203c08}
.aside{border-radius:0}
.btn,.field,.badge{background:white;border-radius:9px;display:flex;align-items:center;justify-content:center;color:#1643cb;white-space:nowrap;font-weight:600;font-size:17px;border:1px solid #b1c2ee;height:45px;padding:0 18px}
.btn.fill{background:#143ed0;color:white;border-color:#143ed0;box-shadow:0 4px 10px #163ab82b}
.field{justify-content:space-between;border-color:#acbbd1;color:#14203c;font-weight:400;font-size:18px;height:48px;padding:0 14px}
.badge{background:#e9efff;border:none;height:32px;font-size:15px;border-radius:20px;padding:0 12px}
.label{font-size:16px;font-weight:600;margin:0 0 8px}
.tab{height:49px;padding:13px 19px;font-weight:500;color:#44557b}
.on{color:#183ed3;border-bottom:4px solid #2047db;font-weight:700}
.tiny{color:#5e6c89;font-size:16px;line-height:1.45}
`
function Logo({ s = 50 }) {
  return (
    <div
      style={{
        width: s,
        height: s,
        borderRadius: s * 0.25,
        background: 'linear-gradient(140deg,#7683ff,#183ee8 80%)',
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: s * 0.077,
        padding: s * 0.218,
        boxShadow: '0 5px 18px #183ee82b',
      }}
    >
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          style={{
            gridRow: i ? undefined : 'span 2',
            background: 'white',
            borderRadius: s * 0.024,
          }}
        />
      ))}
    </div>
  )
}
function Btn({ x, y, w, children, fill = false, style = {} }) {
  return (
    <div
      className={fill ? 'btn fill' : 'btn'}
      style={{ ...pos(x, y, w), ...style }}
    >
      {children}
    </div>
  )
}
function Field({ x, y, w, label, children, select, active }) {
  return (
    <div style={pos(x, y, w)}>
      <div className="label">{label}</div>
      <div
        className="field"
        style={
          active ? { boxShadow: '0 0 0 3px #2a57fe26', borderColor: blue } : {}
        }
      >
        <span>{children}</span>
        {select && <span>⌄</span>}
      </div>
    </div>
  )
}
function Tabs({ names, active }) {
  return (
    <div
      style={{
        ...pos(105, 93, 920),
        display: 'flex',
        borderBottom: '1px solid #d6deea',
      }}
    >
      {names.map((n) => (
        <div key={n} className={'tab ' + (n === active ? 'on' : '')}>
          {n}
        </div>
      ))}
    </div>
  )
}
function Rail({ pages }) {
  return (
    <div
      style={{
        ...pos(0, 0, 72, 850),
        background: 'white',
        borderRight: '1px solid #d7deea',
      }}
    >
      <div style={pos(15, 23)}>
        <Logo s={42} />
      </div>
      {[
        'M4 5h16v14H4zM10 5v14',
        'M3 11l9-8 9 8v10h-6v-7H9v7H3z',
        'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
        'M3 4h18v16H3zM3 10h18M10 10v10',
        'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
        'M5 12h14M12 5v14',
        'M2 6h7l2 3h11v11H2z',
        'M5 19l14-14M8 4h12v12',
      ].map((d, i) => (
        <div
          key={i}
          style={{
            ...pos(12, 91 + i * 61, 48, 48),
            padding: 11,
            borderRadius: 12,
            background: i === (pages ? 3 : 2) ? '#e5ebff' : '',
          }}
        >
          <svg viewBox="0 0 24 24" width={26}>
            <path
              d={d}
              stroke={i === (pages ? 3 : 2) ? blue : '#546587'}
              strokeWidth="1.7"
              strokeLinejoin="round"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
        </div>
      ))}
    </div>
  )
}
function Head({ name, children }) {
  return (
    <>
      <div style={{ ...pos(106, 19), fontSize: 15, color: '#536589' }}>
        CanvasDeck / Summit
      </div>
      <b style={{ ...pos(105, 46), fontSize: 32, letterSpacing: -1 }}>{name}</b>
      {children}
    </>
  )
}
function Type({ t, start, end, txt }) {
  return (
    <>
      {txt.slice(
        0,
        Math.max(0, Math.floor((txt.length * (t - start)) / (end - start))),
      )}
      {t >= start && t < end + 0.4 && (
        <span style={{ borderRight: '2px solid ' + blue }} />
      )}
    </>
  )
}
function Brief({ t }) {
  return (
    <>
      <Head name="Create component" />
      <Tabs
        names={['Brief', 'SDC', 'HTML', 'Twig', 'Screenshot', 'Figma']}
        active="Brief"
      />
      <div className="panel" style={pos(105, 160, 1000, 657)}>
        <Field x={34} y={25} w={440} label="Preview theme" select>
          Summit
        </Field>
        <div style={{ ...pos(36, 124), fontSize: 17 }}>
          ☐　Include additional component CSS from this source
        </div>
        <Field x={34} y={180} w={922} label="Component name (optional)">
          Field trip
        </Field>
        <div style={pos(34, 287, 922)}>
          <div className="label">
            Describe the component and its editable content
          </div>
          <div
            className="field"
            style={{
              height: 127,
              display: 'block',
              padding: 20,
              fontSize: 23,
              borderColor: blue,
              boxShadow: '0 0 0 4px #1547db15',
            }}
          >
            <Type
              t={t}
              start={3.95}
              end={6.55}
              txt="A field trip event with a date, venue and booking link."
            />
          </div>
        </div>
        <div
          style={{
            ...pos(34, 470, 922),
            background: '#f1f5ff',
            borderRadius: 10,
            padding: 20,
            color: '#385186',
          }}
        >
          Offline templates recognize common patterns such as event, pricing,
          profile and hero.
        </div>
        <Btn x={34} y={565} w={185} fill>
          ✦　Create draft
        </Btn>
        <Btn x={236} y={565}>
          Cancel
        </Btn>
      </div>
      <div className="aside" style={{ ...pos(1140, 0, 300, 850), padding: 25 }}>
        <b>Component source</b>
        <p className="tiny">Offline templates</p>
      </div>
    </>
  )
}
function Trip({ styled = 1, title = 'Lake Braies by boat' }) {
  const content = (
    <div className="field-trip__body">
      <small className="field-trip__date">18 July 2027</small>
      <h2 className="field-trip__title">{title}</h2>
      <p className="field-trip__description">A guided morning on the water.</p>
      <small className="field-trip__location">
        South Tyrol, Italy · 3 hours
      </small>
      <a>Reserve a seat</a>
    </div>
  )
  return (
    <div style={{ position: 'relative', height: 205 }}>
      {styled < 1 && (
        <div className="unformatted" style={{ opacity: 1 - styled }}>
          {content}
        </div>
      )}
      <article
        className="alpine-trip"
        style={{
          ...pos(0, 0, '100%'),
          clipPath: 'inset(0 ' + (1 - styled) * 100 + '% 0 0 round 14px)',
        }}
      >
        {content}
      </article>
    </div>
  )
}
function Library() {
  return (
    <>
      <Head name="Components">
        <Btn x={897} y={35}>
          Canvas pages
        </Btn>
        <Btn x={1085} y={35} fill>
          ＋ Add component
        </Btn>
      </Head>
      <Tabs names={['Components', 'Theme and fields']} active="Components" />
      <div className="panel" style={pos(105, 163, 1230, 470)}>
        <Field x={31} y={23} w={320} label="Preview theme" select>
          Summit
        </Field>
        <Field x={370} y={23} w={428} label="Component name">
          Search components
        </Field>
        <Field x={825} y={23} w={341} label="Provider" select>
          All providers
        </Field>
        {[
          ['Component', 'Provider', 'Inputs', 'Operations'],
          ['Field trip', 'Draft', '6', 'Edit'],
          ['alert', 'Summit', '1', 'Open as draft'],
          ['episode-teaser', 'Summit', '3', 'Open as draft'],
        ].map((row, i) => (
          <div
            key={i}
            style={{
              ...pos(31, 131 + 75 * i, 1135, 72),
              display: 'grid',
              gridTemplateColumns: '420px 255px 150px 170px',
              alignItems: 'center',
              borderBottom: '1px solid #e3eaf5',
              fontWeight: i ? 400 : 700,
            }}
          >
            {row.map((v, j) => (
              <div key={j} className={j === 3 && i ? 'btn' : ''}>
                {v}
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  )
}
function Editor({ t }) {
  const design = t >= 10.25,
    styled = ease(t, 12.85, 13.32)
  const title =
    t < 8.72 ? (
      'Design workshop'
    ) : t < 9.7 ? (
      <Type t={t} start={8.72} end={9.65} txt="Lake Braies by boat" />
    ) : (
      'Lake Braies by boat'
    )
  return (
    <>
      <Head name="Field trip">
        <Btn x={725} y={35} w={168}>
          Try on page
        </Btn>
        <Btn x={908} y={35} w={190} fill>
          Export new copy
        </Btn>
      </Head>
      <Tabs
        names={['Inputs', 'Design', 'YAML', 'Twig', 'CSS']}
        active={design ? 'Design' : 'Inputs'}
      />
      <div className="panel" style={pos(105, 166, 994, 663)}>
        <b style={{ ...pos(28, 42), fontSize: 22 }}>Preview</b>
        <Btn x={510} y={44}>
          Compare
        </Btn>
        <Field x={644} y={17} w={157} label="Language" select>
          English
        </Field>
        <Field x={817} y={17} w={149} label="Viewport" select>
          Fit
        </Field>
        <div
          style={{
            ...pos(26, 112, 940, 265),
            border: '12px solid #edf1f8',
            borderRadius: 15,
            padding: 18,
          }}
        >
          <Trip styled={styled} title={title} />
        </div>
        {design ? (
          <>
            <Field
              x={28}
              y={406}
              w={689}
              label="Reuse a project class"
              active={t < 12.85}
            >
              {t < 12.85 ? (
                <Type t={t} start={10.85} end={12.08} txt="alpine-trip" />
              ) : (
                <span className="tiny">
                  Find a class from the selected theme
                </span>
              )}
            </Field>
            <Btn x={736} y={434} w={202}>
              Add to component
            </Btn>
            {['Background', 'Text', 'Corner radius (px)', 'Padding (px)'].map(
              (n, i) => (
                <div key={n} style={pos(30 + 230 * i, 520, 210)}>
                  <div className="label">{n}</div>
                  <div
                    style={{
                      height: i < 2 ? 32 : 7,
                      marginTop: i < 2 ? 8 : 19,
                      borderRadius: 7,
                      background: [
                        '#fff',
                        '#172033',
                        'linear-gradient(to right,#1840d6 30%,#d0daee 30%)',
                        'linear-gradient(to right,#1840d6 48%,#d0daee 48%)',
                      ][i],
                      border: '1px solid #cdd6ea',
                    }}
                  />
                </div>
              ),
            )}
          </>
        ) : (
          <>
            <Field x={30} y={406} w={446} label="Date">
              18 July 2027
            </Field>
            <Field x={495} y={406} w={464} label="Title *" active={t >= 8.7}>
              {title}
            </Field>
            <Field x={30} y={518} w={446} label="Description">
              A guided morning on the water.
            </Field>
            <Field x={495} y={518} w={464} label="Location">
              South Tyrol, Italy · 3 hours
            </Field>
          </>
        )}
      </div>
      <div className="aside" style={pos(1130, 0, 310, 850)}>
        <b style={pos(22, 30)}>Component settings</b>
        <Field x={22} y={90} w={263} label="Machine name">
          field-trip
        </Field>
        <Field x={22} y={194} w={263} label="Preview theme" select>
          Summit
        </Field>
        <div className="badge" style={pos(22, 300)}>
          Local checks passed
        </div>
        <p className="tiny" style={pos(22, 340, 258)}>
          Local schema and Twig checks. Confirm discovery in Drupal after
          export.
        </p>
        <b style={pos(22, 475)}>✧ Assistant</b>
        <div className="tiny" style={pos(22, 530)}>
          Offline templates
        </div>
        <Btn x={22} y={580}>
          Choose an AI provider
        </Btn>
      </div>
    </>
  )
}
function Episode({ second }) {
  return (
    <article className={'episode-teaser' + (second ? ' night' : '')}>
      <div className="episode-teaser__copy">
        <div className="episode-teaser__details">
          {second ? 'Episode 09' : 'Episode 08'}
          <span>·</span>
          {second ? '36 min' : '24 min'}
        </div>
        <a className="episode-teaser__title">
          {second ? 'Beneath the Milky Way' : 'First light in the Dolomites'}
        </a>
      </div>
    </article>
  )
}
function Stack({ p, ghost = 1, mobile = false, indicator = false }) {
  return (
    <div
      className={mobile ? 'narrow' : ''}
      style={{ background: 'white', borderRadius: 14 }}
    >
      <Episode mobile={mobile} />
      <div style={{ position: 'relative', height: 14 }}>
        {indicator && (
          <div
            style={{
              ...pos(0, 5, '100%', 5),
              background: '#284fff',
              borderRadius: 9,
              boxShadow: '0 0 12px #164eff66',
            }}
          />
        )}
      </div>
      <div style={{ height: p * 219, overflow: 'hidden' }}>
        <div
          style={{
            opacity: p * ghost,
            transform: 'translateY(' + (-18 + 18 * p) + 'px)',
          }}
        >
          <Trip mobile={mobile} />
        </div>
      </div>
      <Episode second mobile={mobile} />
    </div>
  )
}
function Popup({ t, exporting }) {
  const a = exporting ? 38.25 : 15.5,
    pr = ease(t, a, a + 0.31),
    browse = t >= 17.45
  return (
    <AbsoluteFill
      style={{
        background: '#101b3966',
        opacity: pr,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        className="panel"
        style={{
          position: 'relative',
          width: 700,
          height: exporting ? 420 : 560,
          transform: 'translateY(' + (1 - pr) * 24 + 'px)',
          boxShadow: '0 20px 65px #090d232b',
        }}
      >
        <b style={{ ...pos(36, 32), fontSize: 27 }}>
          {exporting ? 'Export component' : 'Load a Canvas page'}
        </b>
        {exporting ? (
          <>
            <Field x={36} y={103} w={625} label="Destination" select>
              Summit　·　web/themes/custom/summit
            </Field>
            <div
              style={{ ...pos(36, 208), color: blue, font: '20px Consolas' }}
            >
              components/field-trip/
            </div>
            <div
              style={{ ...pos(36, 258, 603), fontSize: 19, lineHeight: 1.45 }}
            >
              Creates a new folder with YAML, Twig and optional CSS. Existing
              components are never overwritten.
            </div>
            <Btn x={345} y={341}>
              Cancel
            </Btn>
            <Btn fill x={472} y={341} w={191}>
              Write new files
            </Btn>
          </>
        ) : (
          <>
            <Field x={36} y={97} w={625} label="Page URL">
              https://summit.ddev.site/
            </Field>
            <div className="tiny" style={pos(36, 193)}>
              Browse menu links without cookies or load this URL directly.
            </div>
            <Btn x={36} y={240} w={167}>
              Browse site
            </Btn>
            <Btn x={220} y={240} fill>
              Load snapshot
            </Btn>
            {browse ? (
              <>
                <Field x={36} y={315} label="Find a linked page" w={625}>
                  <Type t={t} start={17.86} end={18.68} txt="Field Notes" />
                </Field>
                <div
                  style={{
                    ...pos(36, 406, 625),
                    background: t > 19 ? '#edf2ff' : '#f7f9ff',
                    padding: '15px 19px',
                    borderRadius: 10,
                  }}
                >
                  <b style={{ color: blue }}>Field Notes</b>
                  <div className="tiny">/field-notes</div>
                </div>
              </>
            ) : (
              <>
                <div style={pos(36, 342)}>Or choose saved HTML</div>
                <div className="tiny" style={pos(36, 417, 620)}>
                  Snapshots stay local. Scripts, external assets and form
                  actions are disabled.
                </div>
              </>
            )}
          </>
        )}
      </div>
    </AbsoluteFill>
  )
}
function Pages({ t, x, y }) {
  const drag = t >= 21.7 && t < 24.15,
    orig = t >= 27.6 && t < 30.1
  const p = ease(t, 24.15, 24.7) - ease(t, 27.6, 28.03) + ease(t, 30.1, 30.58)
  const mob = ease(t, 33.45, 34.16)
  return (
    <>
      <Head name="Canvas pages">
        <Btn x={932} y={30} w={160} fill>
          ＋ Load page
        </Btn>
      </Head>
      <div className="panel" style={pos(102, 107, 992, 711)}>
        {t >= 19.55 && (
          <>
            <Field x={23} y={18} w={395} label="Snapshot" select>
              Field Notes
            </Field>
            <Field x={436} y={18} w={190} label="Theme" select>
              Summit
            </Field>
            <Field x={644} y={18} w={160} label="Language" select>
              English
            </Field>
            <Field x={822} y={18} w={144} label="Width" select>
              {mob ? '390 px' : 'Fit'}
            </Field>
            <div className="badge" style={pos(23, 120)}>
              Local only
            </div>
            <span className="tiny" style={pos(148, 124)}>
              {t >= 24.15 ? 1 : 0} added
            </span>
            <Btn x={460} y={111} w={175}>
              {orig ? 'Show draft' : 'Show original'}
            </Btn>
            <div style={{ ...pos(665, 123), fontSize: 17, color: blue }}>
              Undo last
            </div>
            <div style={{ ...pos(790, 123), fontSize: 17, color: '#c1223b' }}>
              Remove snapshot
            </div>
            <div
              style={{
                ...pos(23, 173, 945, 520),
                padding: 11,
                background: '#e5eaf5',
                borderRadius: 13,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: mix(923, 390, mob),
                  margin: 'auto',
                  height: 497,
                  background: 'white',
                  borderRadius: 13,
                }}
              >
                <Stack p={p} mobile={mob > 0.82} indicator={drag && x < 1050} />
              </div>
            </div>
            {t >= 32.55 && t < 33.45 && (
              <div
                className="panel"
                style={{
                  ...pos(822, 94, 144),
                  padding: 5,
                  boxShadow: '0 12px 24px #11235926',
                }}
              >
                {['Fit', '390 px', '768 px', '1440 px'].map((n, i) => (
                  <div
                    key={n}
                    style={{
                      padding: '7px 12px',
                      background: i === 1 ? '#e5ecff' : 'white',
                    }}
                  >
                    {n}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      <div className="aside" style={pos(1126, 0, 315, 850)}>
        <b style={{ ...pos(23, 25), fontSize: 22 }}>Components</b>
        <div className="tiny" style={pos(23, 76, 276)}>
          Drag to a position on the page or click to append. Changes stay in
          this project.
        </div>
        <div
          className="field"
          style={{ ...pos(22, 173, 270), color: '#7483a2' }}
        >
          Find components
        </div>
        {['Field trip', 'alert', 'episode-teaser'].map((n, i) => (
          <div
            key={n}
            style={{
              ...pos(22, 244 + i * 92, 270, 78),
              background: i === 0 && t > 21 && t < 24.25 ? '#ebefff' : 'white',
              border: '1px solid #d6dfee',
              borderRadius: 11,
              padding: '13px 16px',
              display: 'flex',
              gap: 14,
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: 26, color: blue }}>⊞</span>
            <div style={{ flex: 1 }}>
              <b style={{ fontSize: 17 }}>{n}</b>
              <div className="tiny">{i ? 'Summit' : 'Draft'}</div>
            </div>
            <span style={{ color: blue }}>＋</span>
          </div>
        ))}
        {t >= 24.15 && (
          <>
            <b style={pos(22, 556)}>On this page</b>
            <b style={{ ...pos(22, 612), fontSize: 17 }}>Field trip</b>
            <div style={{ ...pos(22, 653), color: blue, fontSize: 16 }}>
              Earlier　 Later　 Remove
            </div>
          </>
        )}
      </div>
      {drag && (
        <div
          style={{
            ...pos(x - 155, y - 77, 262, 67),
            transform: 'rotate(-4deg)',
            opacity: ease(t, 21.7, 22) * (1 - ease(t, 24, 24.15)),
            padding: '16px 22px',
            background: blue,
            color: 'white',
            boxShadow: '0 15px 34px #11298c66',
            borderRadius: 15,
            fontSize: 23,
            fontWeight: 600,
          }}
        >
          ⠿　 Field trip
        </div>
      )}
      {t < 19.55 && <Popup t={t} />}
    </>
  )
}
const moves = [
  [3.5, 882, 478],
  [6.45, 767, 526],
  [7.47, 240, 750],
  [7.76, 240, 750],
  [8.58, 729, 633],
  [9.55, 729, 633],
  [10.08, 245, 116],
  [10.48, 245, 116],
  [11, 477, 620],
  [12, 477, 620],
  [12.68, 942, 624],
  [13.55, 942, 624],
  [14.25, 762, 360],
  [15.33, 810, 58],
  [15.6, 810, 58],
  [16.3, 932, 440],
  [17.29, 499, 408],
  [17.5, 499, 408],
  [17.9, 565, 510],
  [18.75, 565, 510],
  [19.45, 558, 586],
  [19.8, 558, 586],
  [21.49, 1263, 282],
  [21.8, 1263, 282],
  [22.9, 883, 409],
  [23.9, 594, 425],
  [24.38, 594, 450],
  [25.35, 948, 539],
  [26.04, 948, 539],
  [27.34, 651, 241],
  [28.4, 651, 241],
  [29.8, 667, 241],
  [30.44, 667, 241],
  [31.22, 766, 306],
  [32.4, 1051, 184],
  [32.66, 1051, 184],
  [33.32, 999, 262],
  [33.61, 999, 262],
  [34.45, 862, 414],
  [35.65, 862, 414],
  [36.79, 35, 234],
  [36.89, 35, 234],
  [37.55, 1040, 404],
  [37.71, 1040, 404],
  [38.15, 996, 56],
  [38.46, 996, 56],
  [39.3, 946, 473],
  [40.6, 951, 584],
  [41.9, 951, 584],
]
function Pointer({ x, y, t }) {
  const elapsed = t - Math.max(0, ...clicks.filter((c) => c <= t)),
    r = 8 + 40 * ease(elapsed, 0, 0.5)
  return (
    <div
      style={{ ...pos(x, y), pointerEvents: 'none', opacity: ease(t, 4, 4.5) }}
    >
      <div
        style={{
          ...pos(-r, -r, 2 * r, 2 * r),
          borderRadius: 99,
          border: '3px solid #235afa',
          background: '#3164f633',
          opacity: 1 - ease(elapsed, 0, 0.5),
        }}
      />
      <svg
        width="42"
        height="50"
        viewBox="0 0 42 50"
        style={{
          ...pos(-5, -5),
          transformOrigin: '5px 5px',
          filter: 'drop-shadow(1px 3px 3px #17214355)',
          transform: 'scale(' + (0.82 + 0.18 * ease(elapsed, 0, 0.18)) + ')',
        }}
      >
        <path
          d="M5 5L36 26 23 28 30 42 22 46 15 31 5 41Z"
          fill="#101a39"
          stroke="white"
          strokeLinejoin="round"
          strokeWidth="2.6"
        />
      </svg>
    </div>
  )
}
const shots = [
  [3.5, 1.0, 720, 425],
  [4.7, 1.48, 610, 533],
  [6.55, 1.48, 610, 533],
  [7.43, 1.3, 655, 523],
  [7.68, 1.3, 655, 523],
  [8.47, 1.14, 720, 373],
  [9.6, 1.14, 720, 373],
  [10.17, 1.12, 692, 396],
  [10.7, 1.15, 720, 370],
  [13.2, 1.15, 720, 370],
  [13.85, 1.72, 601, 407],
  [14.53, 1.72, 601, 407],
  [15.25, 1.14, 700, 373],
  [15.52, 1.14, 700, 373],
  [16.25, 1.36, 720, 425],
  [19.6, 1.36, 720, 425],
  [20.44, 1, 720, 425],
  [22.4, 1, 720, 425],
  [24.08, 1.22, 680, 460],
  [25.2, 1.62, 598, 541],
  [26.12, 1.62, 598, 541],
  [27.26, 1.37, 595, 499],
  [31.25, 1.37, 595, 499],
  [32.2, 1.13, 696, 435],
  [33.45, 1.13, 696, 435],
  [34.6, 1.56, 600, 533],
  [35.66, 1.56, 600, 533],
  [36.65, 1, 720, 425],
  [36.95, 1, 720, 425],
  [38, 1.14, 720, 373],
  [38.33, 1.18, 722, 364],
  [39.16, 1.62, 720, 425],
  [40.75, 1.62, 720, 425],
  [41.42, 1, 720, 425],
]
const chapters = [
  [3.5, 'Draft', 'Start with a brief in your Drupal theme.'],
  [7.67, 'Draft', 'Give the field trip a title.'],
  [10.25, 'Theme', 'Apply the theme’s alpine-trip class.'],
  [13.52, 'Theme', 'Summit supplies the photo and fonts.'],
  [15.5, 'Page preview', 'Find the page on your development site.'],
  [19.55, 'Page preview', 'Here’s our local copy of Field Notes.'],
  [21.7, 'Placement', 'Drop the trip between episodes.'],
  [24.74, 'Placement', 'Check the spacing around the card.'],
  [27.6, 'Compare', 'Check the original.'],
  [30.1, 'Compare', 'Bring the draft back.'],
  [32.52, 'Mobile', 'Does the card still fit at 390 px?'],
  [36.78, 'Export', 'Export a new component folder.'],
  [39.24, 'Export', 'Existing components stay untouched.'],
]
function Studio({ t }) {
  const [x, y] = track(t, moves),
    [z, cx, cy] = track(t, shots)
  const [when, chapter, line] =
    chapters.filter((c) => c[0] <= t).at(-1) || chapters[0]
  const a = ease(t, when, when + 0.23)
  const pages = t >= 15.5 && t < 36.85
  return (
    <AbsoluteFill
      style={{
        opacity: ease(t, 3.45, 3.83) * (1 - ease(t, 41.65, 42.08)),
        transform: 'translateY(' + (1 - ease(t, 3.45, 4)) * 50 + 'px)',
      }}
    >
      <div
        style={{
          ...pos(93, 63),
          display: 'flex',
          alignItems: 'center',
          gap: 18,
        }}
      >
        <Logo s={60} />
        <b style={{ fontSize: 35, letterSpacing: -1 }}>CanvasDeck</b>
      </div>
      <div
        style={{
          ...pos(443, 58, 1200),
          fontSize: 43,
          letterSpacing: -1.3,
          fontWeight: 600,
          opacity: a,
          transform: 'translateY(' + (1 - a) * 12 + 'px)',
        }}
      >
        {line}
      </div>
      <div
        style={{
          ...pos(94, 184, 1732, 850),
          overflow: 'hidden',
          borderRadius: 22,
        }}
      >
        <div
          className="ui"
          style={{
            transform:
              'translate(' +
              (866 - z * cx) +
              'px,' +
              (425 - z * cy) +
              'px) scale(' +
              z +
              ')',
          }}
        >
          <Rail pages={pages} />
          {t < 7.65 ? (
            <Brief t={t} />
          ) : pages ? (
            <Pages t={t} x={x} y={y} />
          ) : t >= 36.85 && t < 37.69 ? (
            <Library />
          ) : (
            <Editor t={t} />
          )}
          {t >= 38.25 && t < 40.7 && <Popup t={t} exporting />}
          {t >= 40.7 && (
            <div
              style={{
                ...pos(357, 742),
                borderRadius: 12,
                background: '#152040',
                padding: '19px 27px',
                color: '#fff',
                fontSize: 21,
              }}
            >
              Created web/themes/custom/summit/components/field-trip
            </div>
          )}
          <Pointer t={t} x={x} y={y} />
        </div>
      </div>
      <div
        style={{
          ...pos(1608, 74),
          textAlign: 'right',
          width: 210,
          color: mint,
          fontWeight: 600,
          fontSize: 20,
          letterSpacing: 2,
          textTransform: 'uppercase',
        }}
      >
        {chapter}
      </div>
      <div style={{ ...pos(94, 157, 1732, 3), background: '#ffffff20' }}>
        <div
          style={{ height: 3, width: (t / 42) * 100 + '%', background: mint }}
        />
      </div>
    </AbsoluteFill>
  )
}
function Bookend({ t, end }) {
  const a = end ? t - 41.86 : t,
    p = ease(a, 0, 0.68),
    rise = ease(a, 0.24, 0.95)
  return (
    <AbsoluteFill
      style={{
        opacity: end ? ease(a, 0, 0.38) : 1 - ease(t, 3.17, 3.55),
        transform: 'translateY(' + (1 - p) * 25 + 'px)',
      }}
    >
      <div
        style={{
          ...pos(142, 184),
          display: 'flex',
          gap: 22,
          alignItems: 'center',
          fontWeight: 700,
          fontSize: 49,
          letterSpacing: -2,
        }}
      >
        <Logo s={80} />
        CanvasDeck
      </div>
      <div
        style={{
          ...pos(136, 364, 855),
          fontSize: 92,
          lineHeight: 1.09,
          fontWeight: 700,
          letterSpacing: -4,
          opacity: rise,
        }}
      >
        {end ? 'New component.' : 'A new card.'}
        <br />
        <span style={{ color: mint }}>
          {end ? 'Original intact.' : 'A real page.'}
        </span>
      </div>
      <div
        style={{
          ...pos(143, 682, 780),
          whiteSpace: 'pre-line',
          lineHeight: 1.44,
          fontSize: 34,
          color: '#f5f8ee',
          opacity: ease(a, 0.58, 1.21),
        }}
      >
        {end
          ? 'Drupal component studio for Windows'
          : 'Preview a Drupal component in context' +
            String.fromCharCode(10) +
            'before you export it.'}
      </div>
      <div
        style={{
          ...pos(949, 255, 861),
          transform:
            'perspective(2200px) rotateY(-9deg) rotateZ(' +
            (end ? 3 : -3) +
            'deg) translateY(' +
            (1 - p) * 60 +
            'px)',
          opacity: p,
        }}
      >
        <div
          style={{
            padding: 20,
            background: '#fffcf5',
            borderRadius: 35,
            border: '1px solid #ffffff6b',
            boxShadow: '0 50px 110px #02062388',
          }}
        >
          <Stack
            p={end ? 1 : ease(a, 1.09, 1.8)}
            ghost={!end ? ease(a, 1.64, 1.93) : 1}
          />
        </div>
        {!end && (
          <div
            style={{
              ...pos(20, 166, 670),
              transform:
                'translate(' +
                (1 - ease(a, 0.65, 1.92)) * 280 +
                'px,' +
                (1 - ease(a, 0.65, 1.92)) * -98 +
                'px) rotate(' +
                (1 - ease(a, 0.65, 1.92)) * 10 +
                'deg)',
              opacity: ease(a, 0.36, 0.73) * (1 - ease(a, 1.61, 1.92)),
              boxShadow: '0 15px 50px #02082366',
              borderRadius: 16,
            }}
          >
            <Trip />
          </div>
        )}
      </div>
    </AbsoluteFill>
  )
}
function Film() {
  const frame = useCurrentFrame(),
    t = frame / fps
  useLayoutEffect(() => {
    window.ready = frame
  }, [frame])
  return (
    <AbsoluteFill className="film">
      <style>{styles}</style>
      <style>{css}</style>
      <AbsoluteFill
        style={{
          backgroundImage:
            'radial-gradient(#93b4ff33 1.3px, transparent 1.3px)',
          backgroundSize: '27px 27px',
          maskImage: 'linear-gradient(115deg,transparent 8%,black 100%)',
        }}
      />
      {(t < 3.56 || t > 41.86) && (
        <AbsoluteFill
          style={{
            backgroundImage:
              'linear-gradient(90deg,rgba(4,23,27,.93),rgba(4,23,27,.63) 43%,rgba(5,24,26,.14)),url(' +
              (t < 4 ? dawn : stars) +
              ')',
            backgroundSize: 'cover',
            backgroundPosition: 'center 54%',
            transform: 'scale(' + (1.08 - (t < 4 ? t : t - 42) * 0.018) + ')',
            opacity: t < 4 ? 1 - ease(t, 3.1, 3.56) : ease(t, 41.86, 42.28),
          }}
        />
      )}
      {t < 3.56 && <Bookend t={t} />}
      {t > 3.45 && t < 42.1 && <Studio t={t} />}
      {t > 41.86 && <Bookend t={t} end />}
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
      compositionWidth={1920}
      compositionHeight={1080}
      style={{ width: 1920, height: 1080 }}
    />
  )
}
createRoot(document.getElementById('root')).render(<Root />)
