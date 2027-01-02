// The real clients of this computer in a made-up home, with a stand-in for the model. Nobody is asked and
// nothing is paid.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const windows = process.platform === 'win32'

/** The answers of three kinds of models as a list of events: only "ok", or a call of a tool. */
const answers = {
  messages(model, call) {
    const part = call
      ? { type: 'tool_use', id: call.id, name: call.name, input: {} }
      : { type: 'text', text: '' }
    const delta = call
      ? { type: 'input_json_delta', partial_json: JSON.stringify(call.input) }
      : { type: 'text_delta', text: 'ok' }
    const usage = { input_tokens: 1, output_tokens: 1 }
    const message = { id: 'm', type: 'message', role: 'assistant', model, content: [], usage }
    return [
      ['message_start', { message }],
      ['content_block_start', { index: 0, content_block: part }],
      ['content_block_delta', { index: 0, delta }],
      ['content_block_stop', { index: 0 }],
      [
        'message_delta',
        { delta: { stop_reason: call ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 1 } },
      ],
      ['message_stop', {}],
    ]
  },
  responses(_, call) {
    const item = call?.code
      ? { type: 'custom_tool_call', id: 'c' + call.id, call_id: call.id, name: 'exec', input: call.code }
      : call
        ? {
            ...{ type: 'function_call', id: 'f' + call.id, call_id: call.id, name: call.name },
            ...(call.namespace && { namespace: call.namespace }),
            arguments: JSON.stringify(call.input),
          }
        : {
            ...{ type: 'message', role: 'assistant', id: 'm' },
            content: [{ type: 'output_text', text: 'ok' }],
          }
    const usage = { input_tokens: 1, output_tokens: 1, total_tokens: 2 }
    return [
      ['response.created', { response: { id: 'r' } }],
      ['response.output_item.done', { output_index: 0, item }],
      ['response.completed', { response: { id: 'r', usage } }],
    ]
  },
}
const chunk = (delta, finish_reason = null) =>
  `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, delta, finish_reason }] })}\n\n`

/**
 * A stand-in for a model. `seen` gets everything that a client sends. `next` says which tool it calls for
 * a request: `{ id, name, input }`, `{ id, code }` for a client that calls its tools in a program, or nothing
 * for "ok".
 */
export async function model(seen, next = () => undefined) {
  const server = http.createServer(async (request, response) => {
    let text = ''
    for await (const part of request) text += part
    const address = request.url.split('?')[0]
    const kind = ['messages', 'responses', 'chat/completions'].find((name) =>
      address.endsWith('/' + name),
    )
    if (!kind) return response.writeHead(404).end('{}')
    const asked = JSON.parse(text)
    seen.push(asked)
    const call = next(asked)
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    if (kind === 'chat/completions') {
      const own = { name: call?.name, arguments: JSON.stringify(call?.input) }
      const said = call
        ? { tool_calls: [{ index: 0, id: call.id, type: 'function', function: own }] }
        : { content: 'ok' }
      const end = chunk({}, call ? 'tool_calls' : 'stop')
      return response.end(chunk({ role: 'assistant', ...said }) + end + 'data: [DONE]\n\n')
    }
    const events = answers[kind](asked.model, call)
    response.end(
      events
        .map(([type, more]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`)
        .join(''),
    )
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }
}

/** Where a client is on this computer. */
export function find(name) {
  const file = name + (windows ? '.exe' : '')
  const dirs = (process.env.PATH ?? process.env.Path).split(path.delimiter)
  return dirs.map((dir) => path.join(dir, file)).find((full) => fs.existsSync(full))
}
/** What every program needs, and nothing of the person who runs this. */
export function plain(h) {
  const keep = ['PATH', 'Path', 'SystemRoot', 'ComSpec', 'PATHEXT', 'CLAUDE_CODE_GIT_BASH_PATH']
  return {
    ...Object.fromEntries(keep.filter((key) => process.env[key]).map((key) => [key, process.env[key]])),
    ...{ HOME: h.base, USERPROFILE: h.base, APPDATA: h.dir('roam'), LOCALAPPDATA: h.dir('local') },
    ...{ TEMP: h.dir('temp'), TMP: h.dir('temp') },
  }
}
/** Runs a client until it ends. One that waits for something is stopped after so many seconds. */
export function run(file, args, cwd, env, input, most = 30) {
  return new Promise((done) => {
    const child = spawn(file, args, { cwd, env, stdio: 'pipe', windowsHide: true })
    // Without an end of its input, some of them wait forever.
    child.stdin.on('error', () => {})
    child.stdin.end(input ?? '')
    let said = ''
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (said += data))
    const stop = setTimeout(() => {
      if (windows) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'])
      else child.kill('SIGKILL')
    }, most * 1000)
    child.on('close', () => {
      clearTimeout(stop)
      done(said)
    })
  })
}
