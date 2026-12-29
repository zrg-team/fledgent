import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
const home = path.resolve(process.env.FLEDGENT_HOME || path.join(homedir(), '.fledgent'))
// The app makes this folder itself, with the data of an earlier version.
execFileSync(path.resolve('dist/fledgent-app' + (process.platform === 'win32' ? '.exe' : '')), ['list'])
const dir = path.join(home, 'python')
const exe =
  process.platform === 'win32'
    ? path.join(dir, 'Scripts', 'python.exe')
    : path.join(dir, 'bin', 'python')
const system = process.env.FLEDGENT_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
const run = (bin, ...args) => execFileSync(bin, ['-I', ...args], { stdio: 'inherit' })
run(system, '-c', 'import sys; assert sys.version_info >= (3,10), "Python 3.10+ required"')
if (!fs.existsSync(exe)) run(system, '-m', 'venv', dir)
run(exe, '-m', 'pip', 'install', 'pydantic==2.13.4')
run(exe, '-c', 'import pydantic; print("SkillLens ready",pydantic.__version__)')
console.log('Python:', exe)
