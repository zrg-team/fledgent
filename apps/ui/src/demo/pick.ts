/**
 * The window of the system for files and folders. The page only learns the names of what was chosen,
 * which is enough for the sample. The desktop app gets the full paths.
 */
type Handle = { name: string }
type Open = (options?: { mode: 'read' }) => Promise<Handle>

const ask = (folder: boolean) =>
  new Promise<File[]>((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.webkitdirectory = folder
    input.onchange = () => resolve([...(input.files ?? [])])
    input.oncancel = () => resolve([])
    input.click()
  })

export async function pickFolder(): Promise<string | null> {
  const open = (window as { showDirectoryPicker?: Open }).showDirectoryPicker
  if (!open) return (await ask(true))[0]?.webkitRelativePath.split('/')[0] ?? null
  try {
    return (await open({ mode: 'read' })).name
  } catch (e) {
    // The user has closed the window again.
    if (e instanceof DOMException && e.name === 'AbortError') return null
    throw e
  }
}
export const pickFiles = async () => (await ask(false)).map((f) => f.name)
