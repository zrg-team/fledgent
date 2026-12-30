import { at, box, digits, dot, line, pointer, words, type Ctx } from './draw'
import {
  scene,
  card,
  arrow,
  phone,
  check,
  sheet,
  vista,
  ink,
  paper,
  mint,
  sun,
  rose,
  sky,
  iris,
} from './studio'

function folder(c: Ctx, x: number, y: number, color: string) {
  box(c, x, y, 28, 18, 4, color)
  card(c, x, y + 7, 69, 46, color)
  box(c, x + 6, y + 11, 57, 30, 3, paper)
  box(c, x, y + 17, 69, 36, 5, color)
  box(c, x, y + 17, 69, 36, 5, '#ffffff29')
}
function grid(c: Ctx, x: number, y: number, color: string) {
  card(c, x, y, 97, 103, paper)
  box(c, x, y, 97, 19, 3, color)
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 3; j++)
      words(c, x + 7 + j * 30, y + 28 + i * 15, [14 + 5 * ((i + j) % 2)], '#62718c')
}

export const softwareCovers = {
  'folder-cleanup': scene('#495c95', '#282944', (c, t) => {
    for (let i = 0; i < 5; i++) at(c, 72, 85, () => sheet(c, -46, -63, '#667793'), (i - 2) * 0.21, 0.75)
    arrow(c, 149 + 5 * Math.sin(t * 3), 90, paper)
    folder(c, 191, 29, sun)
    folder(c, 216, 98, sky)
    check(c, 265, 132, 13)
  }),
  'release-notes': scene('#315058', '#172234', (c, t) => {
    line(
      c,
      [
        [68, 23],
        [68, 153],
      ],
      4,
      mint,
    )
    line(
      c,
      [
        [68, 43],
        [103, 65],
        [103, 109],
        [68, 132],
      ],
      4,
      iris,
    )
    for (const [x, y] of [
      [68, 42],
      [68, 86],
      [68, 132],
      [103, 86],
    ]) {
      dot(c, x, y, 9, ink)
      dot(c, x, y, 5, x === 68 ? mint : iris)
    }
    sheet(c, 152, 27, '#347d85')
    box(c, 173, 44, 103, 34, 7, mint)
    digits(c, 'v2.1', 225, 61, 21, ink)
    check(c, 240, 129, 16 + Math.sin(t * 3), sun)
  }),
  'mobile-app': scene('#177883', '#263d6d', (c, t) => {
    for (let i = 0; i < 3; i++)
      at(
        c,
        160 + (i - 1) * 86,
        90 + Math.sin(t * 2 + i) * 4,
        () => {
          if (i === 1) phone(c, -35, -69, mint, t)
          else {
            card(c, -35, -63, 70, 126, ink, 10)
            for (let j = 0; j < 3; j++) {
              const y = -52 + j * 36
              if (i === 0) {
                box(c, -27, y, 54, 31, 4, '#354462')
                words(c, -21, y + 7, [34, 39, 24], sky, 6, 2)
              } else {
                dot(c, -16, y + 17, 9, [iris, sun, mint][j])
                words(c, -2, y + 12, [28, 21], paper)
              }
            }
          }
        },
        0,
        i === 1 ? 1.1 : 0.88,
      )
  }),
  'desktop-app': scene('#5c76ac', '#413269', (c, t) => {
    card(c, 30, 22, 260, 136, ink)
    for (let i = 0; i < 3; i++) dot(c, 43 + i * 11, 32, 3, [rose, sun, mint][i])
    for (let i = 0; i < 6; i++) {
      const y = 51 + 16 * i
      if (i === 2) box(c, 38, y - 5, 65, 14, 4, '#374882')
      words(c, 45, y, [36 + 10 * (i % 2)], i === 2 ? paper : iris)
    }
    vista(c, 112, 44, 170, 83, t)
    box(c, 219, 133, 62, 17, 5, mint)
    words(c, 231, 140, [37], ink)
    pointer(c, 250 + 12 * Math.sin(t * 2), 142)
  }),
  automation: scene('#234361', '#172735', (c, t) => {
    for (const y of [50, 130]) {
      line(
        c,
        [
          [61, 90],
          [159, 90],
          [202, y],
          [245, y],
        ],
        3,
        '#5d8496',
      )
      card(c, 230, y - 26, 55, 52, y === 50 ? mint : iris)
      if (y === 50) check(c, 258, y, 17)
      else digits(c, '{ }', 258, y, 21, ink)
    }
    const u = (t * 0.7) % 1
    dot(
      c,
      62 + 162 * u,
      90 + Math.min(1, Math.max(0, (u - 0.6) * 3.8)) * (Math.floor(t * 0.7) % 2 ? 40 : -40),
      5,
      paper,
    )
    card(c, 27, 64, 55, 52, sun)
    digits(c, '↯', 55, 90, 34, ink)
    at(c, 157, 90, () => box(c, -23, -23, 46, 46, 6, sky), Math.PI / 4)
    digits(c, '?', 157, 90, 25, ink)
  }),
  'agent-evals': scene('#54478a', '#23233d', (c, t) => {
    card(c, 35, 21, 250, 138, ink)
    for (let i = 0; i < 4; i++) {
      const y = 45 + i * 29
      words(c, 52, y - 3, [36 + 6 * i], paper)
      box(c, 120, y - 7, 110, 14, 4, '#343956')
      box(c, 120, y - 7, [104, 89, 46, 95][i] + 4 * Math.sin(t * 2 + i), 14, 4, i === 2 ? rose : mint)
      if (i === 2) digits(c, '×', 256, y, 20, rose)
      else check(c, 256, y, 9)
    }
  }),
  'local-extraction': scene('#336169', '#131b30', (c, t) => {
    sheet(c, 32, 26, '#257778')
    grid(c, 194, 39, mint)
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4 + t * 0.3
      const x = 160 + 23 * Math.cos(angle),
        y = 90 + 23 * Math.sin(angle)
      line(
        c,
        [
          [160, 90],
          [x, y],
        ],
        2,
        sky,
      )
      dot(c, x, y, 4, mint)
    }
    dot(c, 160, 90, 11, sky)
    box(c, 39, 72 + Math.sin(t * 2) * 28, 77, 4, 2, sun)
  }),
  'data-import': scene('#384c7a', '#1e273d', (c, t) => {
    grid(c, 24, 38, sky)
    arrow(c, 155 + Math.sin(t * 3) * 6, 90, paper)
    for (let i = 2; i >= 0; i--) {
      const y = 53 + i * 32
      box(c, 193, y, 95, 36, 8, ['#4fc1b2', '#39999e', '#297a90'][i])

      c.save()
      c.translate(240.5, y)
      c.scale(1, 0.27)
      dot(c, 0, 0, 47.5, i ? '#173f60' : mint)
      c.restore()
      dot(c, 274, y + 21, 3, paper)
    }
  }),
}
