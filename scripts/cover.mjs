// The banner above the notes of a version: a pixel landscape with its number, and with Bits for what
// is new. Nobody has to draw one.
import { readFileSync } from 'node:fs'

const here = (file) => readFileSync(new URL(file, import.meta.url), 'utf8').replaceAll('\r', '')

/** The letters of the name and of a number, five wide and seven high. Each row is one number. */
const font = {
  F: [31, 16, 16, 30, 16, 16, 16],
  L: [16, 16, 16, 16, 16, 16, 31],
  E: [31, 16, 16, 30, 16, 16, 31],
  D: [30, 17, 17, 17, 17, 17, 30],
  G: [14, 17, 16, 23, 17, 17, 14],
  N: [17, 25, 25, 21, 19, 19, 17],
  T: [31, 4, 4, 4, 4, 4, 4],
  0: [14, 17, 19, 21, 25, 17, 14],
  1: [4, 12, 4, 4, 4, 4, 14],
  2: [14, 17, 1, 6, 8, 16, 31],
  3: [30, 1, 1, 14, 1, 1, 30],
  4: [18, 18, 18, 31, 2, 2, 2],
  5: [31, 16, 16, 30, 1, 1, 30],
  6: [14, 16, 16, 30, 17, 17, 14],
  7: [31, 1, 2, 4, 4, 8, 8],
  8: [14, 17, 17, 14, 17, 17, 14],
  9: [14, 17, 17, 15, 1, 1, 14],
}
/** The path of a text, and how wide it is. */
function write(text) {
  let x = 0,
    path = ''
  for (const letter of text) {
    if (letter === '.') path += `M${x} 6h1v1h-1z`
    else
      font[letter].forEach((row, y) => {
        for (let n = 0; n < 5; n++) if (row & (16 >> n)) path += `M${x + n} ${y}h1v1h-1z`
      })
    x += letter === '.' ? 2 : 6
  }
  return { path, width: x - 1 }
}

/** Another sky for each version, so that two pages do not look the same. */
const skies = [
  'sky #151d31 glow #24283c near #322c40 stars #9bc3be bright #ffdda0 sun1 #ffe3a6 sun2 #ffd095 sun3 #ffba88 sun4 #ef9d77 sun5 #dc8b72 clouds #f6bf96 hill1 #31515c hill2 #244658 hill3 #193546',
  'sky #0b1226 glow #121c38 near #1b294b stars #b8d4ff bright #ffffff sun1 #f4f7ff sun2 #e3e9fb sun3 #cfd8f3 sun4 #b9c4e6 sun5 #a7b3d9 clouds #8fa6dc hill1 #2b3f6b hill2 #1f3157 hill3 #172544',
  'sky #1b1530 glow #2a2046 near #3a2b5a stars #d9c9ff bright #ffe1f5 sun1 #ffd6f0 sun2 #ffb8de sun3 #f493cc sun4 #d873bd sun5 #b960ad clouds #e7a6ff hill1 #4a3a78 hill2 #382d61 hill3 #2a224c',
  'sky #0b1f2a glow #11303a near #17424a stars #b6ffe2 bright #e9fff5 sun1 #d9ffe9 sun2 #b4f7d6 sun3 #8beac2 sun4 #62d3ab sun5 #4fbb98 clouds #7cf0c8 hill1 #1f5560 hill2 #184552 hill3 #123644',
].map((sky) =>
  Object.fromEntries([...sky.matchAll(/(\w+) (#\w+)/g)].map(([, name, color]) => [name, color])),
)

/** Where they stand: the first in the middle and larger. Limbs, body. */
const places = [
  { x: 862, y: 323, scale: 1.7, colors: ['#7CD7A3', '#D5FF67'] },
  { x: 640, y: 303, scale: 1.3, colors: ['#7D75D8', '#A59CFF'] },
  { x: 1074, y: 311, scale: 1.3, colors: ['#D98A3A', '#FFB86B'] },
]
/** A picture of Bit without its tile, standing in the landscape. */
function stand(name, { x, y, scale, colors: [limbs, body] }) {
  const svg = here(`../docs/assets/bit/${name}.svg`)
  const scene = svg.slice(svg.indexOf('<g class="scene'), svg.lastIndexOf('</svg>')).trim()
  // The team has colors of its own.
  const own =
    name === 'team'
      ? scene
      : scene
          .replace('class="limbs" fill="#7CD7A3"', `class="limbs" fill="${limbs}"`)
          .replace(/fill="#D5FF67"(?= d="M(43 30|19 26))/g, `fill="${body}"`)
  return `<g transform="translate(${x} ${Math.round(y - 102 * scale)}) scale(${scale})">${own}</g>`
}

/** The banner of a version. `bits` are names of pictures in `docs/assets/bit`, the main one first. */
export function cover(version, bits) {
  const [, minor, patch] = version.split('.').map(Number)
  const style = here(`../docs/assets/bit/${bits[0]}.svg`).match(/<style>[\s\S]*?<\/style>/)[0]
  const name = write('FLEDGENT'),
    number = write(version),
    size = Math.min(18, Math.floor(510 / number.width))
  const text = {
    version,
    bits:
      style +
      bits
        .slice(0, places.length)
        .map((bit, i) => stand(bit, places[i]))
        .join(''),
    letters: [
      `<path transform="translate(72 108) scale(5)" fill="#a3ddc4" d="${name.path}"/>`,
      `<path transform="translate(72 ${174 + size / 2}) scale(${size})" fill="#3d675f" d="${number.path}"/>`,
      `<path transform="translate(72 174) scale(${size})" fill="#d5ff67" d="${number.path}"/>`,
    ].join(''),
    ...skies[(minor + patch) % skies.length],
  }
  return here('cover.svg').replace(/\{(\w+)\}/g, (_, name) => text[name])
}

/** An illustration for changes without a demo screen, or machines without a browser. */
export function illustration(version, bit, title) {
  const escape = (line) => line.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const lines = ['']
  for (const word of title.split(/\s+/)) {
    if (lines.at(-1) && lines.at(-1).length + word.length > 32) lines.push('')
    lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim()
  }
  const height = Math.max(280, 144 + 46 * lines.length)
  const words = lines.map(
    (line, i) =>
      `<text x="280" y="${height / 2 + 38 + (i - (lines.length - 1) / 2) * 46}" font-size="36">${escape(line)}</text>`,
  )
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 ${height}" fill="#f4f7ff" font-family="system-ui, sans-serif" font-weight="bold">
  <title>${escape(title)}</title>
  <rect width="100%" height="100%" rx="24" fill="#101b33"/>
  <circle cx="142" cy="${height / 2}" r="106" fill="#223458"/>
  ${stand(bit, { ...places[0], x: 42, y: height / 2 + 64, scale: 1.55 })}
  <text x="280" y="${height / 2 - 20 - (lines.length - 1) * 23}" font-size="22" fill="#d5ff67">FLEDGENT  ${version}</text>
  ${words.join('\n  ')}
</svg>\n`
}
