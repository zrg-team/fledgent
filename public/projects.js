// Prepared browser examples. They never read files or start an AI session.
const Projects = (() => {
  const templates = [
    {
      title: 'Harbor Bakery',
      type: 'Bakery site',
      rules: ['Offer the olive loaf on Fridays only', 'Offer the olive loaf on Saturdays only'],
      steps: [
        'Planning a menu around the pickup date.',
        'Building a date picker and a shopping bag.',
        'Checking the olive loaf on both days.',
      ],
      hint: 'Change the pickup day. Does the olive loaf follow your rule?',
      render: bakery,
    },
    {
      title: 'Star Catcher',
      type: 'Arcade game',
      rules: ['Gold stars score double', 'Blue stars score double'],
      steps: [
        'Sketching a sky full of falling stars.',
        'Adding motion, controls and a score counter.',
        'Checking which stars earn double points.',
      ],
      hint: 'Move the Bit with your finger, mouse or arrow keys. Catch 15 points before time runs out.',
      render: arcade,
    },
    {
      title: 'Bit Beats',
      type: 'Beat maker',
      rules: ['Use a bright major scale', 'Use a dreamy minor scale'],
      steps: [
        'Choosing four notes for your scale.',
        'Connecting eight steps to a little synthesizer.',
        'Checking the melody and the loop timing.',
      ],
      hint: 'Turn steps on or off, then press Play to hear the loop.',
      render: beats,
    },
  ]
  let audio
  function enableAudio() {
    if (!window.AudioContext) return
    audio ??= new AudioContext()
    if (audio.state === 'suspended') audio.resume().catch(() => {})
  }
  function note(n, length = 0.15, delay = 0, type = 'triangle') {
    if (!audio) return
    const now = audio.currentTime + delay
    const wave = audio.createOscillator(),
      gain = audio.createGain()
    wave.frequency.value = 440 * 2 ** ((n - 69) / 12)
    wave.type = type
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.095, now + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + length)
    wave.connect(gain).connect(audio.destination)
    wave.start(now)
    wave.stop(now + length + 0.01)
  }
  function picture(canvas, kind) {
    const c = canvas.getContext('2d')
    const block = (x, y, w, h, color) => {
      c.fillStyle = color
      c.fillRect(x, y, w, h)
    }
    const cream = '#fff5bd',
      coral = '#fc8057',
      sky = '#8bc3ff'
    if (kind === 0) {
      block(6, 11, 20, 17, '#bf6349')
      block(8, 13, 16, 14, '#ffb361')
      block(17, 17, 5, 10, '#66304a')
      block(9, 18, 6, 5, '#724536')
      block(10, 19, 4, 3, cream)
      block(8, 5, 16, 5, coral)
      block(6, 7, 20, 4, coral)
      for (let i = 0; i < 6; i++) {
        block(4 + i * 4, 10, 4, 5, i % 2 ? coral : cream)
        block(5 + i * 4, 15, 2, 1, i % 2 ? coral : cream)
      }
      block(4, 27, 24, 2, '#805552')
    } else if (kind === 1) {
      block(5, 3, 22, 13, '#c3a0ff')
      block(7, 5, 18, 10, '#48315c')
      block(10, 8, 3, 3, sky)
      block(18, 10, 4, 2, cream)
      block(3, 16, 26, 5, '#b478fa')
      block(3, 20, 26, 2, '#7952ae')
      block(5, 22, 22, 7, '#563e8e')
      block(9, 14, 2, 5, cream)
      block(8, 13, 4, 3, coral)
      block(20, 17, 3, 2, cream)
      block(24, 17, 2, 2, coral)
      block(13, 24, 6, 2, '#181d38')
    } else {
      block(3, 8, 26, 18, '#289c99')
      block(4, 10, 24, 13, '#96fff2')
      block(7, 6, 2, 3, cream)
      block(12, 6, 2, 3, coral)
      block(6, 11, 20, 3, '#143954')
      for (let i = 0; i < 7; i++) block(6 + i * 3, 15, 2, 7, cream)
      for (const i of [1, 2, 4, 5, 6]) block(5 + i * 3, 15, 2, 4, '#163441')
      block(24, 4, 2, 5, cream)
      block(22, 7, 3, 2, cream)
    }
  }
  function bakery(out, rule) {
    out.innerHTML =
      '<div class="bakery"><div class="dates"><strong>Pickup</strong><button>Friday</button><button>Saturday</button></div><div class="loaves"></div><p role="status"></p></div>'
    const list = out.querySelector('.loaves'),
      bag = out.querySelector('p'),
      dates = out.querySelectorAll('.dates button')
    let counts, day
    function update() {
      const number = counts.reduce((sum, x) => sum + x, 0)
      bag.textContent =
        dates[day].textContent +
        ' pickup · ' +
        (number === 0 ? 'Bag empty' : number === 1 ? '1 loaf' : number + ' loaves')
    }
    function show(index) {
      day = index
      counts = [0, 0, 0]
      dates.forEach((b, i) => b.setAttribute('aria-pressed', i === index))
      list.replaceChildren()
      for (const [i, name] of ['Country', 'Rye', 'Olive'].entries()) {
        if (i === 2 && index !== rule) continue
        const btn = document.createElement('button')
        btn.innerHTML = '<span class="loaf"></span><b>' + name + '</b><small>+ Add</small>'
        btn.addEventListener('click', () => {
          btn.querySelector('small').textContent = '+ Add · ' + ++counts[i] + ' in bag'
          update()
        })
        list.append(btn)
      }
      update()
    }
    dates.forEach((btn, index) => (btn.onclick = () => show(index)))
    show(0)
  }
  function arcade(out, rule) {
    out.innerHTML =
      '<div class="arcade"><div class="score"><b>0 / 15</b><span role="status">Ready?</span><span>20s</span></div><canvas tabindex="0" role="application" aria-label="Catch the falling stars. Use left and right arrows or drag." width="300" height="118"></canvas><button class="btn small">Start game</button></div>'
    const canvas = out.querySelector('canvas'),
      ctx = canvas.getContext('2d'),
      button = out.querySelector('button')
    const [counter, message, time] = out.querySelector('.score').children
    const keys = new Set(),
      stars = []
    const icon = document.createElement('img')
    icon.src = 'bit.svg'
    let x = 150,
      score,
      id,
      started,
      last,
      spawn,
      playing = false
    const move = (clientX) => {
      const r = canvas.getBoundingClientRect()
      x = Math.min(289, Math.max(11, ((clientX - r.left) * 300) / r.width))
    }
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId)
      move(e.clientX)
    }
    canvas.onpointermove = (e) => {
      if (e.pointerType === 'mouse' || e.buttons) move(e.clientX)
    }
    canvas.onkeydown = (e) => {
      if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        keys.add(e.key)
      }
      if (e.key === ' ' && !playing) {
        e.preventDefault()
        button.click()
      }
    }
    canvas.onkeyup = (e) => keys.delete(e.key)
    canvas.onblur = () => keys.clear()
    function paint() {
      ctx.clearRect(0, 0, 300, 118)
      ctx.fillStyle = '#577fa7'
      for (let i = 0; i < 60; i++) ctx.fillRect((i * 71) % 300, (i * i * 7) % 112, 1, 1)
      if (icon.naturalWidth) ctx.drawImage(icon, x - 11, 94, 22, 22)
      for (const star of stars) {
        const u = Math.round(star.x),
          v = Math.round(star.y)
        ctx.fillStyle = star.type === 1 ? '#64d9ff' : '#ffcb54'
        ctx.fillRect(u - 1, v - 5, 3, 11)
        ctx.fillRect(u - 5, v - 1, 11, 3)
        ctx.fillRect(u - 3, v - 3, 7, 7)
        ctx.fillStyle = 'white'
        ctx.fillRect(u - 1, v - 1, 2, 2)
      }
    }
    function tick(now) {
      if (!playing) return
      const dt = Math.min(0.08, (now - last) / 1000)
      last = now
      const remaining = 20000 - (now - started)
      time.textContent = Math.max(0, Math.ceil(remaining / 1000)) + 's'
      x = Math.min(
        289,
        Math.max(11, x + (Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'))) * dt * 190),
      )
      if (now >= spawn) {
        stars.push({
          x: 12 + Math.random() * 276,
          y: -5,
          v: 50 + Math.random() * 22,
          type: Math.random() < 0.5 ? 0 : 1,
        })
        spawn = now + 480
      }
      for (let i = stars.length - 1; i >= 0; i--) {
        const s = stars[i]
        s.y += s.v * dt
        if (s.y >= 94 && s.y <= 113 && Math.abs(s.x - x) < 16) {
          score += s.type === rule ? 2 : 1
          stars.splice(i, 1)
          counter.textContent = score + ' / 15'
        } else if (s.y > 120) stars.splice(i, 1)
      }
      paint()
      if (score >= 15 || remaining <= 0) {
        playing = false
        button.hidden = false
        message.textContent = score >= 15 ? 'You won!' : 'Time’s up'
        return
      }
      id = requestAnimationFrame(tick)
    }
    for (let i = 0; i < 9; i++) stars.push({ x: 30 + i * 30, y: 16 + ((i * 29) % 58), type: i % 2 })
    paint()
    icon.onload = paint
    button.onclick = () => {
      button.hidden = true
      button.textContent = 'Play again'
      canvas.focus({ preventScroll: true })
      playing = true
      score = 0
      counter.textContent = '0 / 15'
      message.textContent = rule ? 'Blue ×2' : 'Gold ×2'
      started = last = spawn = performance.now()
      stars.length = 0
      id = requestAnimationFrame(tick)
    }
    return () => {
      playing = false
      cancelAnimationFrame(id)
    }
  }

  function beats(out, rule) {
    out.innerHTML =
      '<div class="beats"><div class="keys"></div><div class="transport"><button class="btn small">Play</button><button class="text">Clear</button><label>Tempo <input type="range" min="70" max="165" value="108"><output>108 BPM</output></label></div></div>'
    const pad = out.querySelector('.keys'),
      bpm = out.querySelector('input'),
      [play, clear] = out.querySelectorAll('button')
    const notes = rule ? [72, 67, 63, 60] : [72, 67, 64, 60]
    const names = rule ? ['C5', 'G4', 'E♭4', 'C4'] : ['C5', 'G4', 'E4', 'C4']
    const cells = []
    let timer,
      index = 0
    for (let r = 0; r < 4; r++) {
      const label = document.createElement('b')
      label.textContent = names[r]
      pad.append(label)
      for (let i = 0; i < 8; i++) {
        const b = document.createElement('button')
        b.setAttribute('aria-label', names[r] + ' step ' + (i + 1))
        b.setAttribute('aria-pressed', r === [3, 2, 1, 2, 0, 1, 2, 1][i])
        b.style.setProperty('--tone', ['#c1a8ff', '#ffb85e', '#6ee7db', '#cefa75'][r])
        b.onclick = () => {
          enableAudio()
          const on = b.getAttribute('aria-pressed') !== 'true'
          b.setAttribute('aria-pressed', on)
          if (on && !timer) note(notes[r], 0.38)
        }
        cells.push(b)
        pad.append(b)
      }
    }
    function tick() {
      cells.forEach((b, i) => {
        const active = i % 8 === index
        b.classList.toggle('beat', active)
        if (active && b.getAttribute('aria-pressed') === 'true') note(notes[Math.floor(i / 8)], 0.45)
      })
      index = (index + 1) % 8
      timer = setTimeout(tick, 30000 / Number(bpm.value))
    }
    function stop() {
      clearTimeout(timer)
      timer = null
      play.textContent = 'Play'
      index = 0
      cells.forEach((b) => b.classList.remove('beat'))
    }
    bpm.oninput = () => (out.querySelector('output').textContent = bpm.value + ' BPM')
    play.onclick = () => {
      if (timer) {
        stop()
        return
      }
      enableAudio()
      play.textContent = 'Stop'
      tick()
    }
    clear.onclick = () => cells.forEach((b) => b.setAttribute('aria-pressed', false))
    return stop
  }
  return { templates, picture, enableAudio, note }
})()
