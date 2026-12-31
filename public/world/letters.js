/** Pixel letters, five wide and seven high, for signs in the village. Other scripts are drawn small and read back. */
Fl.letters = (() => {
  const font = {
    A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110',
    C: '01111100001000010000100001000001111', D: '11110100011000110001100011000111110',
    E: '11111100001000011110100001000011111', F: '11111100001000011110100001000010000',
    G: '01111100001000010011100011000101111', H: '10001100011000111111100011000110001',
    I: '11111001000010000100001000010011111', J: '00111000100001000010000101001001100',
    K: '10001100101010011000101001001010001', L: '10000100001000010000100001000011111',
    M: '10001110111010110101100011000110001', N: '10001110011010110011100011000110001',
    O: '01110100011000110001100011000101110', P: '11110100011000111110100001000010000',
    Q: '01110100011000110001101011001001101', R: '11110100011000111110101001001010001',
    S: '01111100001000001110000010000111110', T: '11111001000010000100001000010000100',
    U: '10001100011000110001100011000101110', V: '10001100011000110001100010101000100',
    W: '10001100011000110101101011101110001', X: '10001100010101000100010101000110001',
    Y: '10001100010101000100001000010000100', Z: '11111000010001000100010001000011111',
    0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110',
    2: '01110100010000100110010001000011111', 3: '11110000010000101110000010000111110',
    4: '00010001100101010010111110001000010', 5: '11111100001111000001000011000101110',
    6: '01110100001000011110100011000101110', 7: '11111000010001000100010000100001000',
    8: '01110100011000101110100011000101110', 9: '01110100011000101111000010000101110',
    '-': '00000000000000011111000000000000000', _: '00000000000000000000000000000011111',
    '.': '00000000000000000000000000110001100', '!': '00100001000010000100001000000000100',
    '?': '01110100010000100110001000000000100', '&': '01100100101010001000101011001001101',
    '+': '00000001000010011111001000010000000', '/': '00001000100001000100010000100010000',
    "'": '00100001000000000000000000000000000', '♥': '01010111111111111111011100010000000', ' ': '',
  }
  /** The filled places of a text: [column, row from below]. */
  function dots(text, most = 14) {
    const plain = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toUpperCase()
    const list = []
    let x = 0
    for (const c of [...plain].slice(0, most)) {
      if (c === ' ') {
        x += 3
        continue
      }
      let bits = font[c],
        w = 5
      if (!bits) {
        const [found, wide] = seen(c)
        bits = found
        w = wide
      }
      const narrow = c === 'I' || c === '.' || c === '!' || c === "'" || c === '1'
      const cells = []
      for (let i = 0; i < bits.length; i++) if (bits[i] === '1') cells.push([i % w, 6 - ((i / w) | 0)])
      const lo = narrow ? Math.min(...cells.map((p) => p[0])) : 0,
        hi = narrow ? Math.max(...cells.map((p) => p[0])) + 1 : w
      for (const [a, b] of cells) list.push([x + a - lo, b])
      x += hi - lo + 1
    }
    return { list, width: Math.max(1, x - 1) }
  }
  const known = {}
  function seen(c) {
    if (known[c]) return known[c]
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 9
    const g = canvas.getContext('2d', { willReadFrequently: true })
    g.font = '9px sans-serif'
    g.textBaseline = 'top'
    g.fillText(c, 0, 0)
    const p = g.getImageData(0, 0, 9, 7).data
    let s = ''
    for (let i = 0; i < 63; i++) s += p[i * 4 + 3] > 90 ? '1' : '0'
    return (known[c] = [s.includes('1') ? s : '1'.repeat(63), 9])
  }
  /** Writes with cubes. x is the middle, y the lower edge. Neighbors in a row become one box. */
  function write(m, text, { x = 0, y = 0, z = 0, size = 0.2, deep = 0.22, color, most, ...more }) {
    const { list, width } = dots(text, most)
    const rows = {}
    for (const [a, b] of list) (rows[b] ??= []).push(a)
    for (const [b, cells] of Object.entries(rows)) {
      cells.sort((p, q) => p - q)
      for (let i = 0; i < cells.length; ) {
        let n = 1
        while (cells[i + n] === cells[i] + n) n++
        m.box(x + (cells[i] + n / 2 - width / 2) * size, y + b * size, z, n * size, size * 1.001, deep, color, 'flat', more)
        i += n
      }
    }
    return width * size
  }
  return { dots, write }
})()
