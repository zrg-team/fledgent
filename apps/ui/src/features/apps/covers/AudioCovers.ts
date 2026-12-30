import { at, box, digits, dot, line, shape } from './draw'
import { scene, card, wave, ink, paper, mint, sun, rose, sky, iris } from './studio'

export const audioCovers = {
  'adaptive-music': scene('#254353', '#112132', (c, t) => {
    for (let i = 0; i < 4; i++) {
      const y = 27 + 33 * i
      for (let j = 0; j < 6; j++) {
        const x = 28 + j * 44
        const color = [mint, sky, iris, sun][i]
        box(c, x, y, 42, 26, 4, j >= Math.abs(i - 2) && j <= 6 - i ? color : ink)
        if (j >= Math.abs(i - 2) && j <= 6 - i) wave(c, x + 4, y + 13, 34, 10, 0, ink)
      }
    }
    const x = 31 + ((t * 84) % 259)
    line(
      c,
      [
        [x, 19],
        [x, 158],
      ],
      2,
      paper,
    )
    shape(
      c,
      [
        [x - 5, 16],
        [x + 5, 16],
        [x, 24],
      ],
      paper,
    )
  }),
  'lip-sync': scene('#804074', '#39244a', (c, t) => {
    for (let i = 0; i < 3; i++) {
      const x = 68 + i * 92
      card(c, x - 40, 27, 80, 80, '#ffbf8a', 20)
      for (const dx of [-14, 14]) dot(c, x + dx, 54, 4, ink)
      const h = 12 + 8 * Math.sin(t * 6 + i * 2)
      box(c, x - 16, 78 - h / 2, 32, h, h / 2, ink)
      if (h > 11) box(c, x - 10, 78 + h / 2 - 6, 20, 5, 3, rose)
    }
    wave(c, 29, 140, 265, 20, t, paper)
    const x = 30 + ((t * 78) % 261)
    line(
      c,
      [
        [x, 116],
        [x, 166],
      ],
      2,
      sun,
    )
  }),
  'sound-library': scene('#303562', '#1c1937', (c, t) => {
    for (let i = 0; i < 6; i++) {
      const x = 32 + (i % 3) * 87,
        y = 31 + Math.floor(i / 3) * 66
      const color = [iris, mint, sky, rose, sun, iris][i]
      card(c, x, y, 80, 53, ink)
      box(c, x + 7, y + 6, 18, 4, 2, color)
      wave(c, x + 8, y + 31, 66, 17, Math.floor(t) % 6 === i ? t : 0, color)
    }
  }),
  'practice-tracks': scene('#765554', '#2a243a', (c, t) => {
    card(c, 20, 33, 176, 119, ink)
    for (let i = 0; i < 11; i++) {
      box(c, 26 + i * 15, 85, 14, 60, 2, i === Math.floor(t * 4) % 11 ? sun : paper)
      if (![0, 3, 7, 10].includes(i)) box(c, 22 + i * 15, 85, 9, 35, 2, ink)
    }
    wave(c, 32, 60, 155, 17, t, mint)
    shape(
      c,
      [
        [219, 149],
        [237, 35],
        [266, 35],
        [289, 149],
      ],
      '#e18154',
    )
    shape(
      c,
      [
        [230, 133],
        [242, 46],
        [261, 46],
        [276, 133],
      ],
      ink,
    )
    at(
      c,
      253,
      128,
      () => {
        line(
          c,
          [
            [0, 0],
            [0, -100],
          ],
          4,
          paper,
        )
        box(c, -9, -69, 18, 13, 3, sun)
      },
      0.36 * Math.sin(t * 4),
    )
    digits(c, '120', 253, 141, 11, ink)
  }),
}
