import { at, box, clamp, dot, line, mix, part, pointer, shadow, words } from './draw'
import { painted } from './painted'

/** A film for a new product: large words, the product itself, then its sign. Every cut is on the beat. */
export const LaunchCover = painted((c, t) => {
  const s = t % 8
  c.save()
  c.beginPath()
  c.roundRect(20, 12, 280, 131, 6)
  c.clip()
  const second = part(s, 2.2, 2.45),
    third = part(s, 5.4, 5.65)
  c.fillStyle = '#f4efe4'
  c.fillRect(20, 12, 280, 131)
  // Words that push each other up
  if (s < 2.5) {
    for (const [i, w, color] of [
      [0, 178, '#16181d'],
      [1, 122, '#ff5a36'],
      [2, 152, '#16181d'],
    ] as const) {
      const on = part(s, 0.1 + i * 0.32, 0.5 + i * 0.32)
      c.save()
      c.beginPath()
      c.rect(40, 34 + i * 31, 240, 25)
      c.clip()
      box(c, 44, 36 + i * 31 + (1 - on) * 27, w, 21, 4, color)
      c.restore()
    }
    dot(c, 246, 98, 21 * part(s, 1.1, 1.5), '#ff5a36')
  }
  // The product
  if (second > 0 && s < 5.8) {
    c.fillStyle = '#ff5a36'
    c.fillRect(20, 143 - second * 131, 280, 131)
    const come = part(s, 2.3, 3),
      near = part(s, 4.1, 4.9)
    c.save()
    c.translate(160 - near * 34, 84 + (1 - come) * 110 + near * 12)
    c.transform(1, -0.1 * (1 - near), 0.16 * (1 - near), 1, 0, 0)
    c.scale(1 + near * 0.6, 1 + near * 0.6)
    shadow(c, () => box(c, -84, -46, 168, 96, 7, '#fff'), 20, 12, '#00000066')
    box(c, -84, -46, 38, 96, 7, '#1c1f27')
    for (let i = 0; i < 4; i++) box(c, -77, -34 + i * 11, 22, 4, 2, i === 1 ? '#ff5a36' : '#ffffff44')
    box(c, -36, -36, 58, 7, 3, '#1c1f27')
    for (let i = 0; i < 3; i++) {
      const on = part(s, 2.9 + i * 0.16, 3.25 + i * 0.16)
      at(
        c,
        -18 + i * 38,
        -8,
        () => box(c, -17, -12, 34, 24, 4, ['#ffd9cc', '#ffe9b8', '#cfe6ff'][i]!),
        0,
        on,
      )
    }
    words(c, -36, 13, [108, 92, 100], '#d9d5cb', 8, 3.6)
    const press = part(s, 4.7, 4.8) - part(s, 4.85, 5)
    at(c, 60, 40, () => box(c, -17, -5.5, 34, 11, 5.5, '#ff5a36'), 0, 1 - press * 0.1)
    c.restore()
    const go = part(s, 3.9, 4.65)
    pointer(c, mix(292, 226, go), mix(150, 159 - 12, go), press)
  }
  if (third > 0) {
    dot(c, 160, 78, third * 190, '#16181d')
    const on = part(s, 5.75, 6.15)
    at(
      c,
      160,
      70,
      () => {
        box(c, -21, -21, 42, 42, 12, '#ff5a36')
        dot(c, 0, 0, 9, '#fff')
        box(c, -9, -9, 9, 9, 0, '#fff')
      },
      (1 - on) * -1.2,
      on,
    )
    c.globalAlpha = part(s, 6.2, 6.5)
    box(c, 122, 104, 76, 7, 3.5, '#f4efe4')
    c.globalAlpha = 1
    const burst = clamp((s - 5.8) / 0.7)
    if (burst < 1) for (let i = 0; i < 12; i++) at(c, 160, 70, () => box(c, 26 + burst * 26, -1.2, 10 * (1 - burst), 2.4, 1.2, '#ffd9cc'), (i / 12) * Math.PI * 2) // prettier-ignore
  }
  c.restore()
  // The beats and where the film is
  for (let i = 0; i < 40; i++) {
    const beat = i % 5 === 0,
      h = beat ? 13 : 4 + ((i * 37) % 6)
    box(
      c,
      22 + i * 7,
      161 - h / 2,
      3.4,
      h,
      1.7,
      i / 40 < s / 8 ? '#ff8a6b' : beat ? '#ffffff66' : '#ffffff33',
    )
  }
  line(c, [[21 + (s / 8) * 279, 150], [21 + (s / 8) * 279, 172]], 1.6, '#fff') // prettier-ignore
}, 3.75)
