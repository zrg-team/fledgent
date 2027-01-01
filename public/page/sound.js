/** Small sounds, made on the spot. They stay off until somebody turns them on. */
Fl.sound = (() => {
  let audio,
    on = false
  const start = () => {
    if (!window.AudioContext) return
    audio ??= new AudioContext()
    if (audio.state === 'suspended') audio.resume().catch(() => {})
  }
  function note(n, length = 0.15, delay = 0, type = 'triangle', loud = 0.09) {
    if (!audio) return
    const now = audio.currentTime + delay,
      wave = audio.createOscillator(),
      gain = audio.createGain()
    wave.frequency.value = 440 * 2 ** ((n - 69) / 12)
    wave.type = type
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(loud, now + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + length)
    wave.connect(gain).connect(audio.destination)
    wave.start(now)
    wave.stop(now + length + 0.02)
  }
  const songs = {
    open: [[72, 0], [79, 0.06]],
    good: [[76, 0], [83, 0.07]],
    hm: [[64, 0], [63, 0.12]],
    work: [[60, 0], [64, 0.07], [67, 0.14], [72, 0.21]],
    hop: [[84, 0], [88, 0.05]],
    fly: [[50, 0], [57, 0.07], [62, 0.14], [69, 0.21], [74, 0.3]],
    done: [[72, 0], [76, 0.11], [79, 0.22], [84, 0.33], [88, 0.5], [84, 0.62], [91, 0.74]],
  }
  let tone = 0
  return {
    note,
    start,
    get on() {
      return on
    },
    set on(v) {
      on = v
      if (v) start()
    },
    play(name) {
      if (on) for (const [n, t] of songs[name] ?? []) note(n, name === 'done' ? 0.5 : 0.2, t)
    },
    /** One brick. The notes go up and down a scale that always fits. */
    brick() {
      if (!on) return
      const scale = [60, 62, 64, 67, 69, 72, 74, 76]
      tone = (tone + (Math.random() < 0.6 ? 1 : 3)) % scale.length
      note(scale[tone] + 12, 0.09, 0, 'square', 0.014)
    },
  }
})()
