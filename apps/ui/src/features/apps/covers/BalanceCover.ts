import { at, box, chance, dot, line, type Ctx } from './draw'
import { art, light, oval, shade, spark } from './gameArt'
import { scene } from './studio'

const gold = '#ffca54'
function coin(c: Ctx, x: number, y: number) {
  oval(c, x, y + 1, 10, 4, '#af4b2b')
  box(c, x - 10, y - 2, 20, 4, 1, '#f08c2a')
  oval(c, x, y - 2, 10, 3.2, '#ffe261')
  oval(c, x, y - 2, 6, 1.8, '#ee972b')
}
function sword(c: Ctx, t: number) {
  light(c, 0, -39, 48, '#24dbff99')
  at(
    c,
    0,
    -32,
    () => {
      art(c, 'M0 -51L10 -32L6 13H-6L-10 -32Z', '#8cefff', '#243756', 2)
      art(c, 'M0 -51V12H-6L-10 -32Z', '#eaffff')
      art(c, 'M0 -40L5 -28L0 8Z', '#33aed1')
      box(c, -4, 14, 8, 28, 2, '#81404c')
      for (let i = 0; i < 3; i++)
        line(
          c,
          [
            [-3, 22 + 5 * i],
            [3, 19 + 5 * i],
          ],
          2,
          '#ec9164',
        )
      art(c, 'M-22 8L-12 14L0 10L12 14L22 8L19 20L0 17L-19 20Z', gold, '#693034', 2)
      dot(c, 0, 15, 6, gold)
      dot(c, 0, 15, 4, '#fb4962')
      dot(c, 0, 39, 5, gold)
      spark(c, -7, -22 + 12 * Math.sin(t * 2), 5)
    },
    0.6,
    0.91,
  )
}

function tray(c: Ctx, x: number, y: number, weapon: boolean, t: number) {
  at(
    c,
    x,
    y,
    () => {
      for (const side of [-1, 1])
        line(
          c,
          [
            [0, 0],
            [side * 43, 72],
          ],
          1.7,
          '#d69453',
        )
      at(c, 0, 70, () => {
        if (weapon) sword(c, t)
        else {
          light(c, 4, -19, 50, '#ff9c2977')
          for (const [u, count] of [
            [-20, 4],
            [2, 8],
            [22, 3],
          ])
            for (let j = 0; j < count; j++) coin(c, u, 1 - j * 5)
          for (const [u, v] of [
            [-7, -8],
            [14, -9],
          ]) {
            dot(c, u, v, 11, '#d7752b')
            dot(c, u, v - 2, 10, '#ffe26f')
            dot(c, u, v - 2, 7, '#f3a730')
            spark(c, u, v - 2, 5)
          }
          spark(c, 10, -42, 5 + 2 * Math.sin(t * 4))
        }
        art(
          c,
          'M-43 0H43Q31 19 0 19Q-31 19 -43 0Z',
          shade(c, 0, 19, '#ffa834', '#b75427', '#ffd667'),
          '#7a3922',
          1.5,
        )
        box(c, -47, -1, 94, 5, 2, '#ffe488')
        dot(c, 0, 19, 4, gold)
      })
    },
    0,
  )
}

// The beam pivots. The weight of each item keeps its tray level.
export const balance = scene('#2e1744', '#702341', (c, t) => {
  light(c, 160, 102, 164, '#ed6c3544')
  for (const x of [12, 84, 156, 228, 300]) {
    box(c, x - 5, 0, 18, 174, 1, '#29163860')
    box(c, x - 9, 12, 26, 8, 2, '#ffae5022')
  }
  art(c, 'M0 180V151L77 137H243L320 151V180Z', '#251731')
  oval(c, 160, 160, 95, 9, '#180f24')
  for (let i = 0; i < 27; i++)
    dot(
      c,
      320 * chance(i),
      156 - ((chance(80 + i) * 156 + t * 10) % 156),
      chance(i + 9) * 1.5,
      '#ffce6b9f',
    )
  const tilt = Math.sin(t * 1.7) * 0.115
  art(
    c,
    'M116 163L125 150H142L153 88V40H167V88L178 150H195L204 163Z',
    shade(c, 42, 161, '#ffe473', '#a14827', '#ffd85c', '#b85d28'),
    '#5e2626',
    2,
  )
  art(c, 'M160 78L167 148H153Z', '#833d30')
  box(c, 117, 157, 86, 4, 2, '#ffd363')
  at(
    c,
    160,
    45,
    () => {
      art(
        c,
        'M-95 0L-88 -7L-80 -2L-28 -2L0 -13L28 -2L80 -2L88 -7L95 0L86 7L27 5L0 12L-27 5L-86 7Z',
        shade(c, -9, 8, '#fff2af', '#ffcb54', '#b96532'),
        '#632b28',
        2,
      )
      for (const x of [-88, 88]) dot(c, x, 1, 5, '#fff1a9')
    },
    tilt,
  )
  for (const sign of [-1, 1])
    tray(c, 160 + sign * 88 * Math.cos(tilt), 46 + sign * 88 * Math.sin(tilt), sign < 0, t)
  art(c, 'M160 12L177 44L160 70L143 44Z', gold, '#7c3430', 2)
  art(c, 'M160 22L171 44L160 59L149 44Z', '#dc3467')
  art(c, 'M160 22V44H149Z', '#ffb2a2')
  art(c, 'M160 59V44H171Z', '#8a2654')
  spark(c, 162, 22, 5 + Math.sin(t * 3))
})
