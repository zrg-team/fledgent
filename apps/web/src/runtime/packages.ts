import type { WorkerKernel } from 'unkernel/web'

const setup = {
  engines:
    'chmod +x "$tmp"/fledgent-* "$tmp/tool.py"; for name in node npm npx go gofmt cargo rustc rustdoc rust-lld; do ln -s tool.py "$tmp/$name"; done',
  go: 'ln -s go/bin "$tmp/bin"',
  rust: 'dpkg-deb -x "$tmp/musl.deb" "$tmp"',
  python: 'chmod +x "$tmp/bin/python3"; ln -sf python3 "$tmp/bin/python"',
  node: 'ln -s node-v24.20.0-linux-arm64/bin "$tmp/bin"',
  browser:
    'for pkg in "$tmp"/*.deb; do dpkg-deb -x "$pkg" "$tmp"; done; mkdir "$tmp/bin"; mv "$tmp/browser" "$tmp/bin/browser"; chmod +x "$tmp/bin/browser"; ln -s browser "$tmp/bin/links"',
  opencode: 'chmod +x "$tmp/package/bin/opencode"',
}
export type Manifest = Record<keyof typeof setup | 'debian' | 'kernel', string>
type Tool = 'node' | 'go' | 'rust'
type Stage = 'usingIdb' | 'waitingDisk' | 'boot' | Exclude<keyof typeof setup, Tool> | 'starting'
export type Report = (stage: Stage, percent?: number) => void
const base = '/home/user/.local/share/fledgent-runtime'

async function shell(vm: WorkerKernel, script: string, ...args: string[]) {
  const result = await vm.exec('/bin/sh', ['-ec', script, 'sh', ...args])
  if (result.exitCode !== 0) throw Error(result.stderr || 'backend')
  return result.stdout.trim()
}

function short(hash: string) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('backend')
  return hash.slice(0, 16)
}

const destination = (name: keyof typeof setup, hash: string) => base + '/' + name + '-' + short(hash)

/** What this build of the site consists of. */
export async function readManifest(): Promise<Manifest> {
  const response = await fetch('./guest.json', { cache: 'no-store' })
  if (!response.ok) throw Error('download')
  return response.json()
}

/** The folder is named after the content, so an old copy on the way here can never pass for a new one. */
export const published = (file: string, hash: string) =>
  new URL('./files/' + short(hash) + '/' + file, location.href).href

// Each port offers one fixed archive. Concurrent invocations share the install.
function tools(vm: WorkerKernel, manifest: Manifest) {
  function provide(name: Tool, port: number) {
    let pending: Promise<string> | undefined
    vm.vsock!.listen(port, async (conn) => {
      const writer = conn.writable.getWriter()
      try {
        pending ??= install(vm, name, manifest[name], () => {})
          .then(async (path) => {
            if (!(await vm.sync())) throw Error('storage')
            return path
          })
          .finally(() => {
            pending = undefined
          })
        await pending
        await writer.write('1')
      } catch {
        await writer.write('0').catch(() => {})
      } finally {
        await writer.close().catch(() => {})
      }
    })
    return destination(name, manifest[name])
  }
  return {
    FLEDGENT_NODE: provide('node', 42001),
    FLEDGENT_GO: provide('go', 42002),
    FLEDGENT_RUST: provide('rust', 42003),
    CGO_ENABLED: '0',
    GOMAXPROCS: '2',
  }
}

