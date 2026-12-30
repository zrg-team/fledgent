import { at, box, dot, line, shape, type Ctx } from './draw'
import { art, oval, shade, light } from './gameArt'
import { scene } from './studio'

function island(c: Ctx, x: number, y: number, s: number, t: number) {
  at(
    c,
    x,
    y,
    () => {
      art(c, 'M-42 0L-36 16L-30 13L-14 37L-6 31L4 52L15 22L27 18L34 4L42 0Z', '#705478')
      art(c, 'M-42 0L-13 6L-14 37L-30 13L-36 16ZM-9 3L11 0L4 52Z', '#b7877b')
      art(c, 'M4 52L15 22L27 18L33 3L15 8Z', '#3a4767')
      oval(c, 0, 1, 43, 9, '#299b82')
      oval(c, 0, -2, 43, 7, '#a7d968')
      for (const i of [-1, 1]) {
        for (const j of [0, 1, 2]) {
          const u = i * (17 + j * 9)
          shape(
            c,
            [
              [u - 7, 0],
              [u, -28 + j * 5],
              [u + 7, 0],
            ],
            j % 2 ? '#306377' : '#389383',
          )
        }
      }
      art(c, 'M-12 -3L-9 -29L9 -29L12 -3Z', '#fff0c5')
      art(c, 'M-13 -26L0 -41L13 -26Z', '#c34142')
      box(c, -3, -13, 6, 11, 3, '#805147')
      at(
        c,
        0,
        -25,
        () => {
          for (let i = 0; i < 4; i++)
            at(
              c,
              0,
              0,
              () => {
                art(c, 'M0 0L0 -23L7 -23L4 -8L0 -8Z', '#fff8dc', '#90655a', 0.9)
              },
              Math.PI * 0.5 * i,
            )
          dot(c, 0, 0, 3, '#683a39')
        },
        t,
      )
    },
    0,
    s,
  )
}

// A selected airship in a sunlit level, with a scene tree and transform handles.
export const airship = scene('#2e8ce1', '#95f4ec', (c, t) => {
  c.fillStyle = shade(c, 0, 180, '#277fcd', '#70dafa', '#ffeac1')
  c.fillRect(0, 0, 320, 180)
  light(c, 260, 40, 80, '#fff397aa')
  dot(c, 260, 40, 23, '#fff7cb')
  for (let i = 0; i < 8; i++)
    at(
      c,
      410 - ((i * 57 + t * 6) % 510),
      76 + Math.sin(i * 4) * 48,
      () => {
        art(
          c,
          'M-66 4Q-66 -3 -36 -4Q-29 -23 -13 -16Q-5 -42 19 -30Q28 -26 27 -14Q43 -20 52 -4Q71 -3 72 4Z',
          '#fffdf2',
        )
      },
      0,
      0.54 + (i % 3) * 0.22,
      0.72,
    )
  island(c, 278, 114, 0.99, t)
  island(c, 30, 146, 1.35, t + 2)
  island(c, 198, 153, 0.45, t + 0.8)
  for (let i = 0; i < 12; i++)
    box(c, ((i * 67 + t * 9) % 370) - 44, 153 + (i % 5) * 7, 47 + (i % 4) * 6, 2, 1, '#ffffff66')
  cardTree(c)
  at(c, 144, 75 + Math.sin(t * 2) * 4, () => {
    for (const x of [-27, 27])
      line(
        c,
        [
          [x, 13],
          [x * 0.68, 33],
        ],
        2,
        '#714551',
      )
    art(c, 'M-23 31L29 31L19 46L-14 46Z', '#643946', '#422b40', 1.5)
    art(c, 'M-26 30H31L27 35H-23Z', '#f8ab42')
    for (const x of [-10, 0, 10]) dot(c, x, 40, 2, '#ffe69a')
    art(c, 'M-37 -14L-67 -28L-59 -4L-66 16L-35 11Z', '#bd4336', '#6e3537', 2)
    art(c, 'M-57 -21L-51 -19L-51 10L-56 12Z', '#ffba52')
    oval(c, -63, -4, 3, 1 + Math.abs(Math.sin(t * 14)) * 15, '#fffae7')
    art(
      c,
      'M-54 -5C-45 -49 52 -49 58 -5C54 34 -45 34 -54 -5Z',
      shade(c, -37, 25, '#ffd878', '#ff6940', '#b03334'),
      '#95414a',
      1.7,
    )
    art(c, 'M-54 -5Q-4 -39 58 -5Q8 16 -54 -5Z', '#ffac42')
    art(
      c,
      'M-29 -30Q-46 -7 -30 15L-20 19Q-35 -8 -19 -34ZM23 -34Q42 -10 24 19L34 15Q50 -6 33 -31Z',
      '#fff4cf',
    )
    oval(c, 1, -6, 11, 12, '#d7482d')
    art(c, 'M1 -16L8 -6L1 3L-6 -6Z', '#ffeb9a')
    oval(c, 58, -5, 4, 7, '#834557')
    c.strokeStyle = '#e0ffffe0'
    c.lineWidth = 1
    c.setLineDash([4, 3])
    c.strokeRect(-71, -42, 139, 96)
    for (const x of [-71, 68]) for (const y of [-42, 54]) box(c, x - 2.5, y - 2.5, 5, 5, 0.6, '#fff')
    line(
      c,
      [
        [68, 54],
        [99, 54],
      ],
      2.5,
      '#ff4749',
    )
    art(c, 'M106 54L97 49V59Z', '#ff4749')
    line(
      c,
      [
        [68, 54],
        [68, 25],
      ],
      2.5,
      '#1aaf76',
    )
    art(c, 'M68 16L63 26H73Z', '#1aaf76')
    dot(c, 68, 54, 4, '#fff')
  })
})

function cardTree(c: Ctx) {
  box(c, 11, 11, 55, 50, 5, '#101e38da')
  line(
    c,
    [
      [22, 22],
      [22, 49],
      [34, 49],
    ],
    1.3,
    '#83b3ca',
  )
  line(
    c,
    [
      [22, 35],
      [34, 35],
    ],
    1.3,
    '#83b3ca',
  )
  for (const [x, y, color] of [
    [22, 22, '#7ad1ff'],
    [34, 35, '#f8cb64'],
    [34, 49, '#76eed9'],
  ] as const) {
    box(c, x - 3, y - 3, 6, 6, 1, color)
    box(c, x + 7, y - 1.5, 15, 3, 1, '#eafaff')
  }
}
