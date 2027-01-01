/** The second half of the headline is laid brick by brick, one picture for each word. */
;(() => {
  const letters = {
    N: ['11000011', '11100011', '11110011', '11110011', '11011011', '11011011', '11001111', '11001111', '11000111', '11000011'],
    o: ['', '', '', '0111110', '1111111', '1100011', '1100011', '1100011', '1111111', '0111110'],
    t: ['000000', '011000', '011000', '111111', '111111', '011000', '011000', '011000', '011111', '001111'],
    h: ['1100000', '1100000', '1100000', '1111110', '1111111', '1100011', '1100011', '1100011', '1100011', '1100011'],
    e: ['', '', '', '0111110', '1111111', '1100011', '1111111', '1100000', '1111111', '0111110'],
    a: ['', '', '', '0111110', '1111111', '0000011', '0111111', '1100011', '1111111', '0111111'],
    r: ['', '', '', '110111', '111111', '111000', '110000', '110000', '110000', '110000'],
    i: ['11', '11', '', '11', '11', '11', '11', '11', '11', '11'],
    c: ['', '', '', '0111110', '1111111', '1100011', '1100000', '1100011', '1111111', '0111110'],
    n: ['', '', '', '1111110', '1111111', '1100011', '1100011', '1100011', '1100011', '1100011'],
    s: ['', '', '', '0111111', '1111111', '1100000', '0111110', '0000011', '1111111', '1111110'],
    '.': ['', '', '', '', '', '', '', '', '11', '11'],
  }
  const title = document.querySelector('.pixel')
  let along = 0
  const draw = (word) => {
    let at = 0,
      bricks = ''
    for (const letter of word) {
      const rows = letters[letter]
      rows.forEach((row, y) =>
        [...row].forEach((dot, x) => {
          if (dot !== '1') return
          // From the ground to the roof, and from left to right.
          const t = 350 + (9 - y) * 62 + (along + x) * 9 + Math.random() * 130,
            tone = Math.random()
          bricks += `<rect x="${(at + x).toFixed(2)}" y="${y}" width="1.02" height="1.02" style="--t:${t.toFixed(0)};--x:${(Math.random() * 8 - 4).toFixed(1)}px"${tone < 0.16 ? ' fill="#bff04e"' : tone > 0.88 ? ' fill="#e2ff96"' : ''}/>`
        }),
      )
      const wide = Math.max(...rows.map((r) => r.length)) + 1.35
      at += wide
      along += wide
    }
    along += 3
    return `<svg viewBox="0 0 ${(at - 1.35).toFixed(2)} 10" aria-hidden="true" shape-rendering="crispEdges">${bricks}</svg>`
  }
  title.innerHTML = title.textContent.trim().split(' ').map(draw).join('')
})()
