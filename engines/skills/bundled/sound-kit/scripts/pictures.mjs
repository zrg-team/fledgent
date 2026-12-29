/*
 * One picture for each kind of work: waveform, spectrum over time, loudness, and for music the
 * notes. Agents can not hear, so this is what they judge. The drawing runs in the page.
 */
import { text64 } from './browser.mjs'
import { rate } from './dsp.mjs'
import { balance, levels, octaves, outline, spectrogram } from './measure.mjs'

/** Everything that the drawings share. It becomes text and runs in the browser. */
const tools = String((width, height) => {
  const canvas = new OffscreenCanvas(width, height),
    c = canvas.getContext('2d'),
    ink = '#e9eef0',
    soft = '#8b989e',
    line = '#2b3439'
  c.fillStyle = '#12171a'
  c.fillRect(0, 0, width, height)
  // From dark blue over violet and orange to white, even for the eye.
  const heat = Array.from({ length: 256 }, (_, i) => {
    const stops = [
        [0, 12, 16, 22],
        [0.25, 44, 26, 92],
        [0.5, 150, 40, 116],
        [0.72, 236, 98, 62],
        [0.88, 252, 190, 92],
        [1, 255, 252, 224],
      ],
      x = i / 255,
      k = stops.findIndex((s) => s[0] >= x) || 1,
      [a, b] = [stops[k - 1], stops[k]],
      u = (x - a[0]) / (b[0] - a[0])
    return [1, 2, 3].map((n) => a[n] + (b[n] - a[n]) * u)
  })
  const text = (
    words,
    x,
    y,
    { size = 14, color = ink, bold = false, right = false, middle = false } = {},
  ) => {
    c.font = (bold ? '650 ' : '400 ') + size + 'px system-ui, sans-serif'
    c.fillStyle = color
    c.textAlign = right ? 'right' : middle ? 'center' : 'left'
    c.fillText(words, x, y)
  }
  const spectrum = (data, columns, rows, x, y, w, h) => {
    const bytes = Uint8Array.from(atob(data), (d) => d.charCodeAt(0)),
      image = new ImageData(columns, rows)
    for (let i = 0; i < columns; i++)
      for (let k = 0; k < rows; k++) {
        const [r, g, b] = heat[bytes[i * rows + k]],
          at = ((rows - 1 - k) * columns + i) * 4
        image.data.set([r, g, b, 255], at)
      }
    const small = new OffscreenCanvas(columns, rows)
    small.getContext('2d').putImageData(image, 0, 0)
    c.imageSmoothingEnabled = true
    c.drawImage(small, x, y, w, h)
  }
  const wave = (points, x, y, w, h, color = '#79e2c1') => {
    c.fillStyle = color
    const step = w / points.length
    points.forEach(([low, high], i) =>
      c.fillRect(
        x + i * step,
        y + h / 2 - (high * h) / 2,
        Math.max(1, step),
        Math.max(1, ((high - low) * h) / 2),
      ),
    )
  }
  const rule = (x1, y1, x2, y2, color = line, dash = []) => {
    c.strokeStyle = color
    c.setLineDash(dash)
    c.beginPath()
    c.moveTo(x1, y1)
    c.lineTo(x2, y2)
    c.stroke()
    c.setLineDash([])
  }
  /** Height of a tone in a spectrum from 40 Hz to 18 kHz. */
  const tone = (hz, y, h) => y + h - (Math.log(hz / 40) / Math.log(450)) * h
  return { canvas, c, ink, soft, line, text, spectrum, wave, rule, tone }
})
const finish = `const blob = await canvas.convertToBlob({ type: 'image/png' })
  return (${text64})(new Uint8Array(await blob.arrayBuffer()))`
const draw = (fn) => `async (d) => {
  const { canvas, c, ink, soft, line, text, spectrum, wave, rule, tone } = (${tools})(d.width, d.height)
  await (${fn})()
  ${finish}
}`
const b64 = (bytes) => Buffer.from(bytes).toString('base64')
const clock = (t) =>
  t >= 60 ? Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0') : t.toFixed(1) + ' s'

// ---------------------------------------------------------------- effects

