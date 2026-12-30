import { at, box, chance, digits, dot, line, type Ctx } from './draw'
import { art, light, oval, spark } from './gameArt'
import { scene } from './studio'

function debris(c: Ctx, x: number, y: number, s: number, t: number) {
  at(
    c,
    x,
    y,
    () => {
      art(c, 'M-21 -9L-10 -22L8 -18L23 -4L17 13L4 21L-14 15L-23 6Z', '#7b508c', '#311f52', 2)
      art(c, 'M-21 -9L-10 -22L8 -18L23 -4L5 -9L-9 -7L-21 2Z', '#eaa36f')
      art(c, 'M5 -9L23 -4L17 13L4 21L-5 10Z', '#4b3569')
      art(c, 'M-21 3L-6 5L4 21L-14 15Z', '#34264f')
      dot(c, -8, -2, 5, '#543364')
      dot(c, 10, 3, 4, '#331f4d')
    },
    t * 0.24,
    s,
  )
}

// A replay stopped at the point a test pilot flagged.
export const playtest = scene('#140f36', '#522362', (c, t) => {
  light(c, 220, 94, 154, '#ed486d77')
  for (let i = 0; i < 72; i++) {
    const x = 324 - ((chance(i) * 324 + t * (11 + chance(i + 18) * 22)) % 324)
    box(c, x, chance(i + 120) * 152, i % 6 ? 1.4 : 7, 1, 0, i % 3 ? '#fff6d68c' : '#77eaff')
  }
  at(
    c,
    54,
    25,
    () => {
      oval(c, 0, 0, 63, 16, '#fdaca9')
      oval(c, 0, 0, 57, 12, '#3c235f')
      dot(c, 0, 0, 38, '#da679b')
      art(c, 'M-37 -7Q-22 -39 12 -36Q28 -30 34 -15Z', '#ffb685')
      art(c, 'M-37 -7L35 -15Q47 20 14 35Q-13 46 -35 15Z', '#9552a1')
      art(c, 'M-36 12Q-3 15 37 5Q27 40 -4 38Q-30 35 -36 12Z', '#553780')
      art(c, 'M-63 0C-61 23 61 23 63 0C53 13 -53 13 -63 0', '#ffe3ac')
    },
    -0.36,
  )
  debris(c, 13, 137, 0.94, t)
  debris(c, 166, 26, 0.5, t + 9)
  debris(c, 320, 119, 1.8, t + 3)
  debris(c, 219, 83, 1.16, t)
  debris(c, 272, 10, 0.74, t)
  for (let i = 0; i < 6; i++) box(c, 141 + i * 11, 91 - (i % 2), 6, 2, 0, '#ffec77')
  at(
    c,
    105 + 6 * Math.sin(t * 2),
    92 + 6 * Math.cos(t * 2),
    () => {
      light(c, -31, 1, 49, '#29cdffaa')
      for (const j of [-1, 1])
        at(
          c,
          0,
          j * 15,
          () => {
            art(c, 'M-18 -5L-67 0L-18 5Z', '#26baff')
            art(c, 'M-19 -3L-47 0L-18 3Z', '#caffff')
          },
          0,
          1 + 0.045 * Math.sin(t * 25),
        )
      art(c, 'M23 0L-24 -33L-28 -28L-17 -10L-30 0L-17 10L-28 28L-24 33Z', '#b9ecff', '#191c42', 2.5)
      art(c, 'M-23 -31L10 -6L-16 -14L-28 -28ZM-23 31L10 6L-16 14L-28 28Z', '#fb4536')
      art(c, 'M-17 -12L8 -10L41 0L8 10L-17 12L-28 0Z', '#f4f7e8', '#1c2853', 2)
      art(c, 'M-26 1L41 0L8 10L-17 12Z', '#798aba')
      art(c, 'M-9 0L-3 -7L11 -6L19 0L9 6L-4 5Z', '#16689d', '#212247', 2)
      art(c, 'M-3 -5L10 -5L14 -2L-6 -2Z', '#70fcff')
      art(c, 'M-32 -3L-12 -3L-8 0L-13 3L-32 3Z', '#fa492e')
    },
    -0.08,
  )
  light(c, 201, 89, 32, '#ff7d1f')
  spark(c, 201, 89, 14 + 3 * Math.sin(t * 4))
  for (let i = 0; i < 4; i++)
    at(
      c,
      219,
      83,
      () =>
        line(
          c,
          [
            [18, -31],
            [31, -31],
            [31, -18],
          ],
          2.4,
          '#ff735f',
        ),
      (i * Math.PI) / 2,
    )
  at(c, 242, 43 + Math.sin(t * 3) * 2, () => {
    art(c, 'M-6 8L-9 22L7 10Z', '#ff5148')
    dot(c, 0, 0, 14, '#ff5148')
    digits(c, '!', 0, -1, 20, '#fff6da')
  })
  box(c, 22, 146, 276, 22, 7, '#100e2bde')
  box(c, 33, 153, 3, 8, 1, '#ffede8')
  box(c, 39, 153, 3, 8, 1, '#ffede8')
  box(c, 55, 155, 229, 4, 2, '#63547e')
  box(c, 55, 155, 159, 4, 2, '#ff785b')
  for (const x of [91, 166, 267]) box(c, x, 153, 3, 8, 1, '#eee3fb')
  dot(c, 214, 157, 5, '#fff3ca')
})
