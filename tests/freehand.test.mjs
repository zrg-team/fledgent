import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

// The app says what the tool is called for a client. A session from before an update does not say it.
for (const [client, name, ...said] of [
  ['claude', 'Bash'],
  ['codex', 'bash'],
  ['opencode', 'bash', '--tool=bash'],
  ['another', 'Shell', '--tool=Shell'],
]) {
  test(
    client + ' • real Microsoft Freehand Bash over stdio, result, timeout and folder isolation',
    { timeout: 30000 },
    async (t) => {
      const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'repo project ')))
      const id = 'ra-123456781234567812345678'
      const p = spawn(
        process.env.FLEDGENT_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),
        ['-ISB', '-X', 'utf8', path.resolve('dist/freehand.pyz'), root, client, id, 'app', ...said],
        { stdio: ['pipe', 'pipe', 'inherit'] },
      )
      t.after(() => {
        if (p.exitCode === null) p.kill()
        rmSync(root, { recursive: true, force: true })
      })
      const read = createInterface({ input: p.stdout })[Symbol.asyncIterator]()
      let seq = 0
      async function send(method, params = {}) {
        const call = { jsonrpc: '2.0', id: ++seq, method, params }
        p.stdin.write(JSON.stringify(call) + '\n')
        const r = JSON.parse((await read.next()).value)
        assert.equal(r.id, seq)
        return r
      }
      assert.ok((await send('tools/list')).error)
      const info = (await send('initialize', { protocolVersion: '2025-06-18' })).result
      assert.equal(info.serverInfo.version, '0.2.0')
      assert.deepEqual(
        (await send('tools/list')).result.tools.map((t) => t.name),
        [name],
      )
      for (const args of [
        { command: 'echo no', cwd: '..' },
        { command: '' },
        { command: 'echo no', timeout_s: 0 },
      ])
        assert.ok((await send('tools/call', { name, arguments: args })).error)
      assert.ok(
        (await send('tools/call', { name: 'read_file', arguments: { command: 'echo test' } })).error,
      )
      async function bash(command, timeout_s = 5) {
        return (await send('tools/call', { name, arguments: { command, timeout_s } })).result
      }
      const ok = await bash(
        'printf "%s|%s|%s" "$FLEDGENT_SESSION_CLIENT" "$FLEDGENT_SESSION_AGENT" "${PWD##*/}"',
      )
      assert.equal(ok.isError, false)
      assert.equal(ok.content[0].text.split('\n')[0], client + '|' + id + '|' + path.basename(root))
      const fail = await bash('exit 9')
      assert.equal(fail.isError, true)
      assert.match(fail.content[0].text, /exit 9,/)
      const bad = await bash('sleep 4', 1)
      assert.equal(bad.isError, true)
      assert.match(bad.content[0].text, /timeout/)
      // An agent has to see what it draws, and the clients have no other tool for that here.
      const dot =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
      mkdirSync(path.join(root, 'out dir'))
      writeFileSync(path.join(root, 'out dir', 'a dot.png'), Buffer.from(dot, 'base64'))
      writeFileSync(path.join(root, 'fake.png'), 'not a picture')
      const seen = await bash("cd 'out dir' && freehand look 'a dot.png' ./'a dot.png' && echo after")
      assert.equal(seen.isError, false)
      assert.match(seen.content[0].text, /Showing a dot\.png[\s\S]*after/)
      assert.deepEqual(seen.content.slice(1), [
        { type: 'image', data: dot, mimeType: 'image/png' },
        { type: 'image', data: dot, mimeType: 'image/png' },
      ])
      assert.equal((await bash('echo later')).content.length, 1, 'shown once')
      const fake = await bash('freehand look fake.png')
      assert.deepEqual([fake.isError, fake.content.length], [true, 1])
      assert.match(fake.content[0].text, /fake\.png: not a supported/)
      const outside = await bash('freehand look "$HOME/.bashrc" /etc/hosts; freehand look none.png')
      assert.deepEqual([outside.isError, outside.content.length], [true, 1])
      const exit = once(p, 'exit')
      p.stdin.end()
      assert.equal((await exit)[0], 0)
    },
  )
}
