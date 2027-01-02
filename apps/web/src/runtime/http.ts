import { fetchOver, type KernelHandle } from 'unkernel/web'

// Browser Request strips Origin, including inside vm.fetch(). Use the same
// SDK HTTP codec and write the guest's own Origin on its private vsock pipe.
export function transport(vm: Pick<KernelHandle, 'connect'>, launch: string) {
  const match = /^http:\/\/127\.0\.0\.1:(\d{1,5})\/#([a-f0-9]{64})$/.exec(launch.trim())
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 65535) throw Error('backend')
  const origin = 'http://127.0.0.1:' + match[1]
  const encoder = new TextEncoder()
  const prefix = encoder.encode('POST ')
  const header = encoder.encode('Origin: ' + origin + '\r\n')
  return (route: '/rpc' | '/lock', body: string) =>
    fetchOver(
      async (port, options) => {
        const socket = await vm.connect(port, options)
        const writer = socket.writable.getWriter()
        let first = true
        return {
          readable: socket.readable,
          writable: new WritableStream<Uint8Array>({
            async write(bytes) {
              if (first) {
                first = false
                const end = bytes.indexOf(10)
                if (end < 1 || !prefix.every((x, i) => x === bytes[i])) throw Error('backend')
                const withOrigin = new Uint8Array(bytes.length + header.length)
                withOrigin.set(bytes.subarray(0, end + 1))
                withOrigin.set(header, end + 1)
                withOrigin.set(bytes.subarray(end + 1), end + 1 + header.length)
                bytes = withOrigin
              }
              await writer.write(bytes)
            },
            close: () => writer.close(),
            abort: (reason) => writer.abort(reason),
          }),
        }
      },
      origin + route,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + match[2], 'Content-Type': 'application/json' },
        body,
      },
    )
}
