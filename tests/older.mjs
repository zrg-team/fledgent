// A project as an older version of the app has left it.
import fs from 'node:fs'
import path from 'node:path'

/**
 * Until 0.16, Freehand was one feature for tools, servers and skills. A project from then does not say
 * how its sessions get servers and skills. `settings` is what it says about Freehand.
 */
export function older(state, id, settings = {}) {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
  const name = fs.readdirSync(state).find((file) => /\.(db|sqlite)$/.test(file))
  const db = new DatabaseSync(path.join(state, name))
  const agent = JSON.parse(db.prepare('select body from agents where id = ?').get(id).body)
  delete agent.settings.onDemand
  delete agent.settings.freehand
  Object.assign(agent.settings, settings)
  db.prepare('update agents set body = ? where id = ?').run(JSON.stringify(agent), id)
  db.close()
}
