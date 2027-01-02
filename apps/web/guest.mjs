// Build a separate Linux payload. No Tauri build, changes to dist or desktop staging.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  copyFileSync,
  openSync,
  readSync,
  closeSync,
} from 'node:fs'
import { pipeline } from 'node:stream/promises'
import path from 'node:path'
import { writeContracts } from '../../scripts/contracts.mjs'
import { writeTools } from '../../scripts/tools.mjs'
import { buildPython, pythonIn } from '../../scripts/python.mjs'

const engines = [
  'app',
  'term',
  'web',
  'scan',
  'meter',
  'skills',
  'live',
  'wait',
  'disk',
  'memory',
  'tools',
  'find',
]
const target = 'aarch64-unknown-linux-musl'
const cache = 'trial/web'
const distro =
  'https://github.com/pithings/unkernel/releases/download/v0.3.0-261211-8c60aa6/debian.erofs'
const client = 'https://registry.npmjs.org/@opencode/cli-linux-arm64/-/cli-linux-arm64-2.6.7.tgz'

async function digest(file, algorithm = 'sha256', encoding = 'hex') {
  const sum = createHash(algorithm)
  for await (const piece of createReadStream(file)) sum.update(piece)
  return sum.digest(encoding)
}

async function asset(url, name, hash, algorithm, encoding) {
  const file = path.join(cache, name)
  const matches = async () => existsSync(file) && (await digest(file, algorithm, encoding)) === hash
  if (!(await matches())) {
    console.log('Downloading', name)
    const response = await fetch(url)
    if (!response.ok) throw Error(name + ' ' + response.status)
    await pipeline(response.body, createWriteStream(file))
    if (!(await matches())) throw Error('Unexpected digest for ' + name)
  }
  return file
}

export async function packageGuest(out) {
  mkdirSync(cache, { recursive: true })
  const [image, cli, python] = await Promise.all([
    asset(distro, 'debian.erofs', '15c80aff5089bf6cbcd82964bcecafa1bea5086aa526170bcbd4974b947cdf78'),
    asset(
      client,
      'opencode.tgz',
      'AorHS/AjYMOe28JI/EWBVpNLf7eQSMpU8sGf8rK8SENixtiKGtYxPRGdwPvNUVtyf+5tuVgiwmmOiZdiS4K1Ug==',
      'sha512',
      'base64',
    ),
    buildPython('aarch64-unknown-linux-gnu'),
  ])
  copyFileSync(image, path.join(out, 'debian.erofs'))
  copyFileSync(cli, path.join(out, 'opencode.tgz'))
  const stage = path.join(cache, 'bin')
  mkdirSync(stage, { recursive: true })
  const prebuilt = process.env.FLEDGENT_WEB_BIN
  if (!prebuilt) {
    await writeTools()
    await writeContracts()
  }
  for (const name of engines) {
    const folder = cache + '/cargo'
    if (!prebuilt)
      execFileSync(
        'cargo',
        [
          process.env.CARGO_WEB_BUILD || 'zigbuild',
          '--manifest-path',
          'engines/' + name + '/Cargo.toml',
          '--locked',
          '--release',
          '--target',
          target,
          '--target-dir',
          folder,
        ],
        { stdio: 'inherit' },
      )
    const bin = 'fledgent-' + name
    const from = path.join(prebuilt || path.join(folder, target, 'release'), bin)
    const elf = Buffer.alloc(20)
    const fd = openSync(from, 'r')
    try {
      readSync(fd, elf)
    } finally {
      closeSync(fd)
    }
    if (elf.readUInt32LE() !== 0x464c457f || elf.readUInt16LE(18) !== 183)
      throw Error(bin + ' must be Linux ARM64')
    copyFileSync(from, path.join(stage, bin))
  }
  // Build fresh copies in the guest stage, leaving the running desktop untouched.
  execFileSync(pythonIn(await buildPython()), ['-IB', 'scripts/engine.py', stage], { stdio: 'inherit' })
  const tar =
    process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar'
  const pack = (dir, file, items) =>
    execFileSync(tar, ['-czf', path.resolve(out, file), '-C', dir, ...items], { stdio: 'inherit' })
  pack(stage, 'engines.tgz', [
    ...engines.map((name) => 'fledgent-' + name),
    'engine.pyz',
    'freehand.pyz',
  ])
  pack(python, 'python.tgz', ['bin', 'lib'])
  const entries = await Promise.all(
    ['engines', 'python', 'opencode'].map(async (name) => [
      name,
      await digest(path.join(out, name + '.tgz')),
    ]),
  )
  return Object.fromEntries(entries)
}