/** Each effect with all of its takes: the wave above, the spectrum below. */
export async function effectSheet(tab, title, list) {
  const cell = 176,
    columns = 2,
    head = 58,
    row = 172,
    rows = Math.ceil(list.length / columns)
  const data = {
    title,
    width: 40 + columns * (3 * (cell + 8) + 36),
    height: head + rows * row + 16,
    cell,
    columns,
    head,
    row,
    list: list.map((e) => ({
      name: e.name,
      words: e.words,
      bad: e.bad,
      takes: e.takes.slice(0, 3).map((sound) => {
        const n = e.takes.length > 1 ? 88 : 288
        return {
          n,
          wave: outline(sound, n * 2),
          spectrum: b64(spectrogram(sound, n, 48)),
          seconds: sound[0].length / rate,
        }
      }),
    })),
  }
  return tab.run(
    draw(`() => {
      text(d.title, 24, 36, { size: 22, bold: true })
      text('wave above, spectrum 40 Hz to 18 kHz below', d.width - 24, 36, { color: soft, right: true })
      d.list.forEach((e, i) => {
        const x0 = 24 + (i % d.columns) * (3 * (d.cell + 8) + 36), y0 = d.head + Math.floor(i / d.columns) * d.row
        text(e.name, x0, y0 + 14, { size: 16, bold: true })
        c.font = '650 16px system-ui, sans-serif'
        const w = c.measureText(e.name).width
        text(e.words, x0 + w + 12, y0 + 14, { size: 12.5, color: e.bad ? '#ff8f7a' : soft })
        const one = e.takes.length === 1, longest = Math.max(...e.takes.map((t) => t.seconds))
        e.takes.forEach((t, k) => {
          const full = one ? 3 * d.cell + 16 : d.cell, x = x0 + k * (d.cell + 8), y = y0 + 24, width = full * (one ? 1 : t.seconds / longest)
          c.fillStyle = '#1a2125'
          c.fillRect(x, y, full, 56)
          c.fillRect(x, y + 60, full, 68)
          wave(t.wave, x, y, width, 56)
          spectrum(t.spectrum, t.n, 48, x, y + 60, width, 68)
          text(t.seconds.toFixed(2) + ' s', x + full - 5, y + 12, { size: 11, color: soft, right: true })
        })
      })
    }`),
    data,
  )
}

// ---------------------------------------------------------------- music

