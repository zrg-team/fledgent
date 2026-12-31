/** One day in the village. The page moves through it while one scrolls: sunrise, day, evening, night. */
Fl.day = (() => {
  const { light, mix, mix3, clamp } = Fl.math
  const L = light
  // `az` and `el` say where the sun stands: around the island, and how high.
  const times = {
    dawn: {
      az: 2.15, el: 0.27,
      sun: L('#ffb27a', 3.1), top: L('#0d1c40'), middle: L('#5a5f9e'), low: L('#ffc08a'), deep: L('#a77a9c'),
      above: L('#8f9ee0', 0.72), below: L('#8a5f78', 0.4), lit: L('#ffd9c0', 1.05), dark: L('#7f6fa8', 0.62),
      lamps: 0.42, stars: 0.3, glow: 1.5, haze: 0.0058, clouds: 0.12, rays: 0.55,
      exposure: 1.02, color: 1.14, bloom: 0.42, corners: 0.55,
    },
    day: {
      az: 0.95, el: 0.72,
      sun: L('#fff0d8', 2.25), top: L('#1b4c8c'), middle: L('#69b2e4'), low: L('#d2ecfb'), deep: L('#78aedb'),
      above: L('#a4cdf4', 0.82), below: L('#9c8f86', 0.36), lit: L('#ffffff', 1.02), dark: L('#8db4e0', 0.86),
      lamps: 0.04, stars: 0, glow: 0.6, haze: 0.0055, clouds: 0.34, rays: 0,
      exposure: 0.97, color: 1.14, bloom: 0.26, corners: 0.45,
    },
    gold: {
      az: -1.15, el: 0.36,
      sun: L('#ffbf78', 2.35), top: L('#1a3566'), middle: L('#8a86b8'), low: L('#ffd39a'), deep: L('#c98f8c'),
      above: L('#a3a8e0', 0.7), below: L('#94685c', 0.42), lit: L('#ffe2bd', 1.05), dark: L('#a07f9e', 0.7),
      lamps: 0.3, stars: 0, glow: 1.4, haze: 0.0058, clouds: 0.16, rays: 0.4,
      exposure: 0.98, color: 1.14, bloom: 0.3, corners: 0.5,
    },
    dusk: {
      az: -1.75, el: 0.15,
      sun: L('#ff8a6b', 1.9), top: L('#0b1436'), middle: L('#4d3f86'), low: L('#ff9a7c'), deep: L('#6b4a86'),
      above: L('#7a78cc', 0.55), below: L('#5f4470', 0.34), lit: L('#ffb3a0', 0.8), dark: L('#4f4386', 0.6),
      lamps: 0.85, stars: 0.6, glow: 1.6, haze: 0.0062, clouds: 0, rays: 0.4,
      exposure: 1.06, color: 1.12, bloom: 0.46, corners: 0.6,
    },
    night: {
      az: -2.3, el: 0.6,
      sun: L('#86a4ff', 0.42), top: L('#050a1c'), middle: L('#101d48'), low: L('#2c3f7e'), deep: L('#0b1433'),
      above: L('#5673c8', 0.34), below: L('#2c2e5c', 0.2), lit: L('#5b76c4', 0.5), dark: L('#141f4c', 0.55),
      lamps: 1, stars: 1, glow: 0.7, haze: 0.0062, clouds: 0, rays: 0,
      exposure: 1.1, color: 1.1, bloom: 0.5, corners: 0.7,
    },
  }
  /** Something between two times. The sun takes the short way. */
  function between(a, b, t) {
    if (t <= 0) return times[a]
    if (t >= 1) return times[b]
    const from = times[a],
      to = times[b],
      now = {}
    for (const [k, v] of Object.entries(from)) now[k] = Array.isArray(v) ? mix3(v, to[k], t) : mix(v, to[k], t)
    // Between evening and night the sun goes down and the moon comes up, so nobody sees it jump.
    if (Math.abs(from.az - to.az) > 1.2) {
      const dip = 1 - Math.abs(t * 2 - 1)
      now.az = t < 0.5 ? from.az : to.az
      now.sun = now.sun.map((c) => c * clamp(1 - dip * 1.02))
    }
    return now
  }
  // The day as one number: 0 is sunrise, 1 day, 2 golden evening, 3 dusk, 4 night and 5 the next sunrise.
  const round = ['dawn', 'day', 'gold', 'dusk', 'night', 'dawn']
  const at = (time) => {
    const t = clamp(time, 0, 5),
      i = Math.min(4, Math.floor(t))
    return between(round[i], round[i + 1], t - i)
  }
  const sunOf = ({ az, el }) => [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)]
  return { times, between, at, sunOf }
})()
