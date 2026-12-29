/** The parts of a text that can be the name of a file, without the marks around them. */
export function namesIn(text: string) {
  return [...text.matchAll(/[^\s"'`()<>|[\]{},;*]{2,}/g)].flatMap((m) => {
    const name = m[0].replace(/[.:!?]+$/, '')
    const known = /[./\\]|^(?:docker|make)file$/i.test(name) && !/^https?:/i.test(name)
    return known ? [{ name, at: m.index }] : []
  })
}
