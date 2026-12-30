import { at, chance, dot, line, words, type Ctx } from './draw'
import { art, light, shade, spark } from './gameArt'
import { scene } from './studio'

function forestSpirit(c: Ctx, t: number) {
  art(
    c,
    'M-80 112Q-69 66 -33 44L-55 47L-31 22H31L55 47L33 44Q72 65 82 112Z',
    shade(c, 26, 110, '#36888d', '#122637'),
    '#13152d',
    3,
  )
  art(c, 'M-38 53Q0 86 38 53L0 110Z', '#15203a', '#7eb4a0', 2)
  for (const direction of [-1, 1]) {
    c.save()
    c.scale(direction, 1)
    art(
      c,
      'M15 -12Q17 -41 37 -52Q51 -61 45 -84Q57 -74 53 -56Q64 -58 71 -75Q71 -49 45 -44Q33 -40 29 -24Z',
      shade(c, -76, -15, '#ffe898', '#df9164', '#91445d'),
      '#36233e',
      2,
    )
    art(c, 'M26 -35Q13 -57 25 -71Q22 -52 35 -44Z', '#efb072')
    art(c, 'M25 -21L70 -42L56 -10L34 5Z', '#1c3746', '#66b7a3', 2)
    art(c, 'M31 -15L60 -32L40 -7Z', '#d2897d')
    art(c, 'M0 -43Q25 -44 39 -18L53 12L43 11L48 25L25 17L6 40H0Z', '#183749')
    art(c, 'M-1 -39Q31 -40 39 -4L33 10L5 42L-1 43Z', shade(c, -39, 45, '#fff5c7', '#e8dfbc', '#88bbac'))
    art(c, 'M1 29L13 -2L34 -18L21 11L28 10L9 29Z', '#98505e')
    art(c, 'M6 7Q19 -9 33 -9Q32 10 16 11L11 19Z', '#12233b')
    art(c, 'M12 6Q15 1 27 -3Q23 8 12 6Z', '#72ffdf')
    light(c, 20, 3, 14, '#63ffe75c')
    art(c, 'M31 10L24 22L39 15L27 30L20 29L16 35L8 35Z', '#ec9967')
    line(
      c,
      [
        [42, 9],
        [42, 34],
      ],
      1.3,
      '#ffc266',
    )
    dot(c, 42, 37 + Math.sin(t * 3), 4, '#ffc96a')
    art(c, 'M41 41L36 58L44 56Z', '#de5a4d')
    art(c, 'M6 72L47 47L36 67L24 66L23 74Z', '#236364', '#4d9892', 1.7)
    c.restore()
  }
  art(c, 'M0 -39L9 -23L0 -7L-9 -23Z', '#bf5966')
  art(c, 'M0 -31L5 -23L0 -15L-5 -23Z', '#ffc56d')
  art(c, 'M-7 29H7L0 36Z', '#39253b')
  art(c, 'M0 55L12 70L0 87L-12 70Z', '#ffc974')
  art(c, 'M0 60L7 70L0 80L-7 70Z', '#22cdb5')
  light(c, 0, 70, 18, '#6ffbe889')
}
const emblems = [
  'M-8 6L4 -8L10 -10L8 -4L-6 8ZM-10 0L0 10L-2 12L-12 2Z',
  'M0 8L-9 -1C-13 -8 -4 -13 0 -6C5 -13 13 -8 9 -1Z',
  'M-8 -8L0 -10L8 -8L9 -2Q9 5 0 10Q-9 5 -9 -2Z',
]

export const dialogue = scene('#383156', '#0e2331', (c, t) => {
  light(c, 82, 56, 139, '#5fccc988')
  for (let i = 0; i < 15; i++)
    at(
      c,
      22 * i,
      28,
      () => art(c, 'M-9 -60L-5 7L-36 -30L-32 -16L-6 22L-11 154H10L2 5L9 -60Z', '#15173465'),
      0.27 * Math.sin(i),
    )
  for (let i = 0; i < 33; i++) {
    const x = chance(i) * 320,
      y = 180 - ((chance(i + 47) * 180 + 9 * t) % 180)
    dot(c, x, y, 1 + Math.sin(i + t) * 0.8, '#ffda70')
  }
  at(c, 81, 84 + 2 * Math.sin(t * 1.9), () => forestSpirit(c, t), 0, 0.94)
  for (const i of [0, 1, 2]) {
    const y = 44 + i * 46
    line(
      c,
      [
        [135, 90],
        [158, 90],
        [169, y],
        [188, y],
      ],
      1.8,
      '#e7bc84',
    )
  }
  const focus = 1 + Math.sin((t - 1.2) * 1.65)
  for (let i = 0; i < 3; i++) {
    const y = 44 + i * 46
    const amount = Math.max(0, 1 - Math.abs(i - focus))
    at(c, 239 - 5 * amount, y, () => {
      art(c, 'M-56 -17H52L62 -7V8L52 17H-56L-69 0Z', '#171932', '#bb9995', 1.2)
      at(
        c,
        0,
        0,
        () => art(c, 'M-56 -17H52L62 -7V8L52 17H-56L-69 0Z', '#59394a', '#ffd07b', 2),
        0,
        1,
        amount,
      )
      at(c, -40, 0, () => art(c, emblems[i], ['#91dcff', '#ff8890', '#7ee3d5'][i]), 0, 0.9)
      words(c, -20, -6, [60 + i * 4, 32 + i * 8], '#fff1cb', 8, 3)
    })
  }
  spark(c, 160, 44 + focus * 46, 8)
  light(c, 160, 44 + focus * 46, 18, '#ffda6088')
})
