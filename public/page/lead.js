/**
 * The visitor is the flag. It goes where the mouse is, or the finger, and the first picture says what comes of it:
 * near the flag everybody knows what to do, and further away they forget it again. A project is everywhere.
 */
Fl.lead = (stage, { phone, calm }) => {
  const { flag, army, talk, pointer, state, wave } = stage
  const $ = (s) => document.querySelector(s)
  const touch = matchMedia('(hover: none)').matches,
    root = document.documentElement,
    count = $('#count'),
    hint = $('#hint'),
    crew = $('#crew'),
    number = (n) => n.toLocaleString('en-US')
  $('#all').textContent = number(army.size)

  // ---- What the visitor learns, one after the other --------------------------------------------------------------
  // Each step has its words and says when it is over, after so many seconds with the flag in their hand.
  const steps = [
    { text: 'Every sign is a harness, and each one works its own way.', now: touch ? 'Touch the field.' : calm ? 'Click the field.' : 'Move your mouse.', over: () => used && flag.crowd > (phone ? 24 : 150), rest: 0.7 },
    { text: 'Near you, everybody knows what to do.', over: () => true, rest: 3.4 },
    { text: 'Behind you, they forget it again.', over: () => true, rest: 3.4 },
    { text: 'You can’t be everywhere.', now: 'Your project can.', over: () => false },
  ]
  let step = -1,
    held = 0,
    used = false,
    shown = -1,
    ticks = 0
  function tell({ text, now }) {
    hint.replaceChildren(text, ...(now ? [' ', Object.assign(document.createElement('b'), { textContent: now })] : []))
    if (!calm) hint.animate([{ opacity: 0, transform: 'translateY(6px)' }, {}], { duration: 380, easing: 'ease-out' })
  }
  function go(to) {
    step = to
    held = 0
    tell(steps[to])
    root.classList.toggle('ask', to === steps.length - 1)
  }
  /** With a project of their own there is nothing left to learn. */
  let own = null
  function done(name) {
    own = name
    root.classList.remove('ask')
    tell({ text: `All of them work for ${name} now.`, now: touch ? 'Touch the village.' : calm ? '' : 'Go on, run.' })
  }

  // ---- The flag --------------------------------------------------------------------------------------------------
  const label = () => (flag.on > 0.4 ? [flag.x, flag.y + 4.25, flag.z] : null)
  let tag = false
  stage.on('frame', ({ dt }) => {
    // The name on it: this is the visitor, and nobody else. Below a word in the sky a narrow window has no room for it.
    const wanted = !root.classList.contains('indoors') && !(root.dataset.at === 'sky' && innerWidth < 700)
    if (wanted !== tag) {
      tag = wanted
      if (wanted) talk.label('you', label, 'You', { cls: 'you', shy: true })
      else talk.drop('you')
    }
    if (root.dataset.at !== 'top') return
    if (!own) {
      if (step < 0) go(0)
      const s = steps[step]
      if (s.over()) held += dt
      if (held > s.rest) go(step + 1)
    }
    // Numbers that run are nicer than numbers that jump.
    const real = wave.far > 90 ? army.size : flag.crowd
    if (++ticks % 4 && real) return
    const next = shown < 0 || calm ? real : Math.round(shown + (real - shown) * 0.34 + Math.sign(real - shown) * 0.5)
    if (next !== shown) {
      shown = next
      count.textContent = number(shown)
    }
    state.plusCall = step === steps.length - 1 && !own ? 1 : 0
  })

  // ---- Mouse and finger -----------------------------------------------------------------------------------------
  return {
    /** The flag goes to this point of the screen and stays below it, also when the camera flies on. */
    to(x, y) {
      used = true
      flag.most = 1e4
      pointer.at = [x, y]
    },
    /** It stays where it is, or waits at this place. */
    stay(place) {
      if (!pointer.at) return
      pointer.place = place ?? stage.floor(...pointer.at) ?? [...flag.goal]
      pointer.at = null
    },
    /** Joy that begins at the flag. */
    cheer() {
      const party = ['#d1fe69', '#79e2c1', '#ffffff', '#ffd45c', '#c6a7ff']
      army.cheer(flag.x, flag.z, state.seconds)
      stage.sparks.burst(flag.x, flag.y + 3.4, flag.z, party, { count: phone ? 40 : 80, speed: 9, up: 6, life: 1.5, glow: 0.5, size: 0.2, fall: 9 })
    },
    done,
    crew,
  }
}
