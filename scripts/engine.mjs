// Our Python, and the two programs that run in it. `npm run engine` does only this.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { placeAll } from './parts.mjs'
import { buildPython, pythonIn } from './python.mjs'
const python = await buildPython()
mkdirSync('dist', { recursive: true })
placeAll(python, 'dist/python')
execFileSync(pythonIn(python), ['-IB', 'scripts/engine.py'], { stdio: 'inherit' })
