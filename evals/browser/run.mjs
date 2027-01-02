// Does a session that Fledgent starts still work in the browser of its client? The real clients of this
// computer start with the options of each mode. This needs the settings and the browser of the person who
// runs it. No setting is changed, and only a page of this script is opened.
//
// Codex gets a stand-in for its model, opens a blank tab and closes it. Claude Code asks a model whether each
// step is safe, so no stand-in can take its place: with --ask it uploads a file to the page, on your plan.
//
//   npm run eval browser
//   npm run eval browser -- --ask
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { older } from '../../tests/older.mjs'
import { find, model, run } from '../client.mjs'
import { built, home } from '../home.mjs'

const { values } = parseArgs({
  options: {
    client: { type: 'string' },
    ask: { type: 'boolean' },
    model: { type: 'string', default: 'haiku' },
  },
})
const toolsOf = (r) =>
  r.tools ?? r.input?.flatMap((x) => (x.type === 'additional_tools' ? x.tools : [])) ?? []
const modes = { 'from before (chosen)': 'chosen', 'MCP & Skills on': 'on', 'MCP & Skills off': 'off' }

/** Each one says in the end what it has seen, and `works` is what has to be in there. */
const clients = {
  codex: {
    works: 'OPENED about:blank',
    async session(plan, start) {
      const call = (id, code) => ({
        id,
        code: `text(JSON.stringify(await tools.mcp__node_repl__js({ title: 'Checking the browser', code: ${JSON.stringify(code)} })))`,
      })
      // What the instructions of the session say, as a model would take it from there.
      const told = (r) => {
        const line = /Begin once per session with: (.*?\)\)\))\./.exec(JSON.stringify(r))?.[1]
        return line ? JSON.parse(`"${line}"`) : 'nodeRepl.write("NOTHING IS SAID ABOUT THE BROWSER")'
      }
      const tab = `const browser = await agent.browsers.getDefault(); const tab = await browser.tabs.new(); const at = await tab.url(); await tab.close(); nodeRepl.write('OPENED ' + at)`
      const steps = [
        // Its servers start beside the first request.
        () => ({ id: 'wait', name: 'sleep', namespace: 'clock', input: { duration_ms: 9000 } }),
        (r) => call('list', told(r)),
        () => call('tab', tab),
      ]
      const seen = []
      const { url, close } = await model(seen, (r) =>
        toolsOf(r).length ? steps.shift()?.(r) : undefined,
      )
      const standin = `{name="Standin",base_url="${url}/v1",wire_api="responses"}`
      const at = plan.run.indexOf('exec') + 1
      plan.run.splice(at, 0, '--ephemeral', '--skip-git-repo-check', '--sandbox', 'read-only')
      plan.run.splice(
        at,
        0,
        '-c',
        'model_provider="standin"',
        '-c',
        `model_providers.standin=${standin}`,
      )
      const said = await start(plan)
      close()
      return JSON.stringify(seen.filter((r) => toolsOf(r).length).at(-1)?.input ?? said)
    },
  },
  claude: {
    asks: true,
    works: 'GOT cover.txt 5',
    async session(plan, start) {
      const field = `<input type="file" aria-label="Cover" onchange="p.textContent='GOT '+this.files[0].name+' '+this.files[0].size">`
      const page = http.createServer((_, answer) =>
        answer
          .writeHead(200, { 'content-type': 'text/html' })
          .end(`<title>Upload</title><h1>Upload</h1><p id="p">nothing yet</p>${field}`),
      )
      await new Promise((done) => page.listen(0, '127.0.0.1', done))
      const file = path.join(plan.cwd, 'cover.txt')
      fs.writeFileSync(file, 'hello')
      plan.input = `This is a test on a local page of mine. Use only the claude-in-chrome tools, and load them with ToolSearch first.
1. Call tabs_context_mcp with createIfEmpty true. 2. Open http://127.0.0.1:${page.address().port}/ in that tab. 3. Find the file input with read_page and filter all. 4. Call file_upload once with the path ${file} 5. Read the text of the page. 6. Close the tab.
Do not try a failed upload again. Answer with one line: the exact result of file_upload, and the text below the heading.`
      plan.run.push('--chrome', '--no-session-persistence', '--model', values.model)
      plan.run.push('--allowedTools', 'mcp__claude-in-chrome')
      const said = await start(plan)
      page.closeAllConnections()
      page.close()
      return said
    },
  },
}
const rows = []
for (const name of values.client ? [values.client] : Object.keys(clients)) {
  const how = clients[name]
  if (!how) throw new Error(`${name} has no browser of its own`)
  if (!find(name) || (how.asks && !values.ask)) {
    console.log(find(name) ? `${name} only runs with --ask` : `${name} is not on this computer`)
    continue
  }
  for (const [mode, set] of Object.entries(modes)) {
    const h = home()
    const root = h.dir('shop')
    const env = { ...process.env, FLEDGENT_HOME: h.dir('state') }
    // A session that runs this leaves its own variables.
    const left =
      /^(FLEDGENT_(?!HOME$)|FREEHAND_|CLAUDE(?!_CONFIG_DIR$|_CODE_GIT)|CODEX_(?!HOME$)|BASH_ENV$|CHERE)/
    for (const key of Object.keys(env)) if (left.test(key)) delete env[key]
    const app = (args, more) => run(built('app'), args, root, { ...env, ...more })
    const id = JSON.parse(await app(['init', '--name', 'shop']))
    if (set === 'chosen') older(env.FLEDGENT_HOME, id, { freehand: true })
    else {
      await app(['on-demand', set])
      await app(['freehand', 'on'])
    }
    const plan = JSON.parse(
      await app(['run', '--client', name, '--task', 'say ok'], { FLEDGENT_PLAN: 'pipe' }),
    )
    const own = { ...env, ...plan.env }
    for (const key of Object.keys(own)) if (own[key] === null) delete own[key]
    const start = ({ run: [file, ...args], cwd, input }) => run(file, args, cwd, own, input, 90)
    const said = await how.session(plan, start)
    const works = said.includes(how.works)
    rows.push({ client: name, mode, browser: works ? 'works' : 'FAILS' })
    if (!works) console.log(`${name}, ${mode}: ${said.slice(-1500)}`)
    h.end()
  }
}
console.table(rows)
process.exitCode = rows.some((r) => r.browser !== 'works') ? 1 : 0
