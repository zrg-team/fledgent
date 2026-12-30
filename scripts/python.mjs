import { execFileSync } from 'node:child_process'
import { readFileSync, renameSync } from 'node:fs'
import path from 'node:path'
import { fetched, host, made, untar } from './parts.mjs'

/** Tools for people who write Python, windows of its own, and tests: nothing in here uses them. */
const LIBRARY = [
  ...[
    'test',
    'idlelib',
    'tkinter',
    'turtledemo',
    'turtle.py',
    'ensurepip',
    'lib2to3',
    'pydoc_data',
    'venv',
  ],
  ...['config-*', 'site-packages/*'],
  ...[
    '_tkinter',
    '_curses',
    'readline',
    '_dbm',
    '_test',
    '_xxtest',
    '_ctypes_test',
    'xxsub',
    'xxlimited',
  ].map((name) => `lib-dynload/${name}*`),
]
const WINDOWS = [
  ...['include', 'libs', 'tcl', 'Scripts', 'share', 'pythonw.exe', '*.pdb'],
  ...[
    '_tkinter*',
    'tcl*',
    'tk*',
    'zlib1*',
    '_test*',
    '_ctypes_test*',
    'winsound*',
    'xxlimited*',
    '*.ico',
  ].map((name) => `DLLs/${name}`),
]
/** Some of them are only other names of a file. Windows does not let everybody make such links. */
const OTHERS = [
  ...['include', 'share', 'bin/python', 'bin/python3', 'bin/*[a-z]3', 'bin/*-config'],
  ...['bin/idle*', 'bin/pip*', 'bin/pydoc*', 'bin/2to3*'],
  ...['lib/lib*', 'lib/tcl*', 'lib/tk*', 'lib/itcl*', 'lib/thread*', 'lib/pkgconfig'],
]

/**
 * A Python that belongs to this app, so nobody has to install one. It is the usual build for
 * programs that bring their own, without what nothing in here uses, and with Pydantic.
 */
export async function buildPython(target = host()) {
  const { python, wheels } = JSON.parse(readFileSync('engines/python/parts.json', 'utf8'))
  if (!python.sha256[target]) throw Error(`There is no Python for ${target}.`)
  const windows = target.includes('windows'),
    name = `python${python.version.replace(/\.\d+$/, '')}`,
    library = windows ? 'Lib/' : `lib/${name}/`
  const sources = ['engines/python/parts.json', 'scripts/python.mjs', 'scripts/library.py']
  return made('python', target, sources, async (dir) => {
    const [archive, ...packages] = await Promise.all([
      fetched('python', python.from.replace('{target}', target), python.sha256[target]),
      ...wheels
        .filter((wheel) => (wheel.target ?? target) === target)
        .map((wheel) => fetched('python', wheel.from, wheel.sha256)),
    ])
    const drop = [...(windows ? WINDOWS : OTHERS), ...LIBRARY.map((name) => library + name)]
    untar(archive, dir, '--strip-components', '1', ...drop.map((name) => `--exclude=python/${name}`))
    if (!windows) renameSync(`${dir}/bin/${name}`, `${dir}/bin/python3`)
    // What it makes of the library is the same on every system, so ours can do it for the others.
    const own = target === host() ? dir : await buildPython()
    const args = ['-IB', 'scripts/library.py', dir, library, ...packages]
    execFileSync(pythonIn(own), args, { stdio: 'inherit' })
  })
}
/** The program in such a folder. `engines/app/src/clients/profile.rs` looks for it there. */
export const pythonIn = (dir) =>
  path.resolve(dir, process.platform === 'win32' ? 'python.exe' : 'bin/python3')
