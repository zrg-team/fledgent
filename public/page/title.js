/** The second half of the headline is laid brick by brick. */
;(() => {
  const letters = {
    B: ['11111110', '11111111', '11000011', '11000011', '11111110', '11111110', '11000011', '11000011', '11111111', '11111110'],
    i: ['11', '11', '00', '11', '11', '11', '11', '11', '11', '11'],
    t: ['000000', '011000', '011000', '111111', '111111', '011000', '011000', '011000', '011111', '001111'],
    s: ['', '', '', '0111111', '1111111', '1100000', '0111110', '0000011', '1111111', '1111110'],
    b: ['1100000', '1100000', '1100000', '1111110', '1111111', '1100011', '1100011', '1100011', '1111111', '1111110'],
    u: ['', '', '', '1100011', '1100011', '1100011', '1100011', '1100011', '1111111', '0111111'],
    l: ['11', '11', '11', '11', '11', '11', '11', '11', '11', '11'],
    d: ['0000011', '0000011', '0000011', '0111111', '1111111', '1100011', '1100011', '1100011', '1111111', '0111111'],
    '.': ['', '', '', '', '', '', '', '', '11', '11'],
  }
  const title = document.querySelector('.pixel')
  let at = 0,
    bricks = ''
  for (const letter of title.textContent) {
    if (letter === ' ') {
      at += 3.4
      continue
    }
    const rows = letters[letter]
    rows.forEach((row, y) =>
      [...row].forEach((dot, x) => {
        if (dot !== '1') return
        // From the ground to the roof, and from left to right.
        const t = 350 + (9 - y) * 62 + (at + x) * 9 + Math.random() * 130,
          tone = Math.random()
        bricks += `<rect x="${(at + x).toFixed(2)}" y="${y}" width="1.02" height="1.02" style="--t:${t.toFixed(0)};--x:${(Math.random() * 8 - 4).toFixed(1)}px"${tone < 0.16 ? ' fill="#bff04e"' : tone > 0.88 ? ' fill="#e2ff96"' : ''}/>`
      }),
    )
    at += Math.max(...rows.map((r) => r.length)) + 1.35
  }
  title.innerHTML = `<svg viewBox="0 0 ${(at - 1.35).toFixed(2)} 10" aria-hidden="true" shape-rendering="crispEdges">${bricks}</svg>`
})()
