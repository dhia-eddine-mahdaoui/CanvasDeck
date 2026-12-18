// An original score. 96 BPM.
import { seconds, clicks } from './timing.mjs'
export function score() {
  const sr = 48000,
    N = seconds * sr,
    left = new Float32Array(N),
    right = new Float32Array(N)
  const tau = 2 * Math.PI,
    sin = Math.sin,
    exp = Math.exp,
    beat = 60 / 96
  let seed = 581
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  function sound(start, len, pan, sample) {
    const base = Math.round(sr * start),
      l = Math.sqrt(0.5 - pan / 2),
      r = Math.sqrt(0.5 + pan / 2)
    for (let n = 0; n < len * sr && base + n < N; n++) {
      const t = n / sr,
        a = sample(t) * Math.min(1, (len - t) * 90)
      left[base + n] += a * l
      right[base + n] += a * r
    }
  }
  function note(start, key, gain, pan, decay, soft = false) {
    const w = tau * 440 * 2 ** ((key - 69) / 12)
    sound(start, decay * 4, pan, (t) => {
      const ph = w * t
      const tone =
        sin(ph + 0.56 * sin(2.002 * ph) * exp(-8 * t)) +
        0.25 * sin(ph * 1.0025) +
        0.085 * sin(3.004 * ph) * exp(-4 * t)
      return gain * (1 - exp(-(soft ? 13 : 200) * t)) * exp(-t / decay) * tone
    })
  }
  // Electric piano, bass and a short answering melody.
  const chords = [
    [38, 54, 57, 61, 64],
    [33, 52, 56, 59, 61],
    [40, 52, 56, 59, 66],
    [35, 54, 57, 61, 62],
  ]
  const motif = [
    [76, 73, 69, 71],
    [73, 76, 71, 68],
    [71, 66, 68, 76],
    [73, 69, 66, 62],
  ]
  const bars = seconds / (4 * beat)
  for (let bar = 0; bar < bars; bar++) {
    const at = bar * 4 * beat,
      k = bar === bars - 1 ? 1 : bar % 4,
      [bass, ...keys] = chords[k]
    const g = bar === bars - 1 ? 0.67 : 1
    keys.forEach((n, i) =>
      note(at + 0.021 * i, n, 0.057 * g, (i - 1.5) * 0.34, 0.96, true),
    )
    note(at, bass, 0.132 * g, 0, 0.72, true)
    if (bar > 0 && bar < bars - 1)
      note(at + beat * 2.52, bass + 12, 0.067, 0, 0.33)
    const rhythm = bar % 2 ? [0.5, 1.52, 2.5, 3.53] : [0.02, 1, 1.75, 3]
    rhythm.forEach((b, i) => {
      if (
        (bar === bars - 1 && i > 0) ||
        (bar > 1 && bar < 8 && i === 2) ||
        (bar === 11 && i > 1)
      )
        return
      const n = bar === bars - 1 ? 81 : motif[k][i]
      note(at + b * beat, n, (i === 0 ? 0.078 : 0.055) * g, 0.17, 0.36)
      note(at + (b + 0.75) * beat, n, 0.013 * g, -0.56, 0.39)
    })
    if (bar < 2 || bar === 11 || bar >= bars - 1) continue
    for (const b of [0, 2.5]) {
      sound(
        at + b * beat,
        0.42,
        0,
        (t) =>
          0.135 *
          sin(tau * (51 * t + 1.42 * (1 - exp(-39 * t)))) *
          exp(-13 * t) *
          (1 - exp(-600 * t)),
      )
    }
    for (const b of [1, 3]) {
      sound(
        at + b * beat,
        0.13,
        -0.19,
        (t) =>
          0.034 *
          (sin(tau * 363 * t) + 0.47 * sin(tau * 587 * t) + noise()) *
          exp(-36 * t),
      )
    }
    for (let i = 0; i < 8; i++) {
      let last = 0
      sound(at + (i * 0.5 + (i % 2 ? 0.027 : 0)) * beat, 0.085, 0.36, (t) => {
        const n = noise(),
          diff = n - last
        last = n
        return (i % 2 ? 0.016 : 0.006) * diff * exp(-57 * t)
      })
    }
  }
  // Short room reflections on the music, then dry UI sounds.
  for (let i = N - 1; i >= 0; i--) {
    for (const [lag, g] of [
      [0.039, 0.082],
      [0.063, 0.061],
      [0.09, 0.05],
      [0.133, 0.04],
      [0.184, 0.033],
    ]) {
      const j = i - Math.round(lag * sr)
      if (j >= 0) {
        left[i] += g * right[j]
        right[i] += g * left[j]
      }
    }
  }
  function tick(at, g, pan = 0) {
    sound(
      at,
      0.08,
      pan,
      (t) =>
        g *
        (sin(tau * 930 * t) + 0.42 * sin(tau * 1430 * t) + noise() * 0.5) *
        exp(-102 * t) *
        (1 - exp(-1700 * t)),
    )
    sound(
      at + 0.019,
      0.065,
      pan,
      (t) => g * 0.46 * sin(tau * 582 * t) * exp(-89 * t),
    )
  }
  clicks.forEach((t) => tick(t, 0.14))
  for (const [t, n] of [
    [5.93, 19],
    [12.8, 9],
    [13.91, 9],
    [15.07, 7],
  ])
    for (let i = 0; i < n; i++)
      tick(
        t + 0.126 * i + noise() * 0.017,
        0.024 + noise() * 0.009,
        noise() * 0.4,
      )
  for (const t of [1.78, 9.81, 17.52, 29.43, 34.36]) {
    note(t, 81, 0.089, -0.09, 0.135)
    note(t + 0.094, 88, 0.062, 0.18, 0.195)
  }
  for (const [at, len] of [
    [3.17, 0.7],
    [15.34, 0.48],
    [27.5, 1.23],
    [33.4, 0.8],
    [41.7, 0.75],
  ]) {
    let low = 0
    sound(at, len, 0.12, (t) => {
      low = 0.944 * low + 0.056 * noise()
      return low * 0.093 * sin((Math.PI * t) / len) ** 2
    })
  }
  const wav = Buffer.alloc(44 + N * 4)
  wav.write('RIFF')
  wav.writeUInt32LE(36 + N * 4, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(2, 22)
  wav.writeUInt32LE(sr, 24)
  wav.writeUInt32LE(4 * sr, 28)
  wav.writeUInt16LE(4, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(4 * N, 40)
  for (let i = 0; i < N; i++) {
    const env = Math.min(1, i / (sr * 0.04), (N - i) / (sr * 1.22))
    for (const [ch, buf] of [left, right].entries())
      wav.writeInt16LE(
        Math.round(Math.tanh(1.57 * buf[i]) * env * 32760),
        44 + 4 * i + ch * 2,
      )
  }
  return wav
}
