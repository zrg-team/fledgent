// Build a separate Linux payload. No Tauri build, changes to dist or desktop staging.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  renameSync,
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

/**
 * Every file gets a folder that is named after its content. The CDN of GitHub Pages keeps an answer for
 * up to ten minutes and ignores the query, so the same address must never get other content.
 */
export async function publish(file, out, name = path.basename(file)) {
  const hash = await digest(file)
  const folder = path.join(out, 'files', hash.slice(0, 16))
  mkdirSync(folder, { recursive: true })
  copyFileSync(file, path.join(folder, name))
  return hash
}

/** Builds what Linux needs and returns the hash of each file. */
export async function packageGuest(out) {
  mkdirSync(cache, { recursive: true })
  const debs = [
    [
      'l/links2/links_2.29-2+b3_arm64.deb',
      'b0d3ad5366c32a195671cb5bc3ddec41b2fc846bb7da6318ce199616a8756c1a',
    ],
    [
      'g/gpm/libgpm2_1.20.7-11+b2_arm64.deb',
      '98772e064654b12f74175ab8c0cb80d77c04aeff82eb0c197076a76825d8d286',
    ],
    [
      'l/lzlib/liblz1_1.15-3_arm64.deb',
      'ba5706c7fecd07eadeb7d715f2a4cbcd2dbe42a3983dfafc78eff759359ea4a3',
    ],
  ]
  const rust = {
    rustc: 'e2d37e9d529daba6008c63286fa1994ecd0daca62958b2f99f486ac6fda1d289',
    'rust-std': '20f31f7d2bdd80cb094d6c5ca81938f8f5ca09fd43d9f366d28f8bf82b8c5d67',
    cargo: '94e132bbdf2a02041f482c87cd2231fef94fdcb81a118a24f860f316f833d48b',
  }
  const [image, cli, python, node, go] = await Promise.all([
    asset(distro, 'debian.erofs', '15c80aff5089bf6cbcd82964bcecafa1bea5086aa526170bcbd4974b947cdf78'),
    asset(
      client,
      'opencode.tgz',
      'AorHS/AjYMOe28JI/EWBVpNLf7eQSMpU8sGf8rK8SENixtiKGtYxPRGdwPvNUVtyf+5tuVgiwmmOiZdiS4K1Ug==',
      'sha512',
      'base64',
    ),
    buildPython('aarch64-unknown-linux-gnu'),
    asset(
      'https://nodejs.org/dist/v24.20.0/node-v24.20.0-linux-arm64.tar.gz',
      'node.tgz',
      '3515603e2487879a39bc75716f1a2affd027500c64ba50e845cf72cb33219013',
    ),
    asset(
      'https://go.dev/dl/go1.27.5.linux-arm64.tar.gz',
      'go.tgz',
      '6646f0fca41f88090aef3ebbfc2b93a80b33c329f16f8a140302809eea0ebbdb',
    ),
    asset(
      'https://dl-cdn.alpinelinux.org/alpine/v3.23/main/aarch64/libgcc-15.2.0-r2.apk',
      'libgcc.apk',
      'eaaafda78fde1c904e1741680ddea91649f051e29a343152c8a4327605704b0f',
    ),
    asset(
      'https://deb.debian.org/debian/pool/main/m/musl/musl_1.2.5-3.1~deb13u1_arm64.deb',
      'musl.deb',
      '46cf1fcaa2d49d1573ef0ceabdb36e04a359a9a37d8e4304024f9018682e3f35',
    ),
    ...Object.entries(rust).map(([name, hash]) =>
      asset(
        'https://static.rust-lang.org/dist/2026-12-24/' +
          name +
          '-1.101.0-aarch64-unknown-linux-musl.tar.gz',
        name + '.tgz',
        hash,
      ),
    ),
    ...debs.map(([file, hash]) =>
      asset('https://deb.debian.org/debian/pool/main/' + file, path.basename(file), hash),
    ),
  ])
  const rustCache = path.join(
    cache,
    'rust-' +
      (await digest('engines/web/rust.py')).slice(0, 12) +
      '-' +
      (await digest('apps/web/guest.mjs')).slice(0, 12) +
      '.tgz',
  )
  if (!existsSync(rustCache)) {
    const temp = path.join(cache, 'rust.build.tgz')
    execFileSync(pythonIn(await buildPython()), ['-IB', 'engines/web/rust.py', cache, temp], {
      stdio: 'inherit',
    })
    renameSync(temp, rustCache)
  }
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
  const own = pythonIn(await buildPython())
  const pack = (dir, name, items) => {
    const file = path.join(cache, name)
    execFileSync(own, ['-IB', 'engines/web/pack.py', file, dir, ...items], { stdio: 'inherit' })
    return file
  }
  copyFileSync('engines/web/tool.py', path.join(stage, 'tool.py'))
  copyFileSync('engines/web/fetch.py', path.join(stage, 'fetch.py'))
  copyFileSync('engines/web/browser', path.join(cache, 'browser'))
  const files = {
    engines: pack(stage, 'engines.tgz', [
      ...engines.map((name) => 'fledgent-' + name),
      'fetch.py',
      'tool.py',
      'engine.pyz',
      'freehand.pyz',
    ]),
    python: pack(python, 'python.tgz', ['bin', 'lib']),
    browser: pack(cache, 'browser.tgz', ['browser', ...debs.map(([file]) => path.basename(file))]),
    node,
    go,
    rust: rustCache,
    opencode: cli,
    debian: image,
  }
  const hashes = {}
  for (const [name, file] of Object.entries(files))
    hashes[name] = await publish(file, out, name + path.extname(file))
  return hashes
}
