/*
 * Compares the recordings with the text. A speech recogniser writes down what it hears, on this
 * computer, and every word that differs is shown. It is optional, because its model is 190 MB.
 * whisper.cpp and the Whisper models have the MIT licence.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { fail } from './browser.mjs'
import { resample } from './dsp.mjs'
import { readWav } from './pack.mjs'

const model = {
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small-q5_1.bin',
  sum: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb',
  file: path.join(homedir(), '.cache', 'sound-kit', 'whisper-small-q5_1.bin'),
}
async function loadModel() {
  if (fs.existsSync(model.file)) return
  console.log(
    'Loading the speech recogniser, once: 190 MB from huggingface.co/ggerganov/whisper.cpp (MIT licence).',
  )
  const answer = await fetch(model.url, { signal: AbortSignal.timeout(900000) }).catch(() =>
    fail('The recogniser could not be loaded. Is there a network?'),
  )
  if (!answer.ok) fail('The recogniser could not be loaded. The server answered ' + answer.status)
  const bytes = Buffer.from(await answer.arrayBuffer())
  if (createHash('sha256').update(bytes).digest('hex') !== model.sum)
    fail('The recogniser has the wrong checksum. Try again later.')
  fs.mkdirSync(path.dirname(model.file), { recursive: true })
  const part = `${model.file}.${process.pid}.part`
  fs.writeFileSync(part, bytes)
  fs.renameSync(part, model.file)
}
const hearer = `
import json, os, sys
import numpy as np
from pywhispercpp.model import Model
job = json.load(sys.stdin)
# The library writes its own report to stdout, so ours goes to a copy of it.
out = os.fdopen(os.dup(1), "w", encoding="utf-8"); os.dup2(2, 1)
model = Model(job["model"], n_threads=job["threads"], print_progress=False, print_realtime=False)
for id, file in job["files"]:
    heard = model.transcribe(np.fromfile(file, dtype=np.float32), language=job["language"])
    print("HEARD" + json.dumps([id, " ".join(s.text.strip() for s in heard)]), file=out, flush=True)
`
/** Writes for each line what was heard: line.heard. Lines that were heard before are not heard again. */
export async function listen(lines, dir, language) {
  const book = path.join(dir, 'voice', 'voice.json'),
    made = JSON.parse(fs.readFileSync(book, 'utf8')),
    fresh = [
      ...new Map(
        lines.filter((l) => made.lines[l.id].heard === undefined).map((l) => [l.id, l]),
      ).values(),
    ]
  if (fresh.length) {
    await loadModel()
    console.log(`Listening to ${fresh.length} sentence${fresh.length > 1 ? 's' : ''}.`)
    const files = fresh.map((l) => {
      const { sound, rate } = readWav(l.file),
        x = resample(sound[0], rate, 16000),
        // A little silence around it. The recogniser does not take less than a second.
        y = new Float32Array(Math.max(24000, x.length + 12000)),
        file = path.join(dir, 'voice', l.id + '.raw')
      y.set(x, 4800)
      fs.writeFileSync(file, Buffer.from(y.buffer))
      return [l.id, file]
    })
    try {
      await new Promise((ok) => {
        const child = spawn(
          'uv',
          [
            'run',
            '--no-project',
            '--python',
            '3.13',
            '--with',
            'pywhispercpp==1.5.3',
            'python',
            '-X',
            'utf8',
            '-c',
            hearer,
          ],
          { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PYTHONUTF8: '1' } },
        )
        let text = '',
          log = ''
        child.stdout.setEncoding('utf8').on('data', (data) => {
          const rows = (text + data).split('\n')
          text = rows.pop()
          for (const row of rows)
            if (row.startsWith('HEARD')) {
              const [id, heard] = JSON.parse(row.slice(5))
              made.lines[id].heard = heard
            }
        })
        child.stderr.on('data', (data) => (log = (log + data).slice(-4000)))
        child.on('error', () =>
          fail('uv was not found. It is needed for the recogniser: https://docs.astral.sh/uv'),
        )
        child.on('close', (code) => {
          if (code) for (const [, file] of files) fs.rmSync(file, { force: true })
          code ? fail('The recogniser did not work:\n' + log.slice(-900)) : ok()
        })
        child.stdin.on('error', () => {})
        child.stdin.end(JSON.stringify({ model: model.file, threads: 8, language, files }))
      })
    } finally {
      for (const [, file] of files) fs.rmSync(file, { force: true })
    }
    fs.writeFileSync(book, JSON.stringify(made, null, 1) + '\n')
  }
  for (const l of lines) l.heard = made.lines[l.id].heard ?? ''
}

const wordsOf = (text) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{M}\d]+/u)
    .filter(Boolean)
/** Which words differ: pairs of [written, heard], by the shortest way from one row to the other. */
export function differences(written, heard) {
  const a = wordsOf(written),
    b = wordsOf(heard),
    cost = Array.from({ length: a.length + 1 }, (_, i) =>
      Array.from({ length: b.length + 1 }, (_, k) => (i ? (k ? 0 : i) : k)),
    )
  for (let i = 1; i <= a.length; i++)
    for (let k = 1; k <= b.length; k++)
      cost[i][k] = Math.min(
        cost[i - 1][k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1),
        cost[i - 1][k] + 1,
        cost[i][k - 1] + 1,
      )
  const out = []
  for (let i = a.length, k = b.length; i || k; ) {
    if (i && k && cost[i][k] === cost[i - 1][k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1)) {
      if (a[i - 1] !== b[k - 1]) out.unshift([a[i - 1], b[k - 1]])
      i--
      k--
    } else if (i && cost[i][k] === cost[i - 1][k] + 1) out.unshift([a[--i], ''])
    else out.unshift(['', b[--k]])
  }
  // Numbers are written in more than one way. They say nothing about the voice.
  return { count: a.length, wrong: out.some((x) => /\d/.test(x.join(''))) ? [] : out }
}
