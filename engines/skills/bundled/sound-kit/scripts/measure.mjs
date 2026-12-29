/*
 * What a sound looks like in numbers. Nobody listens while an agent works, so these numbers and
 * the picture made from them take the place of ears.
 */
import { db, fft, loudness, peaks, rate } from './dsp.mjs'

const hann = (n) =>
  Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))
/** Mean power for each frequency step of `rate / n`, over the whole sound. */
export function spectrum(sound, n = 8192) {
  const win = hann(n),
    out = new Float64Array(n / 2),
    re = new Float64Array(n),
    im = new Float64Array(n),
    [l, r = l] = sound,
    hop = Math.max(n / 2, Math.floor(l.length / 700))
  for (let at = 0; at === 0 || at + n <= l.length; at += hop) {
    for (let i = 0; i < n; i++) {
      re[i] = (l[at + i] ?? 0) * win[i]
      im[i] = (r[at + i] ?? 0) * win[i]
    }
    fft(re, im)
    for (let k = 1; k < n / 2; k++) out[k] += re[k] ** 2 + im[k] ** 2 + re[n - k] ** 2 + im[n - k] ** 2
  }
  return out
}
export const octaves = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
/** Level of each octave in dB. */
export function bands(sound) {
  const p = spectrum(sound),
    step = rate / 2 / p.length
  return octaves.map((hz) => {
    let sum = 0
    for (
      let k = Math.max(1, Math.ceil(hz / 1.4142 / step));
      k < Math.min(p.length, (hz * 1.4142) / step);
      k++
    )
      sum += p[k]
    return 10 * Math.log10(sum + 1e-12)
  })
}
/**
 * How finished music is spread over the octaves, next to the octave around 1 kHz. Averages of
 * hundreds of hits fall by about 5 dB for each octave from 100 Hz to 4 kHz and faster above
 * (Pestana et al., AES 135, 2013). An octave holds twice the width of the one below, so its level
 * falls by 2 dB.
 */
export const target = { neutral: [-6, 5, 6, 4, 2, 0, -2, -4, -8, -16] }
const tilted = (list) => target.neutral.map((x, i) => x + list[i])
target.warm = tilted([0, 1, 1, 1, 0, 0, -1, -3, -5, -8])
target.dark = tilted([0, 1, 1, 1, 0.5, 0, -2.5, -6, -10, -16])
target.bright = tilted([-1, -1, -1, -1, 0, 0, 1, 2, 3, 3])
target.airy = tilted([-8, -6, -2, 0, 0, 0, 0, 0, 1, 2])
// Orchestra, piano, guitar: less deep bass and a softer top than a produced song. An estimate.
target.acoustic = tilted([-4, -6, -3, 0, 1, 0, 0, -1, -7, -10])
/** The difference to a target, with the middle octaves as the common level. */
export function balance(sound, tone = 'neutral') {
  const goal = target[tone],
    diff = bands(sound).map((x, i) => x - goal[i]),
    mid = [3, 4, 5, 6, 7].map((i) => diff[i]).sort((a, b) => a - b)[2]
  return diff.map((x) => x - mid)
}
/** The middle of the spectrum in Hz: how bright a sound is. */
export function centre(sound) {
  const p = spectrum(sound, 4096)
  let a = 0,
    b = 0
  p.forEach((x, k) => {
    a += Math.sqrt(x) * k
    b += Math.sqrt(x)
  })
  return ((a / Math.max(1e-12, b)) * rate) / 4096
}
/** A picture of the spectrum over time: bytes, `rows` from low to high on a scale for the ear. */
export function spectrogram(sound, columns, rows, low = 40, high = 18000) {
  const n = sound[0].length < rate * 3 ? 2048 : 4096,
    win = hann(n),
    out = new Uint8Array(columns * rows),
    re = new Float64Array(n),
    im = new Float64Array(n),
    [l, r = l] = sound,
    edge = Array.from({ length: rows + 1 }, (_, i) => (low * (high / low) ** (i / rows) * n) / rate),
    power = new Float32Array(columns * rows)
  let top = -200
  for (let c = 0; c < columns; c++) {
    const at = Math.round(((c + 0.5) / columns) * l.length - n / 2)
    for (let i = 0; i < n; i++) {
      const k = at + i
      re[i] = k >= 0 && k < l.length ? (l[k] + r[k]) * 0.5 * win[i] : 0
      im[i] = 0
    }
    fft(re, im)
    for (let y = 0; y < rows; y++) {
      const a = Math.floor(edge[y]),
        b = Math.max(a + 1, Math.ceil(edge[y + 1]))
      let most = 0
      for (let k = a; k < b; k++) most = Math.max(most, re[k] ** 2 + im[k] ** 2)
      // High tones are weaker by nature. A lift of 3 dB per octave makes them visible.
      const v = 10 * Math.log10(most + 1e-14) + 3 * Math.log2(edge[y] / edge[0])
      power[c * rows + y] = v
      if (v > top) top = v
    }
  }
  for (let i = 0; i < power.length; i++)
    out[i] = Math.max(0, Math.min(255, 255 * (1 + (power[i] - top) / 78)))
  return out
}
/** Lowest and highest value in each of `count` columns, as numbers from -1 to 1. */
export function outline(sound, count) {
  const [l, r = l] = sound,
    out = []
  for (let c = 0; c < count; c++) {
    let low = 1,
      high = -1
    const a = Math.floor((c / count) * l.length),
      b = Math.max(a + 1, Math.floor(((c + 1) / count) * l.length))
    for (let i = a; i < b; i++) {
      const v = (l[i] + r[i]) / 2
      if (v < low) low = v
      if (v > high) high = v
    }
    out.push([Math.round(low * 1000) / 1000, Math.round(high * 1000) / 1000])
  }
  return out
}
/** Level in dB for every 10 ms. */
export function levels(sound, step = 0.01) {
  const n = Math.round(rate * step),
    [l, r = l] = sound,
    out = []
  for (let at = 0; at < l.length; at += n) {
    let sum = 0
    const end = Math.min(l.length, at + n)
    for (let i = at; i < end; i++) sum += l[i] * l[i] + r[i] * r[i]
    out.push(10 * Math.log10(sum / 2 / (end - at) + 1e-12))
  }
  return out
}
const share = (p, from, to) => {
  const step = rate / 2 / p.length
  let sum = 0
  for (let k = Math.max(1, Math.floor(from / step)); k < Math.min(p.length, to / step); k++) sum += p[k]
  return sum
}
/** How much stands out between 2 and 5 kHz, where ears are most sensitive. In dB over its neighbours. */
export function harsh(sound) {
  const p = spectrum(sound, 4096)
  return (
    10 *
    Math.log10((share(p, 2000, 5000) + 1e-12) / (share(p, 500, 2000) + share(p, 5000, 12000) + 1e-12))
  )
}
/**
 * The place where a loop starts again: the jump from the last value to the first, next to the
 * steps around it, and how different the sound is before and after.
 */
