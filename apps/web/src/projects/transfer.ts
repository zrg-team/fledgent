import type { KernelHandle } from 'unkernel/web'

const encoder = new TextEncoder()
const skip =
  /^(?:\.git|\.fledgent|\.freehand|\.ssh|\.aws|\.gnupg|\.npmrc|\.netrc|\.git-credentials|auth\.json|credentials\.json|id_rsa|id_ed25519|\.env(?:\..*)?|.*\.(?:pem|key))$/i
/** What people keep in their project, as `engines/files` writes it. Everything else in there is private. */
const own = /^\.fledgent\/(?:instructions\.md|rules\.md|project\.json|skills\/.+)$/
const isPrivate = (parts: string[]) =>
  (own.test(parts.join('/')) ? parts.slice(1) : parts).some((p) => skip.test(p))
const segment = (name: string) =>
  name !== '' &&
  name !== '.' &&
  name !== '..' &&
  !/[:\\/\x00-\x1f\x7f-\x9f]/.test(name) &&
  encoder.encode(name).length <= 255

export function planCopy(files: Iterable<File>) {
  let folder = '',
    size = 0
  const skipped: string[] = []
  const items = new Map<string, File>()
  for (const file of files) {
    const [top, ...parts] = file.webkitRelativePath.split('/')
    const path = parts.join('/')
    if (
      !segment(top) ||
      (folder && top !== folder) ||
      !parts.length ||
      !parts.every(segment) ||
      encoder.encode(path).length > 4096 ||
      items.has(path)
    )
      throw Error('path')
    folder = top
    if (isPrivate(parts)) {
      skipped.push(path)
      continue
    }
    size += file.size
    items.set(path, file)
  }
  if (!items.size) throw Error('empty')
  return { folder, items, skipped, size }
}

export type Copy = ReturnType<typeof planCopy>

// File bodies follow their headers directly. The terminal record is sent only
// when all files have been read. Backpressure is provided by the vsock writer.
export async function* frames(copy: Copy, signal: AbortSignal, progress: (percent: number) => void) {
  let done = 0,
    last = -1
  for (const [path, file] of copy.items) {
    signal.throwIfAborted()
    const name = encoder.encode(path)
    const header = new Uint8Array(12 + name.length)
    const view = new DataView(header.buffer)
    view.setUint32(0, name.length, true)
    view.setBigUint64(4, BigInt(file.size), true)
    header.set(name, 12)
    yield header
    const reader = file.stream().getReader()
    const cancel = () => void reader.cancel().catch(() => {})
    signal.addEventListener('abort', cancel, { once: true })
    let count = 0
    try {
      for (;;) {
        signal.throwIfAborted()
        const { value, done: end } = await reader.read()
        if (end) break
        count += value.byteLength
        if (count > file.size) throw Error('changed')
        yield value
        done += value.byteLength
        const percent = Math.floor((done * 100) / copy.size)
        if (percent !== last) progress((last = percent))
      }
    } finally {
      signal.removeEventListener('abort', cancel)
      await reader.cancel()
    }
    signal.throwIfAborted()
    if (count !== file.size) throw Error('changed')
  }
  signal.throwIfAborted()
  yield new Uint8Array(4)
}

// Small file headers and contents share one worker message. Large chunks pass
// through unchanged. Keep the buffer bounded even on a multi-gigabyte import.
async function* batches(input: AsyncIterable<Uint8Array>) {
  const limit = 64 * 1024
  let buffer = new Uint8Array(limit),
    used = 0
  for await (const part of input) {
    if (used && used + part.length > limit) {
      yield buffer.subarray(0, used)
      buffer = new Uint8Array(limit)
      used = 0
    }
    if (part.length >= limit) yield part
    else {
      buffer.set(part, used)
      used += part.length
    }
  }
  if (used) yield buffer.subarray(0, used)
}

const root = '/home/user/projects/'
export function projectName(path: string) {
  const name = path.slice(root.length)
  if (!path.startsWith(root) || !segment(name) || name.startsWith('.')) throw Error('path')
  return name
}

type Guest = { vm: Pick<KernelHandle, 'spawn'>; bin: string; sync: () => Promise<void> }

export function transfers({ vm, bin, sync }: Guest) {
  const spawn = (args: string[]) => vm.spawn(bin + '/fledgent-web', args, { pty: false })
  return {
    async importCopy(copy: Copy, signal: AbortSignal, progress: (percent: number) => void) {
      const folder = Array.from(copy.folder.replace(/^\.+/, '')).slice(0, 48).join('') || 'project'
      const child = await spawn(['import', folder])
      const writer = child.stdin.getWriter()
      const read = Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.ended,
      ])
      const write = async () => {
        try {
          const stream = frames(copy, signal, (n) => progress(Math.min(n, 99)))
          for await (const chunk of batches(stream)) {
            signal.throwIfAborted()
            await writer.write(chunk)
          }
          progress(100)
        } finally {
          await writer.close().catch(() => {})
        }
      }
      const [[path, error, status]] = await Promise.all([read, write()])
      if (status.type !== 'exit' || status.code !== 0) throw Error(error || 'import')
      projectName(path.trimEnd())
      await sync()
      return path.trimEnd()
    },
    async exportCopy(path: string, tasks: boolean) {
      const name = projectName(path)
      const child = await spawn(['export', name, tasks ? 'tasks' : 'files'])
      const [blob, error, status] = await Promise.all([
        new Response(child.stdout, { headers: { 'Content-Type': 'application/zip' } }).blob(),
        new Response(child.stderr).text(),
        child.ended,
        child.stdin.close(),
      ])
      if (status.type !== 'exit' || status.code !== 0) throw Error(error || 'export')
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = name + '.zip'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    },
  }
}
