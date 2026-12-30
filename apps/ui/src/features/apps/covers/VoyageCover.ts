import { at, box, chance, dot, line, shape, type Ctx } from './draw'
import { art, oval } from './gameArt'
import { scene } from './studio'

const coast =
  'M-57 -6Q-50 -15 -34 -15Q-45 -35 -12 -34Q5 -48 35 -28Q52 -26 47 -7Q68 4 49 15Q44 26 17 28Q-9 46 -25 30Q-68 26 -57 -6Z'

function island(c: Ctx, x: number, y: number, s: number) {
  at(
    c,
    x,
    y,
    () => {
      art(c, coast, '#3dbec4', '#53ded3', 10)
      art(c, coast, '#dd9459', '#d0ffe8', 2)
      at(c, 0, -4, () => art(c, coast, '#ffdb8d'))
      at(c, 0, -9, () => art(c, coast, '#52b277', '#95d663', 7), 0, 0.82)
      for (let i = 0; i < 25; i++) {
        const a = i * 2.4
        const u = Math.cos(a) * 42 * chance(i),
          v = Math.sin(a) * 22 * chance(41 + i)
        box(c, u, v - 6, 3, 2, 1, '#a5d971')
      }
    },
    0,
    s,
  )
}
function pine(c: Ctx, x: number, y: number, s: number) {
  at(
    c,
    x,
    y,
    () => {
      oval(c, 2, 0, 7, 2, '#266c61')
      art(c, 'M-9 -3L-5 -11H-7L0 -24L7 -11H5L9 -3Z', '#195c5e')
      art(c, 'M-8 -4L-5 -11H-7L0 -24V-6Z', '#288561')
    },
    0,
    s,
  )
}
function keep(c: Ctx) {
  oval(c, 241, 69, 27, 6, '#296e5a')
  box(c, 223, 47, 36, 20, 1, '#a37767')
  for (const [x, y] of [
    [241, 28],
    [224, 44],
    [257, 44],
  ]) {
    box(c, x - 7, y, 14, 25, 1, '#fff3c5')
    box(c, x + 1, y, 6, 25, 0, '#d6a27a')
    shape(
      c,
      [
        [x - 10, y],
        [x, y - 17],
        [x + 10, y],
      ],
      '#bc363c',
    )
    shape(
      c,
      [
        [x - 10, y],
        [x, y - 17],
        [x, y],
      ],
      '#f26542',
    )
    box(c, x - 2, y + 4, 4, 8, 2, '#342e48')
  }
  box(c, 236, 56, 10, 13, 5, '#342e48')
  line(
    c,
    [
      [241, 17],
      [241, 5],
    ],
    1.3,
    '#522646',
  )
  art(c, 'M242 5H259L255 9L259 12H242Z', '#ffb433')
}
export const voyage = scene('#185484', '#159eae', (c, t) => {
  for (let i = 0; i < 105; i++) {
    const x = chance(i) * 320,
      y = chance(i + 120) * 180
    box(
      c,
      x + 2 * Math.sin(i + t * 2),
      y,
      4 + chance(i + 60) * 8,
      1.5,
      0.5,
      i % 3 ? '#7cfff855' : '#c7fffabb',
    )
  }
  island(c, 42, 136, 1.25)
  island(c, 245, 69, 1.08)
  island(c, 125, 21, 0.61)
  island(c, 326, 168, 0.78)
  for (const [x, y, s] of [
    [18, 114, 1.1],
    [37, 124, 0.9],
    [22, 136, 1.4],
    [47, 136, 0.85],
    [62, 154, 0.78],
    [9, 150, 0.82],
    [104, 20, 0.74],
    [124, 27, 1],
    [139, 20, 0.67],
    [205, 67, 0.8],
    [274, 65, 1],
    [288, 72, 0.66],
    [274, 85, 0.8],
    [307, 153, 1.2],
  ])
    pine(c, x, y, s)
  keep(c)
  // The route connects a coastal checkpoint to the castle.
  art(c, 'M70 122C121 81 84 53 128 60S146 149 192 137S178 98 240 79', '#0000', '#143c52', 3)
  c.save()
  c.setLineDash([3, 8])
  c.lineCap = 'round'
  c.lineDashOffset = -t * 10
  art(c, 'M70 122C121 81 84 53 128 60S146 149 192 137S178 98 240 79', '#0000', '#fff6ba', 3.5)
  c.restore()
  for (const [x, y] of [
    [70, 122],
    [124, 60],
    [192, 137],
    [240, 79],
  ]) {
    dot(c, x, y, 6, '#283852')
    dot(c, x, y, 4, '#ffda57')
  }
  line(
    c,
    [
      [70, 120],
      [70, 88],
    ],
    2.6,
    '#65363d',
  )
  art(c, 'M71 87Q82 82 95 89L89 94L94 101Q80 96 71 101Z', '#ff5344')
  at(
    c,
    154 + 5 * Math.sin(t * 1.4),
    105 + 4 * Math.sin(t * 1.4),
    () => {
      oval(c, 0, 15, 26, 5, '#0f6789')
      art(c, 'M-24 5L23 3L12 17H-12Z', '#643245', '#482938', 1.8)
      art(c, 'M-24 5L23 3L19 8L-20 10Z', '#fcaf4d')
      line(
        c,
        [
          [-2, 3],
          [-2, -32],
        ],
        2.5,
        '#592b35',
      )
      art(c, 'M1 -25Q14 -15 18 0H1ZM-5 -20V0H-23Z', '#fff1c6')
      art(c, 'M-2 -32L-17 -29L-2 -25Z', '#ef5541')
    },
    0.09 * Math.sin(t * 2.7),
  )
  at(c, 34, 32, () => {
    dot(c, 0, 0, 18, '#103b5b')
    dot(c, 0, 0, 16, '#dec581')
    dot(c, 0, 0, 14, '#155274')
    for (let j = 0; j < 4; j++)
      at(
        c,
        0,
        0,
        () => {
          art(c, 'M-5 -4L0 -23L5 -4L0 0Z', '#fff0ac')
          art(c, 'M0 -23L5 -4L0 0Z', '#d08849')
        },
        (j * Math.PI) / 2 + 0.28,
      )
    dot(c, 0, 0, 3, '#d9503c')
  })
})