export function seam(sound) {
  let jump = 0
  for (const x of sound) {
    const n = x.length,
      step = Math.abs(x[0] - x[n - 1])
    let usual = 1e-4
    for (let i = 1; i < 480; i++)
      usual = Math.max(usual, Math.abs(x[i] - x[i - 1]), Math.abs(x[n - i] - x[n - i - 1]))
    jump = Math.max(jump, step / usual)
  }
  const n = Math.min(4096, sound[0].length >> 1),
    a = bands(sound.map((x) => x.subarray(x.length - n))),
    b = bands(sound.map((x) => x.subarray(0, n))),
    top = Math.max(...a, ...b),
    heard = a.map((x, i) => [x, b[i]]).filter(([x, y]) => Math.max(x, y) > top - 30),
    change = heard.reduce((s, [x, y]) => s + Math.abs(x - y), 0) / heard.length
  return { jump, change }
}
/** Everything that is true for any sound. */
export function facts(sound) {
  const loud = loudness(sound)
  let top = 0,
    sum = 0,
    clipped = 0,
    run = 0,
    count = 0
  for (const x of sound)
    for (let i = 0; i < x.length; i++) {
      const v = Math.abs(x[i])
      if (v > top) top = v
      sum += x[i]
      if (v > 0.9995) run++
      else {
        if (run > 2) clipped += run
        run = 0
      }
      count++
    }
  let same = 0,
    a = 0,
    b = 0
  if (sound[1])
    for (let i = 0; i < sound[0].length; i += 7) {
      same += sound[0][i] * sound[1][i]
      a += sound[0][i] ** 2
      b += sound[1][i] ** 2
    }
  return {
    seconds: sound[0].length / rate,
    peak: db(top),
    truePeak: db(peaks(sound).reduce((m, x) => (x > m ? x : m), 0)),
    dc: sum / count,
    clipped,
    loudness: loud.whole,
    range: loud.range,
    loudest: loud.loudest,
    short: loud.short,
    momentary: loud.momentary,
    /** 1 is mono, 0 is wide, below 0 parts disappear on one speaker. */
    alike: sound[1] ? same / Math.sqrt(a * b + 1e-12) : 1,
    centre: centre(sound),
    harsh: harsh(sound),
  }
}
