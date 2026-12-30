/** The colors that a program has set stand before all rows. */
const colors = /^(?:\x1b\](?:4|1[01]?[0-2]|104)(?:;[^\x07\x1b]*)?\x07)*/
/** Shorter pictures are there at once anyway. */
const least = 60_000

/**
 * The end of the picture of a terminal, with its screen and some rows above it. It is all that can be
 * seen at first, and a long session has fifty times as much. Every row is drawn on its own and ends with
 * a new line, see `engines/term/src/paint.rs`, so the picture can begin with any of them.
 */
export function newest(picture: string, rows: number) {
  if (picture.length < least) return picture
  let at = picture.length
  // A program can use a second page, which is drawn after the first one.
  for (let left = rows * 5; left > 0; left--) {
    at = picture.lastIndexOf('\r\n', at - 1)
    if (at < 0) return picture
  }
  return colors.exec(picture)![0] + picture.slice(at + 2)
}
