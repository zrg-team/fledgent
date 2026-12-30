import { at, box, digits, dot, line, pointer, shape, words } from './draw'
import { scene, card, check, sheet, vista, ink, paper, mint, sun, rose, sky, iris } from './studio'

export const paperCovers = {
  'searchable-scans': scene('#215867', '#112b42', (c, t) => {
    at(c, 101, 90, () => sheet(c, -46, -63, '#465d71'), -0.13)
    sheet(c, 164, 27, '#42769d')
    const y = 81 + 44 * Math.sin(t * 1.6)
    box(c, 31, y - 4, 133, 8, 4, '#50fada55')
    line(
      c,
      [
        [30, y],
        [162, y],
      ],
      2,
      mint,
    )
    line(
      c,
      [
        [237, 110],
        [272, 141],
      ],
      11,
      ink,
    )
    dot(c, 228, 99, 32, ink)
    dot(c, 228, 99, 27, paper)
    digits(c, 'Aa', 228, 99, 27, '#275687')
  }),
  'fillable-forms': scene('#6e83b5', '#354161', (c, t) => {
    card(c, 66, 17, 188, 146, paper)
    words(c, 84, 31, [70], ink, 0, 8)
    for (let i = 0; i < 3; i++) {
      const y = 51 + 34 * i
      box(c, 84, y, 116, 24, 4, '#d6e6f2')
      words(c, 92, y + 10, [i === 2 ? 36 + 26 * Math.sin(t * 2) : 74 - i * 18], ink)
      if (i < 2) check(c, 221, y + 12, 10, mint)
      else box(c, 212, y + 3, 18, 18, 4, '#bbcce2')
    }
    pointer(c, 219, 129 + 5 * Math.sin(t * 2))
  }),
  'document-diff': scene('#465568', '#24293a', (c, t) => {
    sheet(c, 43, 27, rose)
    sheet(c, 183, 27, '#32b599')
    for (let i = 0; i < 2; i++) {
      const y = 87 + 30 * Math.round(Math.sin(t * 1.5))
      box(c, 49 + 140 * i, y, 80, 18, 3, i ? mint : '#ffaba0')
      words(c, 55 + 140 * i, y + 7, [i ? 66 : 46], ink)
      digits(c, i ? '+' : '−', 160, y + 7 + (i ? 10 : -10), 18, i ? mint : rose)
    }
  }),
  ebook: scene('#795183', '#302549', (c, t) => {
    at(
      c,
      160,
      90,
      () => {
        card(c, -122, -59, 244, 130, ink)
        for (const x of [-117, 1]) box(c, x, -64, 116, 128, 6, paper)
        vista(c, -109, -55, 99, 72, t, true)
        words(c, -103, 29, [76, 91, 55], '#534674')
        for (let i = 0; i < 4; i++) words(c, 14, -48 + i * 27, [87, 91, 56], '#89819c', 7, 3)
        shape(
          c,
          [
            [84, -64],
            [101, -64],
            [101, -16],
            [92, -25],
            [84, -16],
          ],
          rose,
        )
        box(c, -5, -64, 10, 128, 0, '#352a5133')
      },
      -0.05 + 0.03 * Math.sin(t),
    )
  }),
  'mail-merge': scene('#36567c', '#1a294d', (c, t) => {
    card(c, 22, 37, 112, 106, paper)
    for (let i = 0; i < 4; i++) {
      const y = 51 + i * 22
      dot(c, 38, y, 7, [sky, rose, iris, mint][i])
      words(c, 52, y - 2, [46 + 6 * i], ink)
    }
    for (let i = 0; i < 3; i++) {
      const x = 175 + 14 * i + 4 * Math.sin(t * 2 + i),
        y = 20 + i * 42
      card(c, x, y, 91, 53, paper)
      shape(
        c,
        [
          [x, y + 2],
          [x + 45, y + 38],
          [x + 91, y + 2],
        ],
        '#ced8e6',
      )
      dot(c, x + 45, y + 33, 8, [sky, rose, iris][i])
    }
  }),
  'citation-check': scene('#466667', '#192c40', (c, t) => {
    sheet(c, 67, 27, '#6179a0')
    digits(c, '“', 55, 62, 57, sun)
    for (let i = 0; i < 3; i++) {
      const y = 45 + i * 43
      line(
        c,
        [
          [140, 60 + i * 30],
          [179, 60 + i * 30],
          [179, y],
          [202, y],
        ],
        2,
        i === 1 ? sun : mint,
      )
      card(c, 194, y - 16, 91, 32, ink)
      words(c, 206, y - 6, [49, 35], paper)
      if (i === 1) digits(c, '?', 271, y, 16, sun)
      else check(c, 271, y, 8 + Math.sin(t * 3 + i))
    }
  }),
}