export const colours = [
  '#ffd166',
  '#ef7d57',
  '#6fc3df',
  '#9ad48f',
  '#c792ea',
  '#f78fb3',
  '#7fd6c2',
  '#d9b38c',
  '#8fa8ff',
  '#c5ced3',
]
export async function musicSheet(
  tab,
  { song, sound, stems, facts, tone, from = 0, to = sound[0].length / rate },
) {
  const part = sound.map((x) => x.subarray(Math.round(from * rate), Math.round(to * rate))),
    n = 1000,
    seconds = to - from
  const pitched = song.tracks.filter((t) => !t.kit && t.role !== 'dust'),
    keys = pitched.flatMap((t) => t.notes.map((x) => x.key))
  const drums = song.tracks
    .filter((t) => t.kit)
    .flatMap((t) => t.notes.map((x) => ({ t: x.t, drum: x.drum, vel: x.vel })))
  const data = {
    width: 1680,
    height: 1120,
    title: song.title,
    words: `${song.key.name}, ${song.bpm} bpm, ${clock(sound[0].length / rate)}${song.loop ? ', loop' : ''}   loudness ${facts.loudness.toFixed(1)} LUFS, range ${facts.range.toFixed(1)} LU, true peak ${facts.truePeak.toFixed(1)} dB, limiter ${facts.pressed.toFixed(1)} dB`,
    from,
    seconds,
    low: Math.min(...keys, 60) - 1,
    high: Math.max(...keys, 72) + 2,
    sections: song.sections.map((s) => ({
      name: s.name,
      from: s.from,
      to: s.to,
      chords: s.chords.map((c) => ({ name: c.name, at: song.seconds(s.start + c.at) })),
    })),
    tracks: song.tracks.map((t, i) => ({
      name: t.name,
      plays: t.kit ? t.kit + ' kit' : t.plays,
      colour: colours[i % 10],
      loud: stems.find((x) => x.name === t.name)?.loudness,
      count: t.notes.length,
      notes: t.kit || t.role === 'dust' ? [] : t.notes.map((x) => [x.t, x.d, x.key, x.vel]),
    })),
    drums,
    wave: outline(part, 1400),
    spectrum: b64(spectrogram(part, n, 110)),
    n,
    loud: facts.short.map((v, i) => [i * 0.1 + 1.5, v]),
    goal: facts.loudness,
    balance: balance(sound, tone),
    octaves,
    tone,
  }
  return tab.run(
    draw(`() => {
      const L = 70, W = 1370, X = (t) => L + ((t - d.from) / d.seconds) * W, seen = (a, b) => b > d.from && a < d.from + d.seconds
      text(d.title, 24, 38, { size: 24, bold: true })
      text(d.words, 24, 62, { size: 14, color: soft })
      // sections and chords
      c.save()
      c.beginPath(); c.rect(L, 70, W, 1050); c.clip()
      for (const [i, s] of d.sections.entries()) {
        if (!seen(s.from, s.to)) continue
        c.fillStyle = i % 2 ? '#1d2529' : '#232c31'
        c.fillRect(X(s.from), 78, X(s.to) - X(s.from), 24)
        text(s.name, Math.max(X(s.from), L) + 6, 95, { size: 13, bold: true })
        let last = -99
        for (const x of s.chords) { const at = X(x.at); if (at - last < 34 || at < L) continue; text(x.name, at + 2, 116, { size: 11, color: soft }); last = at + x.name.length * 4 }
        rule(X(s.from), 78, X(s.from), 1100, '#39444a')
      }
      // notes
      const y0 = 126, h0 = 340, Y = (k) => y0 + h0 - ((k - d.low) / (d.high - d.low)) * h0
      for (let k = Math.ceil(d.low / 12) * 12; k < d.high; k += 12) rule(L, Y(k), L + W, Y(k), '#263035')
      const step = h0 / (d.high - d.low)
      for (const t of d.tracks) for (const [a, l, k, v] of t.notes) {
        if (!seen(a, a + l)) continue
        c.globalAlpha = 0.35 + 0.6 * v
        c.fillStyle = t.colour
        c.fillRect(X(a), Y(k) - step / 2, Math.max(1.5, (l / d.seconds) * W - 0.6), Math.max(2, step - 0.6))
      }
      c.globalAlpha = 1
      const rows = ['kick', 'low', 'snare', 'clap', 'rim', 'mid', 'high', 'hat', 'open', 'ride', 'crash']
      for (const x of d.drums) { if (!seen(x.t, x.t + 0.1)) continue; const k = rows.indexOf(x.drum); c.fillStyle = '#c5ced3'; c.globalAlpha = 0.3 + 0.7 * x.vel; c.fillRect(X(x.t), 516 - (k < 0 ? 11 : k) * 4, 2, 3.4) }
      c.globalAlpha = 1
      wave(d.wave, L, 526, W, 110)
      spectrum(d.spectrum, d.n, 110, L, 646, W, 260)
      for (const hz of [100, 1000, 5000]) rule(L, tone(hz, 646, 260), L + W, tone(hz, 646, 260), '#ffffff30', [3, 5])
      // loudness over time
      const y1 = 918, h1 = 180, top = -4, V = (v) => y1 + ((top - v) / 36) * h1
      for (const v of [-10, -20, -30]) { rule(L, V(v), L + W, V(v)) }
      rule(L, V(d.goal), L + W, V(d.goal), '#79e2c1', [5, 5])
      c.strokeStyle = '#ffd166'; c.lineWidth = 2; c.beginPath()
      for (const [t, v] of d.loud) if (seen(t, t)) c.lineTo(X(t), V(Math.max(-39, v)))
      c.stroke(); c.lineWidth = 1
      c.restore()
      for (let k = Math.ceil(d.low / 12) * 12; k < d.high; k += 12) text('C' + (k / 12 - 1), L - 8, Y(k) + 4, { size: 11, color: soft, right: true })
      text('drums', L - 8, 500, { size: 11, color: soft, right: true })
      text('wave', L - 8, 584, { size: 11, color: soft, right: true })
      for (const [hz, name] of [[100, '100'], [1000, '1 kHz'], [5000, '5 kHz']]) text(name, L - 8, tone(hz, 646, 260) + 4, { size: 11, color: soft, right: true })
      for (const v of [-10, -20, -30]) text(v + ' LUFS', L - 8, V(v) + 4, { size: 11, color: soft, right: true })
      text('loudness of 3 s', L + 8, 934, { size: 12, color: soft })
      // tracks
      const x2 = 1464
      text('Tracks', x2, 95, { size: 14, bold: true })
      d.tracks.forEach((t, i) => {
        const y = 122 + i * 34
        c.fillStyle = t.colour
        c.fillRect(x2, y - 9, 10, 10)
        text(t.name, x2 + 18, y, { size: 13 })
        text(t.plays + ', ' + t.count, x2 + 18, y + 14, { size: 11, color: soft })
        if (t.loud !== undefined) text(t.loud.toFixed(0) + ' LU', 1662, y, { size: 12, color: soft, right: true })
      })
      // balance of the octaves
      const yb = 780, hb = 130, wb = 19
      text('Octaves next to "' + d.tone + '"', x2, 650, { size: 14, bold: true })
      c.fillStyle = '#1f3a34'
      c.fillRect(x2, yb - (5 / 14) * hb / 1.2, 198, (10 / 14) * hb / 1.2)
      d.balance.forEach((v, i) => {
        const h = Math.max(-1.15, Math.min(1.15, v / 14)) * hb / 1.2
        c.fillStyle = Math.abs(v) > 6 && i > 0 && i < 9 ? '#ff8f7a' : '#79e2c1'
        c.fillRect(x2 + i * 20, yb - Math.max(0, h), wb - 4, Math.max(1.5, Math.abs(h)))
        text(d.octaves[i] >= 1000 ? d.octaves[i] / 1000 + 'k' : Math.round(d.octaves[i]), x2 + i * 20 + 7, yb + hb + 8, { size: 9.5, color: soft, middle: true })
      })
      rule(x2, yb, x2 + 198, yb, '#e9eef0')
      text('the green band is 5 dB around', x2, yb + hb + 28, { size: 11, color: soft })
      text('the average of finished music', x2, yb + hb + 42, { size: 11, color: soft })
    }`),
    data,
  )
}

