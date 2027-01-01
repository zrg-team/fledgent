// Original 96 bpm score. The scenes share one continuous pulse.
export function score() {
  const rate = 44100
  const samples = new Float32Array(60 * rate)
  function note(start, key, duration, level, attack = 0.008, overtone = 0.18) {
    const offset = Math.round(rate * start)
    const omega = 2 * Math.PI * 440 * 2 ** ((key - 69) / 12)
    for (let i = 0; i < Math.min(duration * rate, samples.length - offset); i++) {
      const t = i / rate
      const wave = Math.sin(omega * t) + overtone * Math.sin(2.003 * omega * t)
      samples[offset + i] += level * wave * Math.min(1, t / attack) * (1 - t / duration) ** 2
    }
  }
  const chords = [[38, 57, 62, 66, 73], [33, 57, 61, 64, 71], [35, 54, 59, 62, 69], [31, 55, 59, 62, 69]]
  const beat = 60 / 96
  for (let bar = 0; bar < 24; ++bar) {
    const t = bar * 4 * beat
    const [root, ...chord] = chords[bar === 23 ? 0 : bar % 4]
    note(t, root, 2.45, 0.18, 0.04)
    chord.forEach((key, k) => note(t + 0.05 * k, key, 3.5, 0.064, 0.42))
    const phrase = bar % 2 ? [2, 1, 0, 1] : [0, 1, 3, 2]
    phrase.forEach((n, k) => {
      if (bar === 23 && k) return
      const at = t + [0, 0.75, 1.5, 3][k] * beat
      note(at, chord[n] + 12, 1.15, k ? 0.085 : 0.115)
      note(at + beat * 0.75, chord[n] + 12, 1.1, 0.028)
    })
    if (bar > 1 && bar < 22) {
      for (const phase of [0, 2, 2.75]) note(t + phase * beat, 32, 0.22, 0.15, 0.003, 0.4)
    }
  }
  for (const t of [2.2, 2.65, 10, 13, 19, 23, 32, 38, 46, 50, 54]) {
    note(t, 81, 0.15, 0.072)
    note(t + 0.09, t < 3 ? 76 : 88, 0.35, 0.065)
  }
  const pcm = Buffer.alloc(samples.length * 2)
  samples.forEach((v, i) => pcm.writeInt16LE(Math.round(30000 * Math.tanh(v) * Math.min(1, (samples.length - i) / rate)), 2 * i))
  return pcm
}
