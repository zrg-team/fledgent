// A profile in the folder of a project, as every client got one before the files of a project had a
// place. Who has one keeps it, and nobody gets a new one.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

/** `a` is the project as the page sees it. The next change of the project, or `install`, writes its text. */
export function oldProfiles(state, { id, root, profiles }, ...clients) {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
  const text = 'A profile from before.\n',
    sum = createHash('sha256').update(text).digest('hex')
  const db = new DatabaseSync(path.join(state, 'agents.db'))
  const body = JSON.parse(db.prepare('select body from agents where id = ?').get(id).body)
  for (const client of clients) {
    const file = path.join(root, profiles[client].path)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
    body.profiles = { ...body.profiles, [client]: sum }
  }
  body.version++
  db.prepare('update agents set body = ? where id = ?').run(JSON.stringify(body), id)
  db.close()
}
