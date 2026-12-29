// Random output of a program, from everything that a terminal understands. A number stands for
// always the same output, so a failure can be looked at again.
function dice(seed) {
  let s = seed * 7919 + 13
  const next = () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 2 ** 32
  }
  const from = (a, b) => a + Math.floor(next() * (b - a + 1))
  return { next, from, of: (list) => list[from(0, list.length - 1)] }
}

const styles =
  '0;1;2;3;4;5;7;8;9;21;22;23;24;25;27;28;29;31;34;39;42;45;49;53;55;59;92;97;101;104;4:3;4:0;4:5;38:5:12;38:2::1:2:3;58:5:9'
    .split(';')
    .concat('', '38;5;200', '48;5;17', '38;2;1;2;3', '48;2;9;8;7', '58;2;7;8;9')
/** Without lines around empty places, because xterm.js forgets some of them with a new size. */
const quiet = styles.filter((x) => !/^(4(:\d)?|7|9|21|53)$/.test(x))
const modes =
  '4 20 ?1 ?6 ?7 ?9 ?12 ?25 ?45 ?66 ?1000 ?1002 ?1003 ?1004 ?1006 ?1016 ?2004 ?2026 ?1004;2004'.split(
    ' ',
  )

/** How often each kind of output comes, and what it is. `#` is a number, sometimes too large. */
const style = (list) => (d) =>
  `\x1b[${Array.from({ length: d.from(1, 3) }, () => d.of(list)).join(';')}m`
const kinds = {
  letters: [
    26,
    (d, cols) => d.of(['abc d', 'xyz ', '01', ' ', 'hello there ']).repeat(d.from(1, cols / 4)),
  ],
  wide: [
    6,
    (d) => Array.from({ length: d.from(1, 6) }, () => d.of(['漢', '😀', 'ế', 'a', '─'])).join(''),
  ],
  marks: [4, (d) => d.of(['e\u0301', 'a\u0302\u0301', '\u0301', '\u200d', '漢\u0301', '👩\u200d💻'])],
  lines: [12, (d) => d.of(['\r\n', '\r\n', '\n', '\r', '\r\n\r\n'])],
  style: [12, style(styles)],
  move: [12, (d) => d.of(['\x1b[#' + d.of([...'ABCDEFGHade`']), '\x1b[#;#H', '\x1b[#;#f', '\x1b[H'])],
  erase: [8, (d) => '\x1b[' + d.of(['J', '2J', 'K', '1K', '2K', '#X', '?J', '?1K'])],
  edit: [8, (d) => '\x1b[#' + d.of(['@', 'P', 'L', 'M', 'S', 'T', ' @', ' A', "'}", "'~"])],
  region: [
    3,
    (d, _, rows) =>
      d.next() < 0.3 ? '\x1b[r' : `\x1b[${d.from(1, rows / 2)};${d.from(rows / 2 + 1, rows)}r`,
  ],
  modes: [6, (d) => '\x1b[' + d.of(modes) + d.of(['h', 'l'])],
  page: [2, (d) => '\x1b[' + d.of(['?1049', '?1049', '?47', '?1047', '?1048']) + d.of(['h', 'l'])],
  save: [4, (d) => d.of(['\x1b7', '\x1b8', '\x1b[s', '\x1b[u'])],
  tabs: [3, (d) => d.of(['\t', '\x1bH', '\x1b[g', '\x1b[3g', '\x1b[#I', '\x1b[#Z'])],
  sets: [
    3,
    (d) => d.of(['\x1b(0', '\x1b(B', '\x1b)0', '\x1b(A', '\x1bn', '\x1bo', '\x0e', '\x0f', 'qxjkl']),
  ],
  links: [3, (d) => `\x1b]8;${d.of(['', 'id=x'])};${d.of(['http://a.b/c', 'http://a;b', ''])}\x07`],
  signs: [5, (d) => d.of(['\b', '\v', '\f', '\x07', '\x7f', '\b\b'])],
  cursor: [2, (d) => `\x1b[${d.from(0, 6)} q`],
  escapes: [4, (d) => d.of(['\x1bD', '\x1bE', '\x1bM', '\x1b=', '\x1b>', '\x1b#8', '\x1bZ'])],
  again: [2, (d, cols) => `x\x1b[${d.from(1, cols)}b`],
  reset: [1, (d) => d.of(['\x1bc', '\x1b[!p'])],
  titles: [1, (d) => d.of(['\x1b]0;hi\x07', '\x1b]4;1;#102030\x07', '\x1b]104\x07', '\x1bPq#0\x1b\\'])],
}
const all = Object.values(kinds).flatMap(([often, make]) => Array(often).fill(make))
const few = ['letters', 'wide', 'marks', 'lines', 'style', 'move', 'erase']
const calm = few.flatMap((name) => {
  const [often, make] = kinds[name]
  return Array(often).fill(name === 'style' ? style(quiet) : make)
})

/**
 * A small terminal, what it shows, and what it shows later. With `sizes` it also gets new sizes,
 * and then only output that moves with them in one clear way.
 */
export function noise(seed, sizes = false) {
  const d = dice(seed)
  const size = () => [d.from(4, 24), d.from(2, 8)]
  let [cols, rows] = size()
  const start = { cols, rows, windows: d.next() < 0.6 }
  const number = (most) => String(d.of(['', 1, 2, 3, d.from(1, most), most, most + 3]))
  const text = () =>
    Array.from({ length: d.from(1, 25) }, () => d.of(sizes ? calm : all)(d, cols, rows))
      .join('')
      .replaceAll('#', () => number(d.of([cols, rows])))
  const parts = (n) =>
    Array.from({ length: n }, () => (sizes && d.next() < 0.4 ? ([cols, rows] = size()) : text()))
  const shown = parts(d.from(1, 5)),
    later = parts(2)
  if (sizes) return { ...start, shown: d.next() < 0.3 ? ['\x1b[?1049h', ...shown] : shown, later }
  // Without wrapping, xterm.js can leave half of a wide letter at the edge, and nothing draws that.
  const narrow = [...shown, ...later].some((x) => /\x1b\[(\?7l|4h)/.test(x))
  const plain = (x) => x.replace(/[\u0300-\u0302\u200d]/gu, '').replace(/[漢😀ế👩💻]/gu, 'm')
  return { ...start, shown: narrow ? shown.map(plain) : shown, later: narrow ? later.map(plain) : later }
}
