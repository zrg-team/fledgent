import { at, box, digits, dot, line, words, type Ctx } from './draw'
import { art, light, oval, shade, spark } from './gameArt'
import { scene } from './studio'

function lantern(c: Ctx, x: number, y: number, t: number) {
  at(
    c,
    x,
    y,
    () => {
      line(
        c,
        [
          [0, -32],
          [0, 20],
        ],
        2,
        '#312029',
      )
      light(c, 0, 0, 32, '#ff713eaa')
      box(c, -9, -19, 18, 38, 4, '#382338')
      oval(c, 0, 0, 14, 17, '#f04d3f')
      oval(c, -2, 0, 9, 16, '#ff8748')
      for (let j = -2; j <= 2; j++) box(c, -12, j * 5, 24, 1, 0.5, '#9f30344d')
      oval(c, -5, -4, 2, 8, '#ffd574')
    },
    0.09 * Math.sin(t + x),
  )
}

function bubble(c: Ctx, x: number, y: number, first: boolean) {
  at(c, x, y, () => {
    const bg = first ? '#fff3d3' : '#71f3d4'
    const fg = first ? '#4b2840' : '#134253'
    art(
      c,
      'M-54 -21H50Q60 -21 60 -10V10Q60 21 49 21H-36L-53 31L-49 21Q-65 21 -65 10V-10Q-65 -21 -54 -21Z',
      bg,
      '#23213a',
      2,
    )
    digits(c, first ? 'A' : 'あ', -43, 0, 23, fg)
    words(c, -21, -7, [64, first ? 37 : 48], fg, 10, 4)
  })
}

// A noodle shop merchant and two localized versions of the same line.
export const merchant = scene('#502d58', '#102740', (c, t) => {
  for (let i = 0; i < 12; i++) box(c, i * 30, 18, 25, 145, 1, i % 2 ? '#713440' : '#392837')
  for (let i = 0; i < 3; i++) box(c, 0, 45 + i * 48, 320, 5, 0, '#291e30')
  box(c, 0, 0, 320, 26, 0, '#102533')
  for (let i = 0; i < 16; i++) {
    box(c, i * 21, 0, 20, 44 - (i % 2) * 4, 5, '#28505c')
    box(c, i * 21, 32 - (i % 2) * 4, 20, 5, 2, '#43838a')
  }
  for (const x of [18, 61, 126, 274, 310]) lantern(c, x, 25 + (x % 7), t * 2)
  light(c, 97, 89, 93, '#ffba473b')
  box(c, 0, 145, 320, 35, 0, '#883f32')
  box(c, 0, 146, 320, 8, 1, '#df8448')
  box(c, 0, 162, 320, 4, 0, '#552634')
  at(c, 89, 105 + Math.sin(t * 2) * 1.6, () => {
    art(c, 'M-36 44Q-39 10 1 8Q36 13 38 44Z', '#fcba4a', '#572838', 3)
    art(c, 'M-34 19Q0 35 35 19L34 31Q0 46 -32 31Z', '#d03331')
    dot(c, 0, 35, 8, '#feeb83')
    art(
      c,
      'M-43 -12L-45 -48Q-43 -58 -36 -52L-13 -38Q0 -41 14 -37L36 -53Q44 -57 44 -45L43 -12Q54 19 17 25Q-49 35 -43 -12Z',
      shade(c, -40, 24, '#fff9de', '#fff1cf', '#ffce93'),
      '#552839',
      3,
    )
    art(c, 'M-40 -43L-25 -31L-39 -22ZM38 -43L23 -31L38 -22Z', '#fa8962')
    art(c, 'M-20 -35Q-12 -40 9 -37L4 -20L-3 -27L-10 -17Z', '#f59a44')
    for (const side of [-1, 1]) {
      const x = 18 * side
      oval(c, x, -7, 5, Math.max(0.8, 7 - 7 * Math.pow(Math.cos(t * 1.2), 40)), '#492533')
      if (Math.cos(t * 1.2) ** 40 < 0.5) dot(c, x - 1, -10, 1.8, '#fff')
      oval(c, 27 * side, 4, 7, 3.6, '#fa986c')
      for (const y of [-2, 6])
        line(
          c,
          [
            [side * 36, y],
            [side * 51, 2 * y - 1],
          ],
          1.8,
          '#653640',
        )
    }
    art(c, 'M-8 3Q-5 8 0 2Q5 8 8 3L6 10Q0 17 -6 10Z', '#c0484d', '#642f39', 1.5)
    oval(c, 0, 0, 3.5, 2.4, '#532338')
    oval(c, -29, 40, 12, 7, '#ffeec5')
    at(
      c,
      35,
      26,
      () => {
        line(
          c,
          [
            [0, 11],
            [11, -12],
          ],
          16,
          '#ffdfa9',
        )
        oval(c, 12, -12, 10, 12, '#ffefc8')
        dot(c, 13, -11, 4, '#f59673')
        for (const x of [8, 13, 18]) dot(c, x, -17, 1.6, '#f59673')
      },
      0.25 * Math.sin(t * 4),
    )
  })
  bubble(c, 217, 63 + Math.sin(t * 1.7) * 2, true)
  bubble(c, 232, 118 + Math.cos(t * 1.7) * 2, false)
  dot(c, 286, 134, 14, '#fdb949')
  line(
    c,
    [
      [280, 134],
      [284, 138],
      [292, 130],
    ],
    3,
    '#583345',
  )
  spark(c, 33, 82, 5 + Math.sin(t * 4))
  spark(c, 145, 50, 4)
})
