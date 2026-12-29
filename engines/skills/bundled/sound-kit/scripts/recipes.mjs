/*
 * Effects to start from. Each one was tuned until a model that knows the names of sounds
 * recognised it. Copy what you need with `sound.mjs new NAME --kind effects --with coin,door`,
 * then make it fit: pitch, length, weight and room belong to the game, not to the recipe.
 */
export const recipes = {
  // ---------------------------------------------------------------- moving
  jump: {
    group: 'Moves',
    about: 'A quick hop upwards',
    length: 0.35,
    make(s) {
      const up = s.vary(1, 0.05)
      s.tone({
        wave: 'pulse25',
        hz: [
          [0, 250 * up],
          [0.35, 420 * up],
          [1, 830 * up],
        ],
        len: 0.2,
        env: [0.003, 0.2],
        gain: 0.42,
        below: 5200,
      })
      s.tone({
        hz: [
          [0, 250 * up],
          [0.35, 420 * up],
          [1, 830 * up],
        ],
        len: 0.21,
        env: [0.003, 0.21],
        gain: 0.5,
      })
      s.whoosh({ len: 0.2, hz: [900, 3600], top: 0.3, gain: 0.28 })
      s.thump({ from: 190, to: 90, long: 0.06, gain: 0.4 })
    },
  },
  land: {
    group: 'Moves',
    about: 'A soft landing on the ground',
    length: 0.35,
    make(s) {
      s.thump({ from: s.vary(150), to: 58, drop: 0.02, long: 0.16, gain: 1 })
      s.noise({
        color: 'pink',
        len: 0.16,
        env: [0.002, 0.15],
        filter: { kind: 'low', hz: [2200, 350] },
        gain: 0.8,
      })
      s.grains({
        at: 0.012,
        len: 0.14,
        rate: [90, 15],
        gain: 0.4,
        grain: (u) => ({ of: 'stone', hz: s.between(500, 1700), long: 0.02, gain: 0.35 * (1 - u) }),
      })
    },
  },
  'step-grass': {
    group: 'Moves',
    about: 'One step through grass',
    length: 0.45,
    level: 'soft',
    make(s) {
      const toe = s.vary(0.11, 0.12)
      s.thump({ from: s.vary(120), to: 66, long: 0.08, gain: 0.35 })
      for (const [at, len, hz, gain] of [
        [0, 0.13, 1500, 0.7],
        [toe, 0.2, 2600, 0.8],
      ]) {
        s.noise({
          at,
          color: 'white',
          len,
          env: [
            [0, 0],
            [0.3, 1],
            [1, 0],
          ],
          filter: { kind: 'band', hz: s.vary(hz, 0.12), q: 0.5 },
          gain: gain * 0.35,
        })
        s.grains({
          at,
          len,
          rate: [120, 420, 60],
          gain,
          grain: () => ({
            kind: 'noise',
            len: 0.007,
            env: [0.0005, 0.006],
            filter: { kind: 'band', hz: s.between(1100, 6500), q: 2 },
            gain: 0.9,
          }),
        })
      }
    },
  },
  'step-wood': {
    group: 'Moves',
    about: 'One step on a wooden floor',
    length: 0.35,
    level: 'soft',
    make(s) {
      const toe = s.vary(0.1, 0.12)
      for (const [at, hz, gain] of [
        [0, 128, 1],
        [toe, 176, 0.55],
      ]) {
        s.thump({ at, from: hz * 1.5, to: hz * 0.72, long: 0.09, gain: gain * 0.8 })
        s.hit({ at, of: 'wood', hz: s.vary(hz * 1.6, 0.07), hard: 0.35, long: 0.09, gain: gain * 0.7 })
        s.noise({
          at,
          len: 0.035,
          env: [0.001, 0.03],
          filter: { kind: 'band', hz: s.vary(1300, 0.1), q: 0.6 },
          gain: gain * 0.5,
        })
      }
      s.room({ mix: 0.2, decay: 0.5, size: 0.3, tone: 0.3 })
    },
  },
  'step-stone': {
    group: 'Moves',
    about: 'One step in a stone corridor',
    length: 0.35,
    level: 'soft',
    make(s) {
      const toe = s.vary(0.1, 0.12)
      for (const [at, gain] of [
        [0, 1],
        [toe, 0.5],
      ]) {
        s.thump({ at, from: 210, to: 110, long: 0.04, gain: gain * 0.5 })
        s.noise({
          at,
          len: 0.022,
          env: [0.0006, 0.021],
          filter: { kind: 'band', hz: s.vary(1900, 0.1), q: 0.7 },
          gain,
        })
        s.noise({
          at: at + 0.012,
          len: 0.07,
          env: [0.008, 0.06],
          filter: { kind: 'band', hz: s.vary(3400, 0.1), q: 0.6 },
          gain: gain * 0.22,
        })
      }
      s.room({ mix: 0.4, decay: 1.1, size: 0.6, tone: 0.55 })
    },
  },
  whoosh: {
    group: 'Moves',
    about: 'Something passes close by',
    length: 0.6,
    make(s) {
      s.whoosh({
        len: 0.5,
        hz: [
          [0, 380],
          [0.45, s.vary(2100)],
          [1, 420],
        ],
        q: 1.5,
        gain: 0.9,
        pan: [-0.5, 0.5],
      })
      s.whoosh({
        len: 0.45,
        hz: [
          [0, 1500],
          [0.5, 5200],
          [1, 1600],
        ],
        q: 0.9,
        gain: 0.3,
        pan: [-0.4, 0.4],
      })
    },
  },
  // ---------------------------------------------------------------- items
  coin: {
    group: 'Items',
    about: 'Two notes, a fourth apart',
    length: 0.9,
    make(s) {
      for (const [at, hz, gain] of [
        [0, 1174.7, 0.5],
        [0.075, 1568, 0.6],
      ]) {
        s.hit({ of: 'coin', at, hz, hard: 0.7, long: at ? 0.62 : 0.2, gain })
        s.tone({
          at,
          wave: 'pulse25',
          hz,
          len: at ? 0.4 : 0.075,
          env: [0.001, at ? 0.38 : 0.075],
          gain: gain * 0.34,
          below: 7000,
        })
      }
      s.hit({ of: 'metal', hz: s.vary(3100, 0.05), hard: 0.9, long: 0.12, gain: 0.1 })
      s.echo({ time: 0.11, feedback: 0.25, mix: 0.16 }).room({ mix: 0.1, decay: 0.5 })
    },
  },
  'power-up': {
    group: 'Items',
    about: 'A run upwards that opens into a chord',
    length: 1.6,
    stereo: true,
    make(s) {
      const row = [392, 493.9, 587.3, 784, 987.8, 1174.7, 1568]
      row.forEach((hz, i) => {
        s.tone({
          at: i * 0.062,
          wave: 'pulse25',
          hz,
          len: 0.16,
          env: [0.002, 0.05, 0.1],
          gain: 0.3,
          below: 6500,
          pan: (i / 6) * 0.8 - 0.4,
        })
        s.hit({
          at: i * 0.062,
          of: 'glass',
          hz,
          hard: 0.5,
          long: 0.35,
          gain: 0.3,
          pan: 0.4 - (i / 6) * 0.8,
        })
      })
      row
        .slice(3)
        .forEach((hz, i) =>
          s.tone({
            at: 0.44,
            wave: 'triangle',
            hz,
            len: 0.95,
            env: [0.01, 0.1, 0.8],
            vibrato: { hz: 6.5, cents: 14 },
            gain: 0.2,
            pan: i / 3 - 0.5,
          }),
        )
      s.grains({
        at: 0.42,
        len: 0.7,
        rate: [60, 8],
        gain: 0.5,
        grain: (u) => ({
          of: 'glass',
          hz: s.pick(row.slice(4)) * s.pick([1, 2]),
          long: 0.18,
          gain: 0.3 * (1 - u),
          pan: s.between(-0.9, 0.9),
        }),
      })
      s.room({ mix: 0.3, decay: 1.3, size: 0.5, tone: 0.7 })
    },
  },
  chest: {
    group: 'Items',
    about: 'A wooden chest opens and shines',
    length: 2,
    stereo: true,
    make(s) {
      s.hit({ of: 'metal', hz: s.vary(700), hard: 0.8, long: 0.1, gain: 0.35 })
      s.creak({ at: 0.12, len: 0.42, hz: [60, 120, 170], gain: 0.4 })
      s.hit({ at: 0.55, of: 'wood', hz: 190, long: 0.14, gain: 0.5 })
      ;[523.3, 659.3, 784, 1046.5, 1318.5, 1568].forEach((hz, i) =>
        s.hit({ at: 0.6 + i * 0.07, of: 'bell', hz, hard: 0.4, long: 1, gain: 0.22, pan: i / 3 - 0.8 }),
      )
      s.grains({
        at: 0.65,
        len: 0.9,
        rate: [50, 10],
        gain: 0.4,
        grain: (u) => ({
          of: 'glass',
          hz: s.between(2200, 6500),
          long: 0.15,
          gain: 0.3 * (1 - u),
          pan: s.between(-0.9, 0.9),
        }),
      })
      s.room({ mix: 0.35, decay: 1.6, size: 0.6 })
    },
  },
  magic: {
    group: 'Items',
    about: 'A spell gathers and flies off',
    length: 1.6,
    stereo: true,
    make(s) {
      s.tone({
        hz: [
          [0, 300],
          [0.5, 620],
          [1, 1500],
        ],
        len: 0.7,
        env: [
          [0, 0],
          [0.8, 1],
          [1, 0],
        ],
        fm: { ratio: 3.01, index: [0.5, 5] },
        vibrato: { hz: 11, cents: 60 },
        gain: 0.4,
      })
      s.whoosh({
        len: 0.9,
        hz: [
          [0, 500],
          [0.75, 4500],
          [1, 1200],
        ],
        top: 0.75,
        q: 1.8,
        gain: 0.5,
      })
      s.grains({
        len: 1.1,
        rate: [20, 90, 20],
        gain: 0.5,
        grain: () => ({
          of: 'glass',
          hz: s.pick([1046.5, 1318.5, 1568, 2093, 2637]) * s.pick([1, 2]),
          long: 0.2,
          gain: 0.35,
          pan: s.between(-0.9, 0.9),
        }),
      })
      s.echo({ time: 0.17, feedback: 0.4, mix: 0.3 }).room({
        mix: 0.4,
        decay: 1.8,
        size: 0.7,
        tone: 0.7,
      })
    },
  },
  // ---------------------------------------------------------------- fights
  punch: {
    group: 'Fights',
    about: 'A fist lands',
    length: 0.4,
    level: 'loud',
    make(s) {
      s.thump({ from: s.vary(230), to: 62, drop: 0.022, long: 0.18, gain: 1.1 })
      s.noise({ len: 0.09, env: [0.001, 0.085], filter: { kind: 'low', hz: [4200, 500] }, gain: 0.9 })
      s.hit({ at: 0.004, of: 'skin', hz: s.vary(210), long: 0.07, hard: 0.7, gain: 0.7 })
      s.noise({
        at: 0.012,
        len: 0.05,
        env: [0.002, 0.045],
        filter: { kind: 'band', hz: 1400, q: 0.8 },
        gain: 0.5,
      })
      s.drive(0.35)
    },
  },
  stomp: {
    group: 'Fights',
    about: 'A small enemy gets flat',
    length: 0.45,
    level: 'loud',
    make(s) {
      s.thump({ from: s.vary(210), to: 60, drop: 0.03, long: 0.2, gain: 1 })
      s.noise({
        color: 'pink',
        len: 0.2,
        env: [0.001, 0.19],
        filter: { kind: 'low', hz: [3600, 240], q: 1.2 },
        gain: 0.9,
      })
      s.grains({
        at: 0.01,
        len: 0.16,
        rate: [260, 40],
        gain: 0.8,
        grain: () => {
          const hz = s.between(260, 900)
          return { kind: 'tone', hz: [hz, hz * 0.5], len: 0.03, env: [0.001, 0.028], gain: 0.5 }
        },
      })
      s.tone({ at: 0.12, hz: [260, s.vary(880)], len: 0.08, env: [0.004, 0.07], gain: 0.35 })
      s.drive(0.2)
    },
  },
  sword: {
    group: 'Fights',
    about: 'Two blades meet',
    length: 1.4,
    make(s) {
      s.whoosh({ len: 0.16, hz: [900, 4200], top: 0.9, gain: 0.35 })
      for (const [at, hz, long, gain] of [
        [0.13, 1370, 0.75, 0.5],
        [0.131, 2140, 0.5, 0.45],
        [0.134, 3290, 0.32, 0.35],
      ])
        s.tone({
          at,
          hz: s.vary(hz, 0.03),
          len: long,
          env: [0.0005, long],
          fm: { ratio: 2.73, index: [2.6, 0.5] },
          gain,
        })
      s.noise({
        at: 0.129,
        len: 0.09,
        env: [0.0005, 0.085],
        filter: { kind: 'high', hz: 2800 },
        gain: 0.9,
      })
      s.noise({
        at: 0.15,
        len: 0.35,
        env: [0.02, 0.3],
        filter: { kind: 'band', hz: [5200, 7600], q: 3 },
        gain: 0.35,
      })
      s.room({ mix: 0.22, decay: 0.9, size: 0.4, tone: 0.7 })
    },
  },
  laser: {
    group: 'Fights',
    about: 'A ray gun',
    length: 0.45,
    make(s) {
      s.tone({
        wave: 'saw',
        hz: [
          [0, s.vary(2600)],
          [0.3, 760],
          [1, 130],
        ],
        len: 0.28,
        env: [0.001, 0.27],
        unison: { count: 3, cents: 18 },
        gain: 0.5,
        filter: { hz: [7500, 900], q: 1.4 },
      })
      s.tone({
        hz: [
          [0, 3400],
          [0.3, 900],
          [1, 160],
        ],
        len: 0.22,
        env: [0.001, 0.21],
        fm: { ratio: 1.5, index: [6, 1] },
        gain: 0.35,
      })
      s.noise({ len: 0.03, env: [0.001, 0.028], gain: 0.3 })
      s.echo({ time: 0.09, feedback: 0.3, mix: 0.2 })
    },
  },
  explosion: {
    group: 'Fights',
    about: 'A big one, with debris',
    length: 2.8,
    level: 'loud',
    stereo: true,
    make(s) {
      s.noise({ len: 0.06, env: [0.0008, 0.055], gain: 0.8 })
      s.thump({ from: 130, to: 30, drop: 0.1, long: 1.1, gain: 1.3 })
      for (const pan of [-0.6, 0.6]) {
        s.noise({
          color: 'brown',
          len: 2.4,
          env: [0.004, 0.12, 2.2],
          filter: {
            kind: 'low',
            hz: [
              [0, 6500],
              [0.12, 1700],
              [1, 160],
            ],
            q: 0.7,
          },
          gain: 1.6,
          pan,
        })
        s.noise({
          color: 'pink',
          len: 1.2,
          env: [0.002, 0.05, 1.1],
          filter: { kind: 'low', hz: [9000, 500] },
          gain: 0.8,
          pan,
        })
      }
      s.grains({
        at: 0.15,
        len: 1.8,
        rate: [70, 6],
        gain: 0.5,
        grain: (u) => ({
          of: 'stone',
          hz: s.between(300, 1900),
          long: 0.05,
          gain: 0.5 * (1 - u),
          pan: s.between(-0.9, 0.9),
        }),
      })
      s.drive(0.5).room({ mix: 0.3, decay: 1.9, size: 0.9, tone: 0.3 })
    },
  },
  growl: {
    group: 'Fights',
    about: 'A large animal warns',
    length: 1.6,
    make(s) {
      const move = s.vary(1, 0.08)
      s.throat({
        hz: [
          [0, 49 * move],
          [0.35, 82 * move],
          [1, 32],
        ],
        vowel: 'ao',
        len: 1.4,
        env: [
          [0, 0],
          [0.1, 0.8],
          [0.4, 1],
          [0.75, 0.7],
          [1, 0],
        ],
        rough: 2.4,
        breath: 0.1,
        tremolo: { hz: 34.5, depth: 0.6 },
        gain: 1,
      })
      s.creak({
        hz: [
          [0, 28],
          [0.4, 41 * move],
          [1, 24],
        ],
        len: 1.4,
        rough: 0.5,
        body: [210, 420, 760, 1500, 2400],
        env: [
          [0, 0],
          [0.15, 1],
          [0.6, 0.8],
          [1, 0],
        ],
        above: 60,
        gain: 0.55,
      })
      s.noise({
        color: 'pink',
        len: 1.4,
        env: [
          [0, 0],
          [0.3, 1],
          [1, 0],
        ],
        filter: { kind: 'band', hz: [500, 1100, 420], q: 0.8 },
        tremolo: { hz: 34.5, depth: 0.8 },
        gain: 0.37,
      })
      s.drive(0.64).room({ mix: 0.14, decay: 0.8, size: 0.4, tone: 0.3 })
    },
  },
  // ---------------------------------------------------------------- the world
  door: {
    group: 'World',
    about: 'An old wooden door creaks and falls shut',
    length: 2,
    make(s) {
      const slow = s.vary(1, 0.12)
      s.hit({ of: 'metal', hz: s.vary(900), hard: 0.9, long: 0.07, gain: 0.25 })
      s.creak({
        at: 0.08,
        len: 1.15,
        hz: [
          [0, 95 * slow],
          [0.2, 210 * slow],
          [0.42, 260 * slow],
          [0.6, 190 * slow],
          [0.8, 330 * slow],
          [1, 380 * slow],
        ],
        rough: 0.12,
        body: [540, 1080, 1640, 2250, 3350],
        env: [
          [0, 0],
          [0.1, 0.8],
          [0.35, 1],
          [0.5, 0.35],
          [0.7, 0.9],
          [1, 0],
        ],
        gain: 0.75,
      })
      s.thump({ at: 1.3, from: 170, to: 58, drop: 0.03, long: 0.22, gain: 0.75 })
      s.hit({ at: 1.3, of: 'wood', hz: 105, long: 0.3, hard: 0.7, gain: 0.8 })
      s.hit({ at: 1.302, of: 'wood', hz: 236, long: 0.16, hard: 0.9, gain: 0.6 })
      s.noise({
        at: 1.3,
        len: 0.2,
        env: [0.001, 0.18],
        filter: { kind: 'band', hz: [1900, 420], q: 0.5 },
        gain: 1.2,
      })
      s.hit({ at: 1.35, of: 'metal', hz: s.vary(480), long: 0.1, gain: 0.2 })
      s.room({ mix: 0.25, decay: 0.8, size: 0.4, tone: 0.35 })
    },
  },
  glass: {
    group: 'World',
    about: 'A window breaks',
    length: 1.6,
    stereo: true,
    make(s) {
      s.noise({ len: 0.06, env: [0.0004, 0.055], filter: { kind: 'high', hz: 1500 }, gain: 1.1 })
      s.hit({ of: 'stone', hz: 640, hard: 1, long: 0.05, gain: 0.6 })
      const shard = (from, to, long) => () => ({
        kind: 'tone',
        hz: s.between(from, to),
        len: long * (0.4 + s.rnd()),
        env: [0.0004, long * (0.4 + s.rnd())],
        fm: { ratio: 2.41, index: [1.8, 0.2] },
        gain: 0.5,
        pan: s.between(-0.8, 0.8),
      })
      s.grains({ len: 0.16, rate: 420, gain: 0.7, grain: shard(1800, 9000, 0.09) })
      s.grains({
        at: 0.1,
        len: 1.2,
        rate: [
          [0, 110],
          [0.35, 45],
          [1, 5],
        ],
        gain: 0.55,
        grain: shard(2300, 8200, 0.12),
      })
      s.grains({
        at: 0.02,
        len: 1,
        rate: [160, 12],
        gain: 0.5,
        grain: () => ({
          kind: 'noise',
          len: 0.008,
          env: [0.0004, 0.007],
          filter: { kind: 'high', hz: s.between(3000, 8000) },
          gain: 0.8,
          pan: s.between(-0.8, 0.8),
        }),
      })
      s.room({ mix: 0.12, decay: 0.5, size: 0.3, tone: 0.8 })
    },
  },
  splash: {
    group: 'World',
    about: 'Something falls into water',
    length: 1.3,
    make(s) {
      s.thump({ from: 150, to: 62, drop: 0.05, long: 0.22, gain: 0.7 })
      s.noise({
        len: 0.2,
        env: [0.004, 0.19],
        filter: { kind: 'band', hz: [1800, 900], q: 0.4 },
        gain: 0.9,
      })
      s.noise({
        color: 'white',
        at: 0.05,
        len: 1,
        env: [0.05, 0.1, 0.8],
        filter: {
          kind: 'band',
          hz: [
            [0, 1500],
            [0.2, 3400],
            [1, 1700],
          ],
          q: 0.45,
        },
        gain: 0.55,
      })
      s.grains({
        at: 0.06,
        len: 1.1,
        rate: [240, 20],
        gain: 0.8,
        grain: () => ({
          kind: 'noise',
          len: 0.02,
          env: [0.002, 0.018],
          filter: { kind: 'band', hz: s.between(900, 5200), q: 2.5 },
          gain: 0.7,
        }),
      })
      s.grains({
        at: 0.12,
        len: 0.9,
        rate: [30, 8],
        gain: 0.4,
        grain: () => {
          const hz = s.between(380, 1100)
          return {
            kind: 'tone',
            hz: [hz, hz * s.between(1.2, 1.6)],
            len: 0.04,
            env: [0.004, 0.035],
            gain: 0.4,
          }
        },
      })
      s.room({ mix: 0.15, decay: 0.6, size: 0.3 })
    },
  },
  bubble: {
    group: 'World',
    about: 'One bubble rises',
    length: 0.3,
    level: 'soft',
    make(s) {
      const hz = s.vary(430, 0.15)
      s.tone({
        hz: [
          [0, hz],
          [0.4, hz * 1.25],
          [1, hz * 2.4],
        ],
        len: 0.11,
        env: [0.004, 0.105],
        gain: 0.7,
      })
      s.tone({ at: 0.09, hz: [hz * 1.5, hz * 2.8], len: 0.06, env: [0.003, 0.055], gain: 0.3 })
    },
  },
  thunder: {
    group: 'World',
    about: 'Thunder that rolls away',
    length: 6,
    stereo: true,
    make(s) {
      for (const pan of [-0.7, 0.7]) {
        s.noise({
          color: 'brown',
          len: 5.5,
          env: [
            [0, 0],
            [0.02, 1],
            [0.12, 0.45],
            [0.2, 0.9],
            [0.34, 0.35],
            [0.45, 0.6],
            [1, 0],
          ],
          filter: {
            kind: 'low',
            hz: [
              [0, 2600],
              [0.1, 700],
              [1, 90],
            ],
          },
          gain: 2,
          pan,
        })
        s.noise({
          color: 'white',
          len: 0.5,
          env: [0.003, 0.03, 0.45],
          filter: { kind: 'low', hz: [7000, 600] },
          gain: 0.35,
          pan,
        })
      }
      s.grains({
        at: 0.02,
        len: 0.5,
        rate: 60,
        gain: 0.6,
        grain: () => ({
          kind: 'noise',
          len: 0.03,
          env: [0.001, 0.028],
          filter: { kind: 'band', hz: s.between(700, 4000), q: 0.8 },
          pan: s.between(-0.8, 0.8),
        }),
      })
      s.drive(0.4).room({ mix: 0.5, decay: 3.5, size: 1, tone: 0.2 })
    },
  },
  // ---------------------------------------------------------------- loops
  engine: {
    group: 'Loops',
    about: 'A car engine that idles',
    length: 4,
    loop: true,
    make(s) {
      s.motor({
        rpm: 930,
        cylinders: 4,
        load: 0.4,
        rattle: 1.3,
        pipe: [66, 132, 205, 345, 600, 1130],
        gain: 1,
      })
      s.noise({ color: 'brown', filter: { kind: 'low', hz: 220 }, gain: 0.7 })
      s.noise({
        color: 'pink',
        filter: { kind: 'band', hz: 1800, q: 0.5 },
        tremolo: { hz: 31, depth: 0.7 },
        gain: 0.12,
      })
    },
  },
  wind: {
    group: 'Loops',
    about: 'Wind around a corner',
    length: 12,
    loop: true,
    stereo: true,
    level: 'bed',
    make(s) {
      for (const pan of [-0.7, 0.7]) {
        s.noise({
          color: 'pink',
          filter: { kind: 'band', hz: s.drift(260, 760, 4), q: 2.4 },
          swell: s.drift(0.3, 1, 4),
          gain: 1,
          pan,
        })
        s.noise({
          color: 'pink',
          filter: { kind: 'low', hz: s.drift(200, 500, 3) },
          swell: s.drift(0.5, 1, 3),
          gain: 0.8,
          pan,
        })
      }
    },
  },
  rain: {
    group: 'Loops',
    about: 'Steady rain on leaves and ground',
    length: 10,
    loop: true,
    stereo: true,
    level: 'bed',
    make(s) {
      for (const pan of [-0.8, 0.8])
        s.noise({
          color: 'pink',
          filter: { kind: 'band', hz: s.drift(1900, 2700, 3), q: 0.3 },
          swell: s.drift(0.8, 1, 3),
          gain: 0.34,
          pan,
        })
      s.grains({
        rate: 420,
        gain: 0.8,
        grain: () => ({
          kind: 'noise',
          len: 0.007,
          env: [0.0004, 0.0065],
          filter: { kind: 'band', hz: s.between(1800, 9000), q: 2.4 },
          gain: 0.9 * s.rnd(),
          pan: s.between(-1, 1),
        }),
      })
      s.grains({
        rate: 22,
        gain: 0.7,
        grain: () => {
          const hz = s.between(900, 2600)
          return {
            kind: 'tone',
            hz: [hz, hz * 1.35],
            len: 0.022,
            env: [0.001, 0.02],
            gain: 0.35,
            pan: s.between(-0.9, 0.9),
          }
        },
      })
      s.grains({
        rate: 14,
        gain: 0.7,
        grain: () => ({
          of: 'stone',
          hz: s.between(420, 1300),
          long: 0.02,
          gain: 0.4,
          pan: s.between(-0.9, 0.9),
        }),
      })
    },
  },
  fire: {
    group: 'Loops',
    about: 'A camp fire',
    length: 10,
    loop: true,
    stereo: true,
    level: 'bed',
    make(s) {
      for (const pan of [-0.5, 0.5])
        s.noise({
          color: 'brown',
          filter: { kind: 'low', hz: s.drift(300, 700, 9) },
          swell: s.drift(0.4, 1, 11),
          gain: 0.9,
          pan,
        })
      s.grains({
        rate: s.drift(8, 40, 6),
        gain: 1,
        grain: () => ({
          kind: 'noise',
          len: 0.009,
          env: [0.0004, 0.008],
          filter: { kind: 'band', hz: s.between(900, 6500), q: 1.4 },
          gain: 0.9 * s.rnd() ** 2,
          pan: s.between(-0.6, 0.6),
        }),
      })
      s.grains({
        rate: 1.6,
        gain: 1.2,
        grain: () => ({
          of: 'wood',
          hz: s.between(700, 1900),
          hard: 1,
          long: 0.025,
          gain: 0.7,
          pan: s.between(-0.5, 0.5),
        }),
      })
    },
  },
  forest: {
    group: 'Loops',
    about: 'Wind in the leaves and birds far away',
    length: 14,
    loop: true,
    stereo: true,
    level: 'bed',
    make(s) {
      for (const pan of [-0.75, 0.75]) {
        s.noise({
          color: 'pink',
          filter: { kind: 'low', hz: s.drift(260, 900, 3), q: 0.6 },
          swell: s.drift(0.45, 1, 3),
          gain: 0.7,
          pan,
        })
        s.noise({
          color: 'white',
          filter: { kind: 'band', hz: s.drift(3200, 5600, 4), q: 0.6 },
          swell: s.drift(0.05, 0.5, 5),
          gain: 0.16,
          pan,
        })
      }
      // Each bird has its own song and its own tree: time, start and end of each note.
      const birds = [
        {
          pan: -0.6,
          gain: 0.1,
          base: 3300,
          song: [
            [0, 1.0, 1.25],
            [0.11, 1.3, 1.05],
            [0.22, 1.0, 1.25],
            [0.33, 1.3, 1.05],
          ],
        },
        {
          pan: 0.55,
          gain: 0.075,
          base: 4300,
          song: [
            [0, 1.2, 0.9],
            [0.16, 1.2, 0.88],
            [0.32, 1.22, 0.86],
            [0.48, 0.95, 1.3],
          ],
        },
        {
          pan: 0.1,
          gain: 0.05,
          base: 2500,
          song: [
            [0, 1, 1.02],
            [0.3, 0.84, 0.85],
          ],
        },
      ]
      for (const b of birds)
        for (let at = s.between(0.3, 2.5); at < s.length - 1.4; at += s.between(2.2, 4.6))
          for (const [t, a, z] of b.song)
            s.tone({
              at: at + t,
              hz: [b.base * a, b.base * z],
              len: 0.09,
              env: [0.012, 0.03, 0.05],
              fm: { ratio: 2, index: 0.5 },
              vibrato: { hz: 34, cents: 45 },
              gain: b.gain * s.vary(1, 0.2),
              pan: b.pan,
            })
      s.room({ mix: 0.35, decay: 1.6, size: 0.9, tone: 0.6 })
    },
  },
  space: {
    group: 'Loops',
    about: 'The hum of a space ship',
    length: 12,
    loop: true,
    stereo: true,
    level: 'bed',
    make(s) {
      for (const [hz, pan] of [
        [55, -0.4],
        [82.4, 0.4],
        [110.3, 0],
      ])
        s.tone({
          wave: 'saw',
          hz,
          unison: { count: 3, cents: 8 },
          filter: { hz: s.drift(140, 420, 3), q: 1.3 },
          gain: 0.5,
          pan,
        })
      for (const pan of [-0.8, 0.8])
        s.noise({
          color: 'pink',
          filter: { kind: 'band', hz: s.drift(300, 900, 3), q: 0.8 },
          gain: 0.35,
          pan,
        })
      s.room({ mix: 0.4, decay: 3, size: 1, tone: 0.3 })
    },
  },
  // ---------------------------------------------------------------- apps and menus
  click: {
    group: 'Interface',
    about: 'A small dry button',
    length: 0.12,
    level: 'soft',
    make(s) {
      s.hit({ of: 'plastic', hz: s.vary(1650, 0.03), hard: 1, long: 0.022, gain: 0.7 })
      s.noise({
        len: 0.006,
        env: [0.0004, 0.005],
        filter: { kind: 'band', hz: 3800, q: 0.9 },
        gain: 0.7,
      })
      s.hit({ at: 0.028, of: 'plastic', hz: s.vary(2100, 0.03), hard: 0.9, long: 0.016, gain: 0.32 })
    },
  },
  select: {
    group: 'Interface',
    about: 'A warm wooden tap with a note in it',
    length: 0.25,
    level: 'soft',
    make(s) {
      s.hit({ of: 'wood', hz: 784, hard: 0.75, long: 0.09, gain: 0.6 })
      s.tone({ hz: 1174.7, len: 0.09, env: [0.001, 0.085], gain: 0.22 })
      s.hit({ at: 0.001, of: 'plastic', hz: s.vary(2300, 0.03), hard: 1, long: 0.02, gain: 0.25 })
      s.room({ mix: 0.05, decay: 0.25, size: 0.1 })
    },
  },
  success: {
    group: 'Interface',
    about: 'Done: two warm notes, a fifth up',
    length: 0.9,
    level: 'soft',
    make(s) {
      for (const [at, hz, gain] of [
        [0, 659.3, 0.5],
        [0.12, 987.8, 0.6],
      ]) {
        s.tone({ at, hz, len: 0.6, env: [0.004, 0.55], fm: { ratio: 3, index: [0.9, 0] }, gain })
        s.hit({ at, of: 'glass', hz: hz * 2, hard: 0.3, long: 0.3, gain: gain * 0.25 })
      }
      s.room({ mix: 0.18, decay: 0.8, size: 0.3, tone: 0.7 })
    },
  },
  error: {
    group: 'Interface',
    about: 'No: two low notes that step down, never shrill',
    length: 0.6,
    level: 'soft',
    make(s) {
      for (const [at, hz] of [
        [0, 233.1],
        [0.13, 185],
      ])
        s.tone({
          at,
          wave: 'triangle',
          hz,
          len: 0.22,
          env: [0.004, 0.06, 0.15],
          fm: { ratio: 1, index: [2.2, 0.4] },
          gain: 0.6,
          below: 2600,
        })
      s.room({ mix: 0.08, decay: 0.4, size: 0.2 })
    },
  },
  message: {
    group: 'Interface',
    about: 'A message came in',
    length: 1,
    level: 'soft',
    make(s) {
      ;[
        [0, 1046.5, 0.45],
        [0.09, 1568, 0.5],
        [0.18, 1318.5, 0.35],
      ].forEach(([at, hz, gain]) => {
        s.hit({ at, of: 'glass', hz, hard: 0.35, long: 0.5, gain })
        s.tone({ at, hz, len: 0.35, env: [0.003, 0.33], gain: gain * 0.4 })
      })
      s.room({ mix: 0.2, decay: 1, size: 0.4, tone: 0.7 })
    },
  },
}
