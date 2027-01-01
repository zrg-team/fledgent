/**
 * The plan of the star system, from the sun outwards, as in the one we live in: small planets inside, then a belt of
 * stones, the giants, and the cold ones far outside. Who is further out needs longer for one round.
 */
Fl.orbits = {
  /** How big the sun is, and what stands on it, compared with how they are drawn. */
  SUN: 1.85,
  /** Where the stones are, and how wide their belt is. */
  BELT: [115.5, 3.2],
  // far: how far away from the sun. size: how big. year and day: seconds for one round, and for one turn. from: where it
  // is at the beginning, 0 is in front. tilt and node: how crooked its way is before there is order. lean: its axis.
  project: { far: 36.5, size: 0.78, year: 46, day: 30, from: 0.62, tilt: 0, node: 0, lean: 0 },
  nest: { far: 54, size: 0.56, year: 50, day: 26, from: 1.36, tilt: 0.13, node: 0.3, lean: 0.06 },
  skills: { far: 70, size: 0.62, year: 66, day: 44, from: 5.65, tilt: 0.16, node: 2.2, lean: 0.12 },
  grow: { far: 87, size: 0.68, year: 90, day: 32, from: 0.42, tilt: 0.09, node: 4.1, lean: 0.3 },
  credits: { far: 104, size: 0.6, year: 116, day: 36, from: 1.91, tilt: 0.12, node: 5.5, lean: 0.34 },
  running: { far: 134, size: 1.1, year: 160, day: 30, from: 5.76, tilt: 0.05, node: 1.2, lean: 0.06 },
  tasks: { far: 161.5, size: 0.96, year: 210, day: 34, from: 2.8, tilt: 0.07, node: 3.4, lean: 0.34 },
  memory: { far: 185, size: 0.82, year: 256, day: 40, from: 3.42, tilt: 0.06, node: 0.9, lean: 0.5 },
  sync: { far: 207, size: 0.82, year: 300, day: 38, from: 2.55, tilt: 0.08, node: 2.6, lean: 0.4 },
}
