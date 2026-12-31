/**
 * What goes wrong in the field before there is a project. People hammer at houses that lie on their roofs, small
 * fights break out where two of them want the same place, and everybody has another answer. When order comes by, they
 * notice it, and they say so.
 */
Fl.trouble = ({ army, crowd, ground, mess, talk, sparks, state, wave, flag, land, where, head }, { phone, calm }) => {
  const { random, clamp, TAU, turn } = Fl.math
  const { site } = land,
    r = random(33)
  const quarrels = [
    ['Who took my bricks?', 'What bricks? New session.'],
    ['Is this the roof?', 'It was the cellar this morning.'],
    ['Nobody told me!', 'It was in my other session.'],
    ['We use npm.', 'We use pnpm.', 'We use a stone.'],
    ['Done!', 'With what?', 'I forgot. But done!'],
    ['I built it twice, to be safe.', 'I tore it down twice, to be safe.'],
    ['Tests go next to the code.', 'No. In /tests.'],
    ['That wall was mine!', 'It was in the way.'],
    ['I fixed that yesterday.', 'I just fixed it back.'],
    ['Who is in charge here?', 'My harness.', 'No, mine.'],
    ['What are we building?', 'A shop.', 'I heard a ship.'],
    ['Did you read CLAUDE.md?', 'I only read AGENTS.md.'],
  ]
  const joins = ['Oh! Now I get it.', 'Finally, somebody with a plan.', 'Wait for me!', 'So THAT is the plan.', 'Follow the flag!', 'You could have said so.'],
    loses = ['Wait. What was I doing?', 'And … it is gone.', 'New session, who dis?', 'Come back! I had a question.', 'Where did everybody go?'],
    wakes = [
      'We were building a house?!', 'Same page. Literally.', 'Ah. THAT way up.', 'It IS a lake!', 'Sorry about your wall.', 'I know this. Why do I know this?',
      'One list. For all of us.', 'We want the same thing!', 'Hello, other harness.', 'So the roof goes on top.',
    ]
  const mixed = (list) => [...list].sort(() => r() - 0.5)
  /** One line after the other, so that two never say the same at once. */
  function one(list, b, more) {
    const said = talk.say(() => head(b, more.high), list[0], { sign: b.sign, ...more })
    if (said) list.push(list.shift())
    return said
  }

  // ---- Two who cannot agree ----------------------------------------------------------------------------------------
  let next = 1.6,
    at = 0,
    queue = []
  const later = (s, fn) => queue.push({ at: state.seconds + s, fn })
  const lost = (b) => !b.knows && b.led < 0 && b.shown >= 1
  function quarrel() {
    const lines = quarrels[at % quarrels.length],
      narrow = where.size()[0] < 700,
      by = narrow ? 1 : 0
    for (const [x, z] of mixed(mess.fights)) {
      // Around the flag and on the plot nobody argues.
      if (Math.hypot(x - site.x, z - site.z) < wave.far + 2 || Math.hypot(x - flag.x, z - flag.z) < flag.reach + 4) continue
      // Only those who stay there. Whoever carries something past is on the next roof before the answer comes.
      const near = army.list.filter((b) => lost(b) && (b.squad.kind === 'fight' || b.squad.kind === 'stand') && Math.hypot(b.x - x, b.z - z) < 5.5)
      if (near.length < 6) continue
      // A line goes up when an answer comes below it. Whoever has no room for that lets the others talk.
      const more = 54 * (narrow ? lines.length - 1 : 1),
        seen = near.map((b) => ({ b, p: where(head(b)) })).filter(({ p }) => p && !where.busy?.(p[0], p[1] - 44 - more, 200))
      if (seen.length < 4) continue
      // They stand far apart, so that everybody can be read, and it goes on the way one reads: from top to bottom, and in
      // a row from left to right.
      seen.sort((a, b) => a.p[by] - b.p[by])
      const row = (o) => Math.round(o.p[1] / 44),
        who = (lines.length > 2 ? [seen[0], seen[seen.length >> 1], seen.at(-1)] : [seen[0], seen.at(-1)]).sort((a, b) => row(a) - row(b) || a.p[0] - b.p[0]).map((o) => o.b)
      if (!talk.say(() => head(who[0]), lines[0], { sign: who[0].sign, ms: 3300, still: () => !who[0].knows })) continue
      who[0].hop = 1
      at++
      lines.slice(1).forEach((text, i) =>
        later(0.85 + i * 0.85, () => {
          // The answer is the joke. When this one has no room for it, somebody beside them says it. And when nobody has,
          // it comes from the front, and what was said before makes room.
          const say = (b, close) => b !== who[0] && lost(b) && talk.say(() => head(b), text, { sign: b.sign === who[0].sign ? (b.sign + 5) % 17 : b.sign, ms: 2900, close, still: () => !b.knows }),
            others = [who[i + 1], ...mixed(near)],
            front = narrow ? others : [...seen].sort((a, b) => b.p[1] - a.p[1]).map((o) => o.b),
            b = (narrow ? null : others.find((b) => say(b))) ?? front.find((b) => say(b, true))
          if (b) b.hop = 1
        }),
      )
      return true
    }
  }

  // ---- Those who hammer at the wrong place -------------------------------------------------------------------------
  const { wrecks } = mess
  function worker(b) {
    const w = wrecks[b.i % wrecks.length],
      a = r() * TAU,
      far = 2.6 + r() * 1.6,
      x = w.x + Math.cos(a) * far,
      z = w.z + Math.sin(a) * far
    if (!ground.stands(x, z)) return false
    const gone = Math.hypot(x - site.x, z - site.z)
    // The wave takes the hammer away, and then they go for a walk through their village.
    b.busy = true
    b.act = (_, dt, t) => {
      if (wave.far > gone) {
        b.act = null
        b.busy = false
        b.mode = 'stroll'
        b.hop = 1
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
        return
      }
      const beat = t * (5.5 + (b.i % 5) * 0.6) + b.i
      b.x = x
      b.z = z
      b.y = Math.max(-0.4, ground.at(x, z))
      b.mode = 'hammer'
      b.right = Math.max(0, Math.sin(beat)) * 1.5 - 0.5
      b.jump = Math.max(0, Math.sin(beat)) * 0.09
      b.squeeze = 1 - Math.max(0, -Math.sin(beat)) * 0.06
      b.stride = 0
      crowd.face(b, Math.atan2(w.x - x, w.z - z), dt)
    }
    return true
  }

  // ---- Clouds of dust with stars in them ---------------------------------------------------------------------------
  const clouds = mess.fights.slice(0, phone ? 5 : 8).map(([x, z], k) => ({ x, z, away: Math.hypot(x - site.x, z - site.z), k, on: 1 }))
  function fight(c, t) {
    const y = Math.max(0, ground.at(c.x, c.z)),
      s = c.on,
      q = turn([0.2, 1, 0.1], t * 2 + c.k)
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4 + t * (i & 1 ? 1.7 : -1.3),
        beat = Math.sin(t * 7 + i * 1.9 + c.k),
        far = (0.35 + (i % 4) * 0.3) * (1 + beat * 0.22),
        size = (0.62 + (i % 3) * 0.2 + beat * 0.12) * s
      sparks.box(c.x + Math.cos(a) * far, y + 0.55 + (i % 5) * 0.26 + beat * 0.1, c.z + Math.sin(a) * far, size, size, size, i % 3 ? '#e9e3ee' : '#cfc6da', { shine: 0, turn: q })
    }
    for (let i = 0; i < 5; i++) {
      const v = (t * 0.9 + i * 0.2 + c.k * 0.37) % 1,
        a = i * 2.51 + Math.floor(t * 0.9 + i * 0.2 + c.k * 0.37) * 1.7,
        size = 0.34 * Math.sin(v * Math.PI) * s
      sparks.box(c.x + Math.cos(a) * (0.7 + v * 1.7), y + 1.1 + v * 1.9 - v * v * 0.9, c.z + Math.sin(a) * (0.7 + v * 1.7), size, size, size, ['#ffd45c', '#ff7a5c', '#ffffff'][i % 3], { glow: 0.7, turn: turn([0.4, 1, 0.3], t * 6 + i) })
    }
  }

  // ---- Every picture -----------------------------------------------------------------------------------------------
  // The first thing one hears is that they do not agree. Only then somebody understands.
  let hired = 0,
    spoken = 4.6,
    crowdWas = 0,
    left = 0
  function frame({ t, dt }) {
    for (let i = queue.length - 1; i >= 0; i--) if (state.seconds >= queue[i].at) queue.splice(i, 1)[0].fn()
    // Whoever has arrived gets something to do that nobody needs.
    if (wave.far < 20 && hired < crowd.bits.length) {
      const b = crowd.bits[hired++]
      if (!b.act && !b.busy && b.i % 3 && !state.building) for (let i = 0; i < 8 && !worker(b); i++);
    }
    // Back in the field all of them start again.
    if (wave.far < 12 && left > 40) hired = 0
    left = wave.far
    for (const c of clouds) {
      c.on = clamp(c.on + (wave.far < c.away && (flag.x - c.x) ** 2 + (flag.z - c.z) ** 2 > (flag.reach + 0.6) ** 2 ? dt : -dt) * 3)
      if (c.on > 0.02 && !calm) fight(c, t)
    }
    // Dust behind those who run.
    if (flag.speed > 9 && !calm && r() < 0.5) {
      const b = (army.led.length ? army.led : army.list)[Math.floor(r() * (army.led.length || army.list.length))]
      if (b && b.stride > 0.8 && b.shown >= 1) sparks.smoke(b.x, b.y + 0.1, b.z)
    }
    if (state.quiet || calm) return
    const id = document.documentElement.dataset.at
    if (wave.runs && wave.far > 14 && state.seconds > spoken) {
      // They have just understood it.
      const b = mixed(army.squads.filter((s) => !s.islet && s.bearer.knows && state.seconds - s.bearer.since < 1.4))[0]?.bearer
      if (b && one(wakes, b, { cls: 'good', ms: 2500, high: 1 })) spoken = state.seconds + 0.34
      return
    }
    if (wave.far > 14 || (id !== 'top' && id !== 'apart') || state.building) return
    // Those who come to the flag, and those who are left behind.
    if (state.seconds > spoken && flag.speed > 2) {
      const more = army.led.length - crowdWas,
        b = more > 0 ? army.led.at(-1) : null
      if (b && r() < 0.5 && one(joins, b, { cls: 'good', ms: 1900 })) spoken = state.seconds + 1.7
      else if (more < 0) {
        const gone = army.list.find((o) => lost(o) && o.until > t + 0.6 && r() < 0.2)
        if (gone && one(loses, gone, { ms: 2100 })) spoken = state.seconds + 1.9
      }
    }
    crowdWas = army.led.length
    if (id === 'top' && state.seconds > next) {
      next = state.seconds + (quarrel() ? (phone ? 3.6 : 2.4) + r() : 0.3)
    }
  }
  return { frame, quarrel, more: () => later(0, quarrel) }
}