// ---------------------------------------------------------------- speech

export async function speechSheet(tab, { title, words, sound, lines, chapters, facts }) {
  const all = sound[0].length / rate,
    per = Math.max(20, Math.min(60, Math.ceil(all / 8))),
    count = Math.min(8, Math.ceil(all / per)),
    rows = []
  for (let k = 0; k < count; k++) {
    const x = sound.map((s) => s.subarray(k * per * rate, Math.min(s.length, (k + 1) * per * rate))),
      full = x[0].length / rate / per,
      n = Math.max(8, Math.round(900 * full))
    rows.push({
      at: k * per,
      full,
      n,
      wave: outline(x, n * 2),
      spectrum: b64(spectrogram(x, n, 40, 60, 14000)),
    })
  }
  const speed = levels(sound, 0.5)
  const data = {
    width: 1680,
    height: 190 + rows.length * 172,
    title,
    words,
    per,
    rows,
    all,
    shown: count * per < all,
    chapters,
    lines: lines.map((l) => ({ from: l.from, to: l.to, voice: l.voice, text: l.text })),
    voices: [...new Set(lines.map((l) => l.voice))],
    loud: facts.short.map((v, i) => [i * 0.1 + 1.5, v]),
    goal: facts.loudness,
    speed: speed.length,
  }
  return tab.run(
    draw(`() => {
      const L = 60, W = 1596, colours = ['#6fc3df', '#ffb37a', '#9ad48f', '#c792ea']
      text(d.title, 24, 36, { size: 22, bold: true })
      text(d.words, 24, 60, { size: 14, color: soft })
      // the whole text: loudness and chapters
      const V = (v) => 78 + ((-6 - v) / 34) * 66
      c.fillStyle = '#1a2125'
      c.fillRect(L, 74, W, 76)
      rule(L, V(d.goal), L + W, V(d.goal), '#79e2c1', [5, 5])
      c.strokeStyle = '#ffd166'; c.lineWidth = 1.6; c.beginPath()
      for (const [t, v] of d.loud) c.lineTo(L + (t / d.all) * W, V(Math.max(-39, v)))
      c.stroke(); c.lineWidth = 1
      for (const x of d.chapters) { const at = L + (x.at / d.all) * W; rule(at, 74, at, 150, '#c5ced3'); text(x.title.slice(0, 40), at + 5, 88, { size: 11 }) }
      text('LUFS', L - 8, 116, { size: 11, color: soft, right: true })
      d.rows.forEach((r, k) => {
        const y = 166 + k * 172, X = (t) => L + ((t - r.at) / d.per) * W
        c.fillStyle = '#1a2125'
        c.fillRect(L, y + 22, W, 60)
        wave(r.wave, L, y + 22, W * r.full, 60)
        spectrum(r.spectrum, r.n, 40, L, y + 86, W * r.full, 66)
        text(Math.floor(r.at / 60) + ':' + String(Math.round(r.at % 60)).padStart(2, '0'), L - 8, y + 56, { size: 12, color: soft, right: true })
        c.save(); c.beginPath(); c.rect(L, y, W, 160); c.clip()
        for (const l of d.lines) {
          if (l.to < r.at || l.from > r.at + d.per) continue
          const a = X(l.from), b = X(l.to), colour = colours[d.voices.indexOf(l.voice) % 4]
          c.fillStyle = colour
          c.fillRect(a, y + 16, b - a, 3)
          c.save(); c.beginPath(); c.rect(a, y, b - a, 18); c.clip()
          text(l.text, Math.max(a, L) + 2, y + 12, { size: 11.5, color: colour })
          c.restore()
        }
        c.restore()
      })
      if (d.shown) text('Only the start is shown in detail.', L, d.height - 8, { size: 12, color: soft })
    }`),
    data,
  )
}
