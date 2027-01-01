/**
 * The eight planets as the page knows them: their chapter, their link over the picture, and their dot in the map. What a
 * planet says before and after is written only once, in the page itself.
 */
Fl.planets = (() => {
  const { h } = Fl.ui
  const $ = (s) => document.querySelector(s)
  const short = { sync: ['Rules', '#3fc4ae'], memory: ['Memory', '#b58cff'], tasks: ['Tasks', '#ffc04d'], running: ['Sessions', '#6fa8ff'], credits: ['Limits', '#ff7350'], grow: ['Lessons', '#8fdc5a'], skills: ['Skills & MCP', '#8fe3ff'], nest: ['Growth', '#ffa6b4'] }
  const list = [...document.querySelectorAll('.planet')].map((el, i) => {
    const title = el.querySelector('h2'),
      text = el.querySelector('p[data-after]'),
      spot = $(`.spot[href="#${el.id}"]`),
      tag = spot.querySelector('span'),
      [name, color] = short[el.id]
    return {
      i, id: el.id, el, name, color, title, text, spot, tag,
      rows: [...el.querySelectorAll('.issue')],
      /** What the app does about each of its problems. */
      fix: el.dataset.fix,
      answers: [...el.querySelectorAll('.issue span')].map((s) => s.lastChild.textContent.trim()),
      heading: [title.textContent, title.dataset.after],
      lines: [text.textContent, text.dataset.after],
      words: [tag.textContent, spot.dataset.after],
      eyebrow: el.querySelector('.eyebrow'),
      number: el.querySelector('.eyebrow').textContent,
      button: el.querySelector('[data-solve]'),
      solved: false,
      timers: [],
    }
  })

  // ---- The map at the edge ---------------------------------------------------------------------------------------------
  const dot = (id, name, color) => h('a', { href: '#' + id, style: `--c:${color}` }, h('span', name))
  for (const p of list) p.dot = dot(p.id, p.words[0], p.color)
  const middle = dot('center', 'Fledgent', '#ffd45c')
  $('#map').append(...list.map((p) => p.dot), middle)
  /** Which place the visitor is at. Somewhere else there is no map. */
  function here(id) {
    const all = [...list.map((p) => [p.id, p.dot]), ['center', middle]]
    $('#map').classList.toggle('on', all.some(([k]) => k === id))
    for (const [k, el] of all) k === id ? el.setAttribute('aria-current', 'true') : el.removeAttribute('aria-current')
  }

  let helps = 'Solved'
  /** Its problems are solved, or they are back. With `slow` the rows follow one after the other. */
  function mark(i, on, slow) {
    const p = list[i]
    if (p.solved === on) return
    p.solved = on
    const k = on ? 1 : 0
    p.title.textContent = p.heading[k]
    p.text.textContent = p.lines[k]
    p.eyebrow.textContent = on ? helps : p.number
    p.tag.textContent = p.words[k]
    p.dot.firstChild.textContent = p.words[k]
    for (const el of [p.el, p.spot, p.dot]) el.classList.toggle('solved', on)
    p.timers.splice(0).forEach(clearTimeout)
    p.rows.forEach((r, n) => {
      const set = () => r.classList.toggle('done', on)
      if (slow) p.timers.push(setTimeout(set, 140 + n * 260))
      else set()
    })
    p.button.hidden = on
  }
  /** What a click does depends on whether there is a project already: then there is a ship, too. */
  function own(name, preview) {
    helps = `Fledgent helps ${name}`
    for (const p of list) p.button.textContent = 'Send your ship'
    $('#hint').replaceChildren('Your ship is ready. ', h('b', 'Send it to a planet.'))
    // A sample project leaves both invitations to create a project available.
    if (preview) return
    $('#center .start').hidden = $('#get .start').hidden = true
    $('#center .next').hidden = $('#get .glass[data-create]').hidden = false
    $('#get h2').textContent = 'Now bring your own project.'
    $('#get [data-get]').classList.remove('glass')
  }
  return { list, mark, here, own }
})()
