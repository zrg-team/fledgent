import { at, box, chance, digits, dot, line, pointer, shape, words } from './draw'
import { scene, card, phone, vista, ink, paper, mint, sun, rose, sky, iris } from './studio'

export const designCovers = {
  'product-photos': scene('#fbb17b', '#c95763', (c, t) => {
    dot(c, 158, 74, 64, '#ffda92')
    box(c, 77, 132, 166, 46, 7, '#e59c76')
    box(c, 77, 130, 166, 12, 7, '#ffdfb7')
    for (const j of [-1, 1])
      at(c, 160 + j * 63, 115, () => {
        for (let i = 0; i < 6; i++)
          at(
            c,
            0,
            0,
            () => box(c, -6, -35, 12, 32, 6, i % 2 ? '#14555b' : '#208076'),
            i * 1.047 + t * 0.09,
          )
        dot(c, 0, 0, 10, sun)
      })
    card(c, 132, 47, 56, 87, '#176263', 15)
    box(c, 143, 30, 34, 21, 5, '#223e41')
    box(c, 136, 68, 48, 47, 3, paper)
    dot(c, 160, 84, 10, rose)
    words(c, 146, 101, [28, 21], ink, 5, 2)
    box(c, 136, 54 + 3 * Math.sin(t * 3), 5, 44, 3, '#ffffff4d')
  }),
  'design-tokens': scene('#6357ac', '#242452', (c, t) => {
    const colors = [rose, sun, mint, sky, iris]
    for (let i = 0; i < 5; i++)
      at(
        c,
        86,
        136,
        () => {
          card(c, -18, -119, 36, 136, paper)
          box(c, -15, -116, 30, 81, 3, colors[i])
          dot(c, 0, 0, 6, ink)
        },
        -0.35 + i * (0.43 + 0.04 * Math.sin(t)),
      )
    card(c, 202, 27, 94, 126, ink)
    digits(c, 'Aa', 249, 63, 38, paper)
    for (let i = 0; i < 3; i++) box(c, 216, 91 + 17 * i, 66, 10, i * 3, colors[i])
  }),
  'store-screenshots': scene('#ec897b', '#875091', (c, t) => {
    for (const i of [-1, 1, 0])
      at(
        c,
        160 + i * 89,
        92 + Math.sin(t * 2 + i * 2) * 4,
        () => {
          phone(c, -36, -70, [sun, mint, iris][i + 1], t + i)
        },
        i * 0.14,
        i ? 0.84 : 1.08,
      )
  }),
  'barcode-labels': scene('#998069', '#493a40', (c, t) => {
    at(
      c,
      160,
      90,
      () => {
        box(c, -112, -61, 224, 122, 4, '#bc8753')
        box(c, -17, -61, 34, 122, 0, '#dba56c')
        card(c, -80, -46, 160, 92)
        for (let i = 0; i < 44; i++) box(c, -70 + i * 3.15, -29, 1 + 1.9 * chance(i), 44, 0, ink)
        digits(c, '0  476913  825349', 0, 30, 11, ink)
        const y = -9 + 20 * Math.sin(t * 3)
        box(c, -94, y - 4, 188, 10, 5, '#fc303352')
        box(c, -94, y, 188, 2, 1, '#fc3033')
      },
      -0.11,
    )
  }),
  'vector-trace': scene('#304566', '#142237', (c, t) => {
    for (let i = 0; i < 20; i++)
      for (let j = 0; j < 11; j++) dot(c, 8 + i * 16, 8 + j * 16, 1, '#8094ac50')
    const y = 30 + 12 * Math.sin(t * 2)
    c.beginPath()
    c.moveTo(58, 125)
    c.bezierCurveTo(91, 18, 227, y, 262, 125)
    c.bezierCurveTo(184, 79, 139, 165, 58, 125)
    c.fillStyle = mint
    c.fill()
    line(
      c,
      [
        [58, 125],
        [91, 18],
      ],
      1.5,
      paper,
    )
    line(
      c,
      [
        [262, 125],
        [227, y],
      ],
      1.5,
      paper,
    )
    for (const [a, b] of [
      [58, 125],
      [91, 18],
      [227, y],
      [262, 125],
    ]) {
      box(c, a - 5, b - 5, 10, 10, 1, paper)
      box(c, a - 3, b - 3, 6, 6, 0, '#3480f6')
    }
    pointer(c, 229, y + 2)
  }),
  'comic-pages': scene('#eb616b', '#642653', (c, t) => {
    at(
      c,
      160,
      90,
      () => {
        card(c, -107, -75, 214, 150)
        vista(c, -100, -68, 96, 74, t, true)
        vista(c, 1, -68, 99, 74, t + 4)
        vista(c, -100, 10, 200, 58, t + 1, true)
        for (let i = 0; i < 13; i++)
          line(
            c,
            [
              [-96, 14 + i * 4],
              [-72 + 23 * chance(i), 14 + i * 4],
            ],
            1,
            paper,
          )
        at(
          c,
          30,
          15,
          () => {
            shape(
              c,
              Array.from({ length: 24 }, (_, i) => [
                Math.cos((i * Math.PI) / 12) * (i % 2 ? 28 : 47),
                Math.sin((i * Math.PI) / 12) * (i % 2 ? 20 : 34),
              ]),
              sun,
            )
            digits(c, '!!', 0, 0, 24, ink)
          },
          0.15,
          1 + 0.08 * Math.sin(t * 5),
        )
        box(c, -88, -59, 58, 22, 10, paper)
        words(c, -79, -53, [39, 30], ink, 6, 2)
      },
      -0.05,
    )
  }),
}
