/**
 * The team comes together at the lake, in front of the project, and looks at the visitor. The army stops behind it.
 * Nobody jumps there, they run.
 */
Fl.meet = ({ crowd, army, land, site, camera, state, calm }) => {
  const { clamp, ease } = Fl.math
  // Whoever has a role in the team, as numbers in `Fl.team`.
  const team = [11, 0, 3, 1, 2, 4, 6, 7]
  const front = team.map((i, k) => ({ i, x: site.x - 5.1 + k * 1.46, z: 8.45 + site.z }))
  let here = [],
    chosen = null
  const height = (x, z) => {
    const c = land.tile(x, z)
    return c ? (c.bridge ? 0.14 : Math.max(c.y, 0)) : 0
  }
  function go(seat) {
    return (b, dt, t) => {
      const dx = seat.x - b.x,
        dz = seat.z - b.z,
        far = Math.hypot(dx, dz)
      b.y = ease(b.y, height(b.x, b.z), 11, dt)
      if (far > 0.06) {
        const step = calm ? far : Math.min(far, Math.max(3.4, far * 1.7) * dt)
        b.x += (dx / far) * step
        b.z += (dz / far) * step
        b.phase += dt * 17
        b.stride = ease(b.stride, far > 0.4 ? 1 : 0, 9, dt)
        b.jump = Math.abs(Math.sin(b.phase)) * 0.14 * clamp(far)
        crowd.face(b, far > 0.5 ? Math.atan2(dx, dz) : camera.now.yaw, dt, 13)
        return
      }
      const star = chosen === b,
        beat = t * (star ? 7 : 5.4) + b.i * 1.3,
        hop = star || b.happy > 0 ? Math.abs(Math.sin(beat)) : 0
      b.happy = Math.max(0, (b.happy ?? 0) - dt)
      b.stride = ease(b.stride, 0, 9, dt)
      crowd.face(b, camera.now.yaw, dt, 7)
      b.jump = ease(b.jump, hop * (star ? 0.24 : 0.34), 22, dt)
      b.squeeze = 1 + Math.sin(t * 1.9 + b.i) * 0.024 + (hop - 0.5) * (hop ? 0.1 : 0)
      const up = star || b.happy > 0 || (t * 0.23 + b.i * 0.317) % 1 > 0.86
      b.right = ease(b.right, up ? -2.35 + Math.sin(t * 9 + b.i) * 0.4 : 0, 9, dt)
      if (b.hop > 0) {
        b.hop -= dt * 2.1
        b.jump += Math.sin(clamp(1 - b.hop) * Math.PI) * 0.6
      }
    }
  }
  /** Everybody comes. Who has to come from far away is quick. */
  function call() {
    if (here.length || crowd.bits.length < 24) return false
    for (const seat of front) {
      const b = crowd.bits.find((b) => b.i === seat.i)
      if (!b) continue
      Object.assign(b, { act: go(seat), keep: true, shown: Math.max(b.shown, 0.01), load: null, then: null, way: null, next: null, mode: 'still' })
      here.push(b)
    }
    state.halt = true
    return true
  }
  /** Back to their own business. */
  function leave() {
    chosen = null
    state.halt = false
    for (const b of here) {
      Object.assign(b, { act: null, keep: false, happy: 0, right: 0 })
      let best = null,
        low = 1e9
      for (const c of crowd.open) {
        const d = Math.hypot(c.x + 0.5 - b.x, c.z + 0.5 - b.z)
        if (d < low && c.steps.length) {
          low = d
          best = c
        }
      }
      b.cell = best
      crowd.stroll(b)
    }
    here = []
  }
  return {
    call,
    leave,
    team,
    /** The place of somebody from the team. */
    seat: (k) => front[k],
    /** The team, and the ones who stand behind it. */
    get here() {
      return here.length ? [...here, ...army.list.filter((b) => b.squad.first && b.z > -0.4 && b.shown === 1)] : []
    },
    who: (k) => here.find((b) => b.i === team[k]),
    set chosen(b) {
      chosen = b
    },
    happy(seconds = 2) {
      here.forEach((b, i) => (b.happy = seconds + (i % 5) * 0.12))
    },
  }
}