// The guest sees an installation only after the entire archive has been extracted.
async function install<N extends keyof typeof setup>(
  vm: WorkerKernel,
  name: N,
  hash: string,
  report: (name: N, p?: number) => void,
) {
  const dest = destination(name, hash)
  if (await shell(vm, 'if test -f "$1/.ready"; then echo ready; fi', dest)) return dest
  report(name)
  const response = await fetch(published(name + '.tgz', hash))
  if (!response.ok || !response.body) throw Error('download')
  // Content-Length measures encoded bytes. Fetch gives us the decoded stream.
  const size = response.headers.has('content-encoding')
    ? 0
    : Number(response.headers.get('content-length'))
  if (size > 0) report(name, 0)
  const cmd = [
    'tmp=$(mktemp -d "$1/install-XXXXXX")',
    'trap \'rm -rf "$tmp"\' EXIT',
    'tar -xzf - -C "$tmp"',
    setup[name],
    'touch "$tmp/.ready"',
    'mv -T "$tmp" "$2"',
  ].join('\n')
  const child = await vm.spawn('/bin/sh', ['-ec', cmd, 'sh', base, dest], { pty: false })
  const stderr = new Response(child.stderr).text()
  const done = child.ended
  let total = 0,
    last = 0
  const progress = new TransformStream<Uint8Array, Uint8Array>({
    transform(bytes, controller) {
      controller.enqueue(bytes)
      total += bytes.byteLength
      if (size > 0) {
        const percent = Math.min(100, Math.floor((total * 100) / size))
        if (percent > last) report(name, (last = percent))
      }
    },
  })
  const [, , status, error] = await Promise.all([
    response.body.pipeThrough(progress).pipeTo(child.stdin),
    child.stdout.cancel(),
    done,
    stderr,
  ])
  if (status.type !== 'exit' || status.code !== 0) throw Error(error || 'download')
  return dest
}

export async function prepare(vm: WorkerKernel, report: Report, manifest: Manifest) {
  await shell(vm, 'mkdir -p "$1" /home/user/projects', base)
  const bin = await install(vm, 'engines', manifest.engines, report)
  const python = await install(vm, 'python', manifest.python, report)
  const browser = await install(vm, 'browser', manifest.browser, report)
  async function cleanup() {
    const keep = (Object.keys(setup) as (keyof typeof setup)[]).map((name) =>
      destination(name, manifest[name]),
    )
    const count = await shell(
      vm,
      `
      cd "$1"
      test "$(pwd -P)" = "$1"
      shift
      n=0
      for d in engines-* python-* browser-* opencode-* node-* rust-* go-*; do
        test ! -L "$d" && test -f "$d/.ready" || continue
        echo "$d" | grep -Eq '^[a-z]+-[0-9a-f]{16}$' || continue
        for live do test "$PWD/$d" != "$live" || continue 2; done
        rm -rf -- "$d"
        n=$((n+1))
      done
      echo "$n"
    `,
      base,
      ...keep,
    )
    return Number(count)
  }
  return {
    bin,
    python,
    browser,
    cleanup,
    env: tools(vm, manifest),
    async opencode(account: boolean) {
      const dir = await install(vm, 'opencode', manifest.opencode, report)
      if (!account) return dir + '/package/bin'
      return accountLauncher(vm, dir)
    },
  }
}

// The guest times out starting the background service. Adapt the shared login
// command only for the web account mode, including previously cached installs.
async function accountLauncher(vm: WorkerKernel, dir: string) {
  const launcher = `#!/bin/sh
if [ "$#" = 2 ] && [ "$1" = auth ] && [ "$2" = login ]; then
  export OPENCODE_DISABLE_MODELS_FETCH=1
  set -- "$@" opencode --method device --standalone
  if [ -t 1 ]; then echo "$ opencode $*"; fi
elif [ "$#" = 4 ] && [ "$1" = auth ] && [ "$2" = list ] && [ "$3" = --format ] && [ "$4" = json ]; then
  if [ ! -d "$HOME/.local/share/opencode" ]; then
    echo '[]'
    exit 0
  fi
  export OPENCODE_DISABLE_MODELS_FETCH=1
  set -- "$@" --standalone
fi
exec "${dir}/package/bin/opencode" "$@"`
  const bin = dir + '/bin'
  await shell(
    vm,
    `
      mkdir -p "$1"
      cd "$1"
      if ! test -x opencode || test "$(cat opencode)" != "$2"; then
        echo "$2" > opencode.tmp
        chmod +x opencode.tmp
        mv opencode.tmp opencode
      fi
    `,
    bin,
    launcher,
  )
  return bin
}
