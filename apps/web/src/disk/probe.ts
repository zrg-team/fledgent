// Only a dedicated worker can exercise the synchronous handles used by Unkernel.
async function probe() {
  const root = await navigator.storage.getDirectory()
  const name = 'fledgent-probe-' + crypto.randomUUID()
  const file = await root.getFileHandle(name, { create: true })
  try {
    const h = await (
      file as FileSystemFileHandle & {
        createSyncAccessHandle(): Promise<{
          read(buffer: Uint8Array, options: { at: number }): number
          write(buffer: Uint8Array): number
          flush(): void
          close(): void
        }>
      }
    ).createSyncAccessHandle()
    try {
      h.write(Uint8Array.of(123))
      h.flush()
      const check = new Uint8Array(1)
      return h.read(check, { at: 0 }) === 1 && check[0] === 123
    } finally {
      h.close()
    }
  } finally {
    await root.removeEntry(name)
  }
}
void probe().then(
  (ok) => postMessage(ok),
  () => postMessage(false),
)
