import { at, box, chance, dot, line, shape, type Ctx, type Point } from './draw'
import { scene, card, ink, paper, mint, sun, rose, sky, iris } from './studio'

function solid(c: Ctx, x: number, y: number, s: number, wire = false) {
  at(
    c,
    x,
    y,
    () => {
      const top: Point = [0, -54],
        bottom: Point = [0, 54]
      const edge: Point[] = [
        [-44, -13],
        [-18, -25],
        [32, -23],
        [44, 13],
        [13, 29],
        [-26, 19],
      ]
      edge.forEach((p, i) => {
        const q = edge[(i + 1) % 6]
        const tip = i < 3 ? top : bottom
        const path = [p, q, tip, p]
        shape(c, path, ['#47baa9', '#b4f9dc', '#70d3bf', '#135676', '#188696', '#237491'][i])
        if (wire) line(c, path, 1.4, paper)
      })
      shape(c, edge, '#379ca2')
      if (wire) line(c, [...edge, edge[0]], 1.4, paper)
    },
    0,
    s,
  )
}
export const modelCovers = {
  'photo-scan': scene('#30415f', '#101826', (c, t) => {
    solid(c, 160, 90, 1)
    for (let i = 0; i < 85; i++) {
      const a = i * 0.074 + t * 0.42
      const x = 160 + 115 * Math.sin(a),
        y = 90 + 56 * Math.cos(a)
      dot(c, x, y, 1.4, sky)
      if (i % 17 === 0)
        at(
          c,
          x,
          y,
          () => {
            card(c, -15, -10, 30, 20, paper, 3)
            dot(c, 0, 0, 8, ink)
            dot(c, 0, 0, 4, sky)
            box(c, -10, -13, 9, 4, 2, paper)
          },
          -a,
        )
    }
  }),
  'character-rig': scene('#413c76', '#141c39', (c, t) => {
    const s = Math.sin(t * 3)
    const neck: Point = [160, 62 + 3 * s],
      hip: Point = [160, 105]
    const limbs: Point[][] = [
      [hip, [138, 128], [119, 153]],
      [hip, [179, 132], [201, 153]],
      [neck, [121, 75], [96, 52 + 15 * s]],
      [neck, [198, 71], [219, 42 - 15 * s]],
      [neck, hip],
    ]
    for (const l of limbs) line(c, l, 18, '#7574b8')
    box(c, 137, 50, 46, 50, 12, '#6868a4')
    box(c, 132, 12 + 3 * s, 56, 40, 14, iris)
    box(c, 138, 25 + 3 * s, 44, 18, 8, ink)
    for (const x of [151, 169]) dot(c, x, 34 + 3 * s, 4, mint)
    for (const l of limbs) {
      line(c, l, 3, paper)
      for (const [x, y] of l) {
        dot(c, x, y, 6, ink)
        dot(c, x, y, 4, sun)
      }
    }
  }),
  terrain: scene('#346578', '#1c324c', (c, t) => {
    const point = (i: number, j: number): Point => {
      const h = Math.sin(i * 0.23) * Math.cos(j * 0.37) + Math.sin(j * 0.26) + 0.13 * chance(30 * i + j)
      return [160 + (i - j) * 5, 26 + (i + j) * 2.27 - 28 * Math.max(h, 0)]
    }
    for (let j = 0; j < 28; j++)
      for (let i = 0; i < 28; i++) {
        const p = point(i, j),
          q = point(i + 1, j),
          r = point(i + 1, j + 1),
          s = point(i, j + 1)
        const height = 26 + (i + j) * 2.27 - p[1]
        const color =
          height > 42
            ? paper
            : height > 28
              ? '#9bb999'
              : height > 13
                ? '#4da484'
                : height > 1
                  ? '#237161'
                  : '#39a9c6'
        if (j === 27 || i === 27) {
          const [a, b] = j === 27 ? [s, r] : [q, r]
          shape(c, [a, b, [b[0], b[1] + 16], [a[0], a[1] + 16]], j === 27 ? '#17354b' : '#0f2b40')
        }
        shape(c, [p, q, r, s], color)
        line(c, [p, q, r, s, p], 0.7, color)
        shape(c, [p, q, r], q[1] - p[1] > 2 ? '#0000001e' : '#ffffff1d')
        if (i === Math.floor(t * 6) % 28) line(c, [p, s], 1.2, mint)
      }
  }),
  'ar-preview': scene('#bfc6b6', '#788a8e', (c, t) => {
    shape(
      c,
      [
        [0, 129],
        [320, 85],
        [320, 180],
        [0, 180],
      ],
      '#ce9568',
    )
    for (let i = 0; i < 5; i++)
      line(
        c,
        [
          [i * 86, 98],
          [i * 86 - 45, 180],
        ],
        1,
        '#633f4222',
      )
    card(c, 58, 19, 204, 140, ink, 12)
    box(c, 64, 25, 192, 128, 7, '#e4d6bd')
    shape(
      c,
      [
        [64, 107],
        [256, 82],
        [256, 148],
        [64, 148],
      ],
      '#e8b784',
    )
    for (const [x, y, k] of [
      [100, 38, 0],
      [220, 38, 1],
      [220, 137, 2],
      [100, 137, 3],
    ])
      at(
        c,
        x,
        y,
        () =>
          line(
            c,
            [
              [0, 15],
              [0, 0],
              [15, 0],
            ],
            3,
            paper,
          ),
        (k * Math.PI) / 2,
      )
    box(c, 123, 120, 74, 10, 5, '#68383a44')
    solid(c, 160, 80 + 4 * Math.sin(t * 2), 0.76, true)
  }),
  'asset-budget': scene('#332947', '#151727', (c, t) => {
    solid(c, 87, 79, 0.97, true)
    solid(c, 233, 79, 0.97)
    for (let i = 0; i < 2; i++) {
      const x = 31 + i * 146
      box(c, x, 145, 112, 8, 4, ink)
      box(c, x, 145, i ? 36 + Math.sin(t * 2) * 3 : 108, 8, 4, i ? mint : rose)
    }
  }),
}
