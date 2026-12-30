import { at, box, digits, dot, line, pointer, shape, words, type Ctx } from './draw'
import { scene, card, wave, vista, ink, paper, mint, sun, rose, sky, iris } from './studio'

function mic(c: Ctx, x: number, y: number) {
  at(c, x, y, () => {
    box(c, -14, -28, 28, 45, 14, sun)
    for (let i = 0; i < 4; i++)
      line(
        c,
        [
          [-11, -17 + i * 7],
          [-4, -17 + i * 7],
        ],
        3,
        ink,
      )
    c.beginPath()
    c.arc(0, 4, 20, 0, Math.PI)
    c.lineWidth = 4
    c.strokeStyle = paper
    c.stroke()
    line(
      c,
      [
        [0, 24],
        [0, 36],
      ],
      4,
      paper,
    )
    line(
      c,
      [
        [-12, 36],
        [12, 36],
      ],
      4,
      paper,
    )
  })
}

export const videoCovers = {
  storyboards: scene('#5c4960', '#312934', (c, t) => {
    for (let i = 0; i < 3; i++) {
      const x = 13 + 99 * i,
        y = 38 + 6 * Math.sin(t + i * 2)
      at(
        c,
        x + 47,
        y + 54,
        () => {
          card(c, -46, -56, 92, 112)
          vista(c, -41, -49, 82, 66, t + i * 3, i === 1)
          dot(c, 20 - i * 17, -2, i * 3 + 4, ink)
          box(c, 17 - i * 20, 0, 7 + i * 4, 16, 4, ink)
          digits(c, '0' + (i + 1), -29, 34, 12, ink)
          words(c, -13, 28, [52, 41], '#786779')
        },
        (i - 1) * 0.086,
      )
    }
  }),
  'video-dubbing': scene('#3e3071', '#1b1939', (c, t) => {
    card(c, 29, 17, 262, 145, ink)
    vista(c, 38, 25, 142, 79, t)
    mic(c, 233, 61)
    wave(c, 42, 120, 235, 11, t, iris)
    wave(c, 42, 144, 235, 11, t + 2, mint)
    const x = 50 + ((t * 55) % 219)
    line(
      c,
      [
        [x, 108],
        [x, 156],
      ],
      2,
      paper,
    )
  }),
  multicam: scene('#222738', '#101629', (c, t) => {
    const i = Math.floor(t) % 4
    for (let j = 0; j < 4; j++) {
      const x = 40 + (j % 2) * 122,
        y = 12 + Math.floor(j / 2) * 69
      box(c, x - 3, y - 3, 120, 69, 5, i === j ? rose : '#444459')
      vista(c, x, y, 114, 63, t + j * 2, j > 1)
      box(c, x + 4, y + 4, 18, 16, 3, ink)
      digits(c, '' + (j + 1), x + 13, y + 12, 11, paper)
    }
    for (let j = 0; j < 8; j++) box(c, 38 + 31 * j, 155, 28, 11, 2, [rose, sky, iris, mint][j % 4])
    line(
      c,
      [
        [38 + ((t * 62) % 244), 150],
        [38 + ((t * 62) % 244), 170],
      ],
      2,
      paper,
    )
  }),
  'stream-overlays': scene('#382e76', '#16142d', (c, t) => {
    vista(c, 15, 15, 290, 150, t, true)
    box(c, 25, 24, 50, 17, 8, ink)
    dot(c, 34, 32, 4, Math.sin(t * 5) > 0 ? rose : paper)
    words(c, 42, 30, [26], paper)
    box(c, 192, 88, 103, 67, 5, mint)
    box(c, 195, 91, 97, 61, 4, ink)
    dot(c, 243, 118, 15, '#f1ad78')
    box(c, 226, 99, 34, 13, 6, '#56437b')
    box(c, 214, 134, 58, 18, 8, iris)
    for (const x of [226, 260]) box(c, x - 4, 111, 8, 17, 4, sky)
    for (let i = 0; i < 3; i++) {
      box(c, 25, 92 + 21 * i, 88 + 10 * i, 17, 4, '#131528de')
      dot(c, 35, 101 + 21 * i, 4, [mint, rose, sky][i])
      words(c, 45, 99 + 21 * i, [49 + i * 11], paper)
    }
  }),
  'audio-description': scene('#295468', '#112337', (c, t) => {
    card(c, 29, 22, 262, 97, ink)
    vista(c, 35, 28, 250, 85, t)
    box(c, 43, 38, 45, 28, 5, ink)
    digits(c, 'AD', 65, 52, 17, paper)
    wave(c, 30, 142, 66, 14, t, sky)
    wave(c, 230, 142, 62, 14, t, sky)
    box(c, 101, 125, 120, 35, 6, '#194755')
    wave(c, 109, 142, 105, 14, t + 1, sun)
  }),
  walkthrough: scene('#468b95', '#294374', (c, t) => {
    card(c, 32, 21, 256, 138)
    for (let i = 0; i < 3; i++) dot(c, 45 + i * 10, 31, 3, [rose, sun, mint][i])
    box(c, 40, 42, 58, 109, 4, '#dce4ee')
    for (let i = 0; i < 5; i++) words(c, 48, 55 + i * 17, [32 - (i % 2) * 9], '#70809a')
    words(c, 111, 56, [77, 111, 98], '#596581', 13, 5)
    box(c, 111, 107, 75, 28, 5, '#384ec0')
    words(c, 124, 119, [48], paper)
    const x = 155 + 23 * Math.sin(t * 2)
    dot(c, x, 123, 16 + Math.sin(4 * t) * 5, '#ffc63888')
    pointer(c, x, 123)
    box(c, 196, 92, 104, 43, 7, ink)
    shape(
      c,
      [
        [197, 112],
        [187, 119],
        [197, 122],
      ],
      ink,
    )
    words(c, 208, 105, [76, 54], mint, 10)
  }),
  'podcast-master': scene('#663351', '#261c37', (c, t) => {
    dot(c, 160, 80, 55, '#321d3e')
    mic(c, 160, 78)
    for (const x of [17, 219]) wave(c, x, 80, 87, 36, t, x === 17 ? rose : sun)
    for (let i = 0; i < 26; i++)
      box(c, 45 + i * 9, 145, 6, 11, 1, i < 17 + Math.sin(t * 4) * 5 ? (i < 18 ? mint : sun) : '#644665')
  }),
}
