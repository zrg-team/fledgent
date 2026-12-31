/** What happens by itself: five cards with a small moving picture each. */
Fl.powers = (() => {
  const { h, logo, from } = Fl.ui
  /** A note goes round, and lights up everybody it reaches. There is room for many. */
  function sync() {
    const who = [0, 1, 2, 3, 4, 5, 6, 7],
      points = who.map((_, i) => {
        const a = (i / who.length - 0.25) * Math.PI * 2
        return [Math.round(100 + 74 * Math.cos(a)), Math.round(60 + 42 * Math.sin(a))]
      }),
      track = 'M' + points.map((p) => p.join(' ')).join(' L') + ' Z'
    return h(
      'span.artSync',
      { style: `--plate-size:27px;--round-time:9.6s;--track:path("${track}")` },
      from(`<svg viewBox="0 0 200 120"><path d="${track}"/></svg>`),
      who.map((c, i) => h('span', { style: `left:${points[i][0]}px;top:${points[i][1]}px;animation-delay:${(i * 1.2).toFixed(1)}s` }, logo(c))),
      h('i'),
    )
  }
  const plant = [
    ['........', '........', '........', '........', '........', '...ss...', 'pppppppp', '.pppppp.'],
    ['........', '........', '........', '...l....', '...sl...', '...ss...', 'pppppppp', '.pppppp.'],
    ['........', '...l....', '.l.sll..', '.llsl...', '..ls....', '...ss...', 'pppppppp', '.pppppp.'],
    ['..ll.l..', '.lllsll.', 'll.sll.l', '.llsl.ll', '..lsll..', '...ss...', 'pppppppp', '.pppppp.'],
    ['.yll.ly.', 'lllsllll', 'llysllyl', '.llslyll', '..lsll..', '...ss...', 'pppppppp', '.pppppp.'],
  ]
  function grow() {
    const drawn = plant
      .map((rows, k) => `<g style="--n:${k}">${rows.flatMap((row, y) => [...row].map((p, x) => (p === '.' ? '' : `<rect x="${x}" y="${y}" width="1.02" height="1.02" data-p="${p}"/>`))).join('')}</g>`)
      .join('')
    return h('span.artGrow', from(`<svg viewBox="-1 -3 10 12" shape-rendering="crispEdges">${drawn}</svg>`), [0, 1, 2, 3].map((i) => h('i', { style: `--n:${i}` })))
  }
  const clean = () => h('span.artClean', [78, 96, 62, 96, 84].map((w, i) => h('i', { style: `--n:${i};--w:${w}%` })))
  const demand = () => h('span.artShelf', h('u'), [34, 46, 38, 50, 42, 36, 48].map((tall, i) => h('i', { style: `--n:${i};--x:${i - 3};--tall:${tall}px` })))
  const free = () => h('span.artFree', Array.from({ length: 28 }, (_, i) => h('i', { style: `--n:${i};--x:${(i % 7) - 3};--y:${Math.floor(i / 7) - 1.5}` })), h('b', '$_'))
  // The same limits as in the app.
  const looks = (memories) => Math.min(6, Math.ceil((memories * 525) / 40000) || 1) + 1
  const list = [
    { id: 'sync', name: 'Stay in sync', art: sync, about: 'One memory for all clients. When their instructions or skills differ later, the newer one counts.', takes: 'The provider of each client gets the memories, too' },
    { id: 'memories', name: 'Tidy memories', art: clean, about: 'Merges what is said twice, and drops what is no longer true.', takes: (memories) => `Up to ${looks(memories)} questions a day` },
    { id: 'sessions', name: 'Grow', art: grow, about: 'Your project learns new skills from your sessions.', takes: 'Up to 24 questions a day' },
    { id: 'onDemand', name: 'Load when needed', art: demand, about: 'MCP servers and skills come into a session when it needs them. Your clients keep theirs.', takes: 'Nothing from your plan' },
    { id: 'freehand', name: 'One Bash tool', art: free, about: 'Many built-in tools of a client become a few. Commands run outside its sandbox.', takes: 'Nothing from your plan' },
  ]
  const asks = (on, memories) => (on.sessions ? 24 : 0) + (on.memories ? looks(memories) : 0)
  return { list, asks }
})()
