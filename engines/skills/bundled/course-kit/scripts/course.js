/*
 * Turns the lessons in index.html into a course: one lesson at a time, questions with an answer to
 * every choice, cards that come back when they are nearly forgotten, and a memory of what is done.
 * The page is plain HTML, so everything can still be read when this script is missing.
 */
;(() => {
  const main = document.querySelector('main'),
    root = document.documentElement
  if (!main) return
  const all = {
    en: 'Lessons|Practise|Next lesson|Back|Check|Right.|Not quite.|Try again|{n} min|Cards|Show the answer|Again|I knew it|{n} cards are waiting|Nothing is waiting. Come back {when}.|tomorrow|in {n} days|today|Practise all|Sources|Finished {a} of {b}|Card {a} of {b}|Start over|Forget all progress?|Done. {n} cards were right at the first try.|Menu', // prettier-ignore
    vi: 'Bài học|Ôn tập|Bài tiếp theo|Quay lại|Kiểm tra|Đúng.|Chưa đúng.|Thử lại|{n} phút|Thẻ|Xem đáp án|Chưa nhớ|Tôi nhớ|{n} thẻ đang chờ|Chưa có thẻ nào cần ôn. Hãy quay lại {when}.|ngày mai|sau {n} ngày|hôm nay|Ôn tất cả|Nguồn|Xong {a}/{b}|Thẻ {a}/{b}|Học lại từ đầu|Xóa toàn bộ tiến độ?|Xong. {n} thẻ đúng ngay lần đầu.|Menu', // prettier-ignore
    de: 'Lektionen|Üben|Nächste Lektion|Zurück|Prüfen|Richtig.|Noch nicht.|Noch einmal|{n} Min.|Karten|Antwort zeigen|Nochmal|Gewusst|{n} Karten warten|Gerade wartet nichts. Komm {when} wieder.|morgen|in {n} Tagen|heute|Alle üben|Quellen|{a} von {b} fertig|Karte {a} von {b}|Neu beginnen|Den ganzen Fortschritt vergessen?|Fertig. {n} Karten waren beim ersten Mal richtig.|Menü', // prettier-ignore
    fr: 'Leçons|Réviser|Leçon suivante|Retour|Vérifier|Exact.|Pas tout à fait.|Réessayer|{n} min|Cartes|Voir la réponse|À revoir|Je savais|{n} cartes à revoir|Rien à revoir. Revenez {when}.|demain|dans {n} jours|aujourd’hui|Tout réviser|Sources|{a} sur {b} terminées|Carte {a} sur {b}|Recommencer|Oublier toute la progression ?|Terminé. {n} cartes justes du premier coup.|Menu', // prettier-ignore
    es: 'Lecciones|Practicar|Siguiente lección|Atrás|Comprobar|Correcto.|Todavía no.|Otra vez|{n} min|Tarjetas|Ver la respuesta|Repetir|Lo sabía|{n} tarjetas esperan|No hay nada pendiente. Vuelve {when}.|mañana|en {n} días|hoy|Practicar todo|Fuentes|{a} de {b} terminadas|Tarjeta {a} de {b}|Empezar de nuevo|¿Olvidar todo el progreso?|Listo. {n} tarjetas acertadas a la primera.|Menú', // prettier-ignore
  }
  const names = 'lessons practise next back check right wrong retry minutes cards show again knew due none tomorrow days today every sources done card reset sure end menu'.split(' ') // prettier-ignore
  // `data-words` on main replaces single texts: data-words='{"next":"Weiter"}'
  const base = (all[root.lang.slice(0, 2)] ?? all.en).split('|')
  const words = {
    ...Object.fromEntries(names.map((n, i) => [n, base[i]])),
    ...JSON.parse(main.dataset.words ?? '{}'),
  }
  const say = (name, values = {}) => words[name].replace(/\{(\w+)\}/g, (_, k) => values[k])
  const make = (tag, props = {}, ...inside) => {
    const el = Object.assign(document.createElement(tag), props)
    el.append(...inside)
    return el
  }

  const lessons = [...main.querySelectorAll(':scope > section')],
    cards = lessons.flatMap((s, lesson) =>
      [...s.querySelectorAll('dl[data-cards] dt')].map((dt) => ({
        front: dt.innerHTML.trim(),
        back: dt.nextElementSibling?.innerHTML.trim() ?? '',
        lesson,
      })),
    )
  /** The same card keeps its place in time when others are added or changed. */
  const idOf = (card) => {
    let h = 5381
    for (const c of card.front) h = ((h * 33) ^ c.codePointAt(0)) >>> 0
    return h.toString(36)
  }
  const key = 'course:' + (main.dataset.id ?? document.title)
  let kept = { done: {}, cards: {} }
  try {
    kept = { ...kept, ...JSON.parse(localStorage.getItem(key) ?? '{}') }
  } catch {
    // Without a memory the course still works, only from the start every time.
  }
  const keep = () => {
    try {
      localStorage.setItem(key, JSON.stringify(kept))
    } catch {}
  }
  const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5)
  /** Days until a card comes back, by how often in a row it was known. */
  const rests = [0, 1, 3, 7, 21, 60]
  const waiting = () =>
    cards.filter((c) => (kept.cards[idOf(c)]?.due ?? 0) <= today() && kept.done[c.lesson])

  // The questions. Every choice says why it is right or wrong.
  for (const quiz of main.querySelectorAll('[data-quiz]')) {
    const choices = [...quiz.querySelectorAll('li')],
      form = make('form', { className: 'quiz' }),
      name = 'q' + Math.random().toString(36).slice(2)
    const note = make('p', { className: 'why' })
    note.setAttribute('role', 'status')
    const check = make('button', { textContent: say('check'), disabled: true })
    const list = make('fieldset')
    const question = quiz.querySelector('p')
    if (question) list.append(make('legend', { innerHTML: question.innerHTML }))
    for (const li of choices) {
      const input = make('input', { type: 'radio', name })
      input.oninput = () => {
        check.disabled = false
        note.textContent = ''
        form.removeAttribute('data-state')
      }
      const label = make('label', {}, input, make('span', { innerHTML: li.innerHTML }))
      label.dataset.why = li.dataset.why ?? ''
      if ('right' in li.dataset) label.dataset.right = ''
      list.append(label)
    }
    form.append(list, make('div', { className: 'row' }, check, note))
    form.onsubmit = (e) => {
      e.preventDefault()
      const chosen = list.querySelector('input:checked')?.closest('label')
      if (!chosen) return
      const right = 'right' in chosen.dataset
      form.dataset.state = right ? 'right' : 'wrong'
      note.textContent = say(right ? 'right' : 'wrong') + ' ' + chosen.dataset.why
      check.textContent = right ? say('check') : say('retry')
      check.disabled = true
    }
    quiz.replaceWith(form)
  }
  for (const dl of main.querySelectorAll('dl[data-cards]')) dl.hidden = true

  // The frame around the lessons
  const rail = make('nav', { className: 'rail' }),
    progress = make('div', { className: 'progress' }, make('i')),
    count = make('small'),
    list = make('ol'),
    practise = make('button', { className: 'practise' })
  rail.setAttribute('aria-label', say('lessons'))
  const titleOf = (s) => s.querySelector('h1,h2')?.textContent.trim() ?? ''
  const links = lessons.map((s, i) => {
    const minutes = s.dataset.minutes ? say('minutes', { n: s.dataset.minutes }) : ''
    const button = make(
      'button',
      {},
      make('b', { textContent: titleOf(s) }),
      make('small', { textContent: minutes }),
    )
    button.onclick = () => go(i)
    list.append(make('li', {}, button))
    return button
  })
  const reset = make('button', { className: 'reset', textContent: say('reset') })
  reset.onclick = () => {
    // Asked in place, because some viewers do not show questions of a page.
    if (reset.dataset.sure === undefined) {
      reset.dataset.sure = ''
      reset.textContent = say('sure')
      return void setTimeout(() => {
        delete reset.dataset.sure
        reset.textContent = say('reset')
      }, 4000)
    }
    kept = { done: {}, cards: {} }
    keep()
    go(0)
  }
  const top = make(
    'div',
    { className: 'head' },
    make('strong', { textContent: document.title }),
    progress,
    count,
  )
  rail.append(top, list, ...(cards.length ? [practise] : []), reset)
  const burger = make('button', { className: 'burger', textContent: say('menu') })
  burger.onclick = () => root.toggleAttribute('data-menu')
  main.before(burger, rail)
  const room = make('section', { className: 'practice', hidden: true })
  main.append(room)

  lessons.forEach((s, i) => {
    const foot = make('footer', { className: 'steps' })
    if (i)
      foot.append(
        Object.assign(make('button', { textContent: say('back') }), { onclick: () => go(i - 1) }),
      )
    const last = i === lessons.length - 1
    if (!last || cards.length) {
      const next = make('button', { className: 'go', textContent: say(last ? 'practise' : 'next') })
      next.onclick = () => {
        kept.done[i] = true
        keep()
        last ? go('cards') : go(i + 1)
      }
      foot.append(next)
    }
    const sources = (s.dataset.source ?? '').split(/\s+/).filter(Boolean)
    if (sources.length)
      foot.append(
        make(
          'p',
          { className: 'sources' },
          say('sources') + ': ',
          ...sources.flatMap((href, n) => {
            let host = href
            try {
              host = new URL(href).hostname.replace(/^www\./, '')
            } catch {}
            return [
              ...(n ? [', '] : []),
              make('a', { href, textContent: host, target: '_blank', rel: 'noreferrer' }),
            ]
          }),
        ),
      )
    s.append(foot)
  })

  let at = 0
  function draw() {
    const done = lessons.filter((_, i) => kept.done[i]).length
    progress.firstChild.style.width = (done / lessons.length) * 100 + '%'
    count.textContent = say('done', { a: done, b: lessons.length })
    links.forEach((b, i) => {
      b.toggleAttribute('data-done', !!kept.done[i])
      i === at ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')
    })
    const n = waiting().length
    practise.replaceChildren(make('b', { textContent: say('practise') }), make('small', { textContent: n ? say('due', { n }) : say('cards') })) // prettier-ignore
    practise.toggleAttribute('data-due', n > 0)
    at === 'cards'
      ? practise.setAttribute('aria-current', 'step')
      : practise.removeAttribute('aria-current')
  }
  function go(to, quiet) {
    at = to
    root.removeAttribute('data-menu')
    lessons.forEach((s, i) => (s.hidden = i !== to))
    room.hidden = to !== 'cards'
    if (to === 'cards') play(waiting())
    draw()
    if (quiet) return
    scrollTo(0, 0)
    history.replaceState(null, '', '#' + (to === 'cards' ? 'cards' : to + 1))
    const title = to === 'cards' ? room.querySelector('h1') : lessons[to].querySelector('h1,h2')
    title?.setAttribute('tabindex', '-1')
    title?.focus({ preventScroll: true })
  }
  practise.onclick = () => go('cards')

  /** Shows one card after the other. A card that was not known comes once more at the end. */
  function play(queue, every) {
    const title = make('h1', { textContent: say('practise') })
    if (!queue.length) {
      const next =
        Math.min(...cards.filter((c) => kept.done[c.lesson]).map((c) => kept.cards[idOf(c)]?.due ?? 0)) -
        today()
      const when =
        next <= 0 || next === Infinity
          ? say('today')
          : next === 1
            ? say('tomorrow')
            : say('days', { n: next })
      const more = make('button', { className: 'go', textContent: say('every') })
      more.onclick = () => play([...cards], true)
      return void room.replaceChildren(title, make('p', { textContent: say('none', { when }) }), more)
    }
    const whole = queue.length,
      missed = new Set()
    let shown = 0
    const step = () => {
      const card = queue.shift()
      if (!card) {
        draw()
        return room.replaceChildren(
          title,
          make('p', { className: 'end', textContent: say('end', { n: whole - missed.size }) }),
        )
      }
      const face = make(
          'div',
          { className: 'card' },
          make('div', { className: 'front', innerHTML: card.front }),
        ),
        row = make('div', { className: 'row' }),
        show = make('button', { className: 'go', textContent: say('show') })
      const rate = (knew) => {
        const id = idOf(card),
          old = kept.cards[id]?.box ?? 0
        // A second look on the same day is practice, not proof.
        if (!missed.has(id) || !knew) {
          const box = knew ? Math.min(rests.length - 1, old + 1) : 0
          if (!every || !knew || (kept.cards[id]?.due ?? 0) <= today())
            kept.cards[id] = { box, due: today() + rests[box] }
          keep()
        }
        if (!knew) {
          missed.add(id)
          queue.push(card)
        }
        step()
      }
      show.onclick = () => {
        face.append(make('div', { className: 'back', innerHTML: card.back }))
        const again = make('button', { textContent: say('again') }),
          knew = make('button', { className: 'go', textContent: say('knew') })
        again.onclick = () => rate(false)
        knew.onclick = () => rate(true)
        row.replaceChildren(again, knew)
        knew.focus()
      }
      row.append(show)
      shown = Math.min(whole, shown + (missed.has(idOf(card)) ? 0 : 1))
      room.replaceChildren(
        title,
        make('p', { textContent: say('card', { a: shown, b: whole }) }),
        face,
        row,
      )
      show.focus({ preventScroll: true })
    }
    step()
  }

  document.body.classList.add('course')
  const start =
    location.hash === '#cards'
      ? 'cards'
      : Math.min(lessons.length, Math.max(1, parseInt(location.hash.slice(1)) || 0)) - 1
  const open = lessons.findIndex((_, i) => !kept.done[i])
  go(location.hash ? start : Math.max(0, open), true)
  // For the script that checks the course.
  window.course = { lessons, cards, go, play, titleOf }
})()
