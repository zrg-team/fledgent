/**
 * The plan of the star system, from the sun outwards, as in the one we live in: small planets inside, then a belt of
 * stones, the giants, and the cold ones far outside. Who is further out needs longer for one round.
 */
Fl.orbits = {
  /** How big the sun is: its size, and the one of the project on it, compared with how they are drawn. */
  SUN: 1.85,
  /** Where the stones are, and how wide their belt is. */
  BELT: [99, 3.6],
  // far: how far away from the sun. size: how big. year and day: seconds for one round, and for one turn. from: where it
  // is at the beginning, 0 is in front. tilt and node: how crooked its way is before there is order. lean: its axis.
  tools: { far: 36, size: 0.54, year: 34, day: 26, from: 1.36, tilt: 0.13, node: 0.3, lean: 0.06 },
  skills: { far: 52, size: 0.68, year: 52, day: 44, from: 5.65, tilt: 0.16, node: 2.2, lean: 0.12 },
  grow: { far: 70, size: 0.78, year: 74, day: 32, from: 0.51, tilt: 0.09, node: 4.1, lean: 0.3 },
  credits: { far: 87, size: 0.64, year: 98, day: 36, from: 1.91, tilt: 0.12, node: 5.5, lean: 0.34 },
  running: { far: 121, size: 1.16, year: 148, day: 30, from: 5.76, tilt: 0.05, node: 1.2, lean: 0.06 },
  tasks: { far: 153, size: 0.98, year: 200, day: 34, from: 2.8, tilt: 0.07, node: 3.4, lean: 0.34 },
  memory: { far: 180, size: 0.84, year: 250, day: 40, from: 3.42, tilt: 0.06, node: 0.9, lean: 0.5 },
  sync: { far: 203, size: 0.84, year: 300, day: 38, from: 2.55, tilt: 0.08, node: 2.6, lean: 0.4 },
}
