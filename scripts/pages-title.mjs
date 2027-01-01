// Lays the second half of the headline of the landing page brick by brick, and puts it into public/index.html as pictures of
// letters. So it is there with the words next to it, and needs no script. Run it after changes to these words:
// node scripts/pages-title.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const letters = {
  F: ['1111111', '1111111', '1100000', '1100000', '1111110', '1111110', '1100000', '1100000', '1100000', '1100000'],
  N: ['11000011', '11100011', '11110011', '11110011', '11011011', '11011011', '11001111', '11001111', '11000111', '11000011'],
  a: ['', '', '', '0111110', '1111111', '0000011', '0111111', '1100011', '1111111', '0111111'],
  c: ['', '', '', '0111110', '1111111', '1100011', '1100000', '1100011', '1111111', '0111110'],
  d: ['0000011', '0000011', '0000011', '0111111', '1111111', '1100011', '1100011', '1100011', '1111111', '0111111'],
  e: ['', '', '', '0111110', '1111111', '1100011', '1111111', '1100000', '1111111', '0111110'],
  f: ['001111', '011111', '011000', '111111', '111111', '011000', '011000', '011000', '011000', '011000'],
  h: ['1100000', '1100000', '1100000', '1111110', '1111111', '1100011', '1100011', '1100011', '1100011', '1100011'],
  i: ['11', '11', '', '11', '11', '11', '11', '11', '11', '11'],
  l: ['11', '11', '11', '11', '11', '11', '11', '11', '11', '11'],
  n: ['', '', '', '1111110', '1111111', '1100011', '1100011', '1100011', '1100011', '1100011'],
  o: ['', '', '', '0111110', '1111111', '1100011', '1100011', '1100011', '1111111', '0111110'],
  r: ['', '', '', '110111', '111111', '111000', '110000', '110000', '110000', '110000'],
  s: ['', '', '', '0111111', '1111111', '1100000', '0111110', '0000011', '1111111', '1111110'],
  t: ['000000', '011000', '011000', '111111', '111111', '011000', '011000', '011000', '011111', '001111'],
  u: ['', '', '', '1100011', '1100011', '1100011', '1100011', '1100011', '1111111', '0111111'],
  v: ['', '', '', '1100011', '1100011', '1100011', '1100011', '0110110', '0011100', '0001000'],
  w: ['', '', '', '110000011', '110000011', '110010011', '110111011', '110111011', '111111111', '011000110'],
  '.': ['', '', '', '', '', '', '', '', '11', '11'],
  ',': ['', '', '', '', '', '', '', '', '11', '11', '01'],
}
// Always the same dice, so that nothing changes when the words have not.
let seed = 7
const dice = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

let at = 0
/**
 * One letter: its bricks in three tones, as few lines as possible. Below each of them one sees a bit of its side. That is
 * drawn as well, because a shadow of the browser costs the graphics card more than everything else in the first picture.
 */
const draw = (letter) => {
  const rows = letters[letter]
  if (!rows) throw Error(`There is no "${letter}" yet`)
  const wide = Math.max(...rows.map((r) => r.length)),
    tones = ['', '', '', '']
  rows.forEach((row, y) => {
    const below = rows[y + 1] ?? ''
    for (let x = 0; x < row.length; x++) {
      const open = (x) => row[x] === '1' && below[x] !== '1'
      if (!open(x) || open(x - 1)) continue
      let long = 1
      while (open(x + long)) long++
      tones[0] += `M${x} ${y + 1}h${long}v.7h-${long}z`
    }
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== '1') continue
      const d = dice(),
        tone = d < 0.16 ? 2 : d > 0.88 ? 3 : 1
      // All of it in the first tone, and the others over it. So there are no gaps between bricks.
      if (tone > 1) tones[tone] += `M${x} ${y}h1v1h-1z`
      if (row[x - 1] !== '1') {
        const long = row.slice(x).match(/^1+/)[0].length
        tones[1] += `M${x} ${y}h${long}v1h-${long}z`
      }
    }
  })
  const paths = tones.map((d, i) => d && `<path${[' fill="#6f9f3f"', '', ' fill="#bff04e"', ' fill="#e2ff96"'][i]} d="${d}"/>`).join('')
  return `<svg viewBox="0 0 ${wide} 10" style="--i:${at++}">${paths}</svg>`
}
const file = new URL('../public/index.html', import.meta.url),
  html = readFileSync(file, 'utf8'),
  place = /<span class="pixel" data-text="([^"]+)">.*?<\/span><!-- \/pixel -->/s
if (!place.test(html)) throw Error('index.html has no place for the letters')
writeFileSync(
  file,
  html.replace(place, (_, text) => {
    const words = text.split(' ').map((word) => `<i>${[...word].map(draw).join('')}</i>`)
    return `<span class="pixel" data-text="${text}"><b>${text}</b>${words.join('')}</span><!-- /pixel -->`
  }),
)
