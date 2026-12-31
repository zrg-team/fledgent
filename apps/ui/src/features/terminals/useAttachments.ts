import { maxFileBytes, maxFiles } from '@fledgent/contracts'
import { useEffect, useRef, useState } from 'react'

export type Attachment = {
  key: number
  name: string
  bytes: number
  /** The whole file as a data URL. It is shown and sent from there. */
  url: string
  picture: boolean
}
/** Why something was not attached: there is no room for it, or it could not be read. */
type Problem = { kind: 'full' } | { kind: 'unreadable'; name: string }

const read = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

/** The files in the clipboard, unless it is text that was copied. */
function pastedFiles({ clipboardData }: ClipboardEvent) {
  const files = [...(clipboardData?.files ?? [])],
    text = clipboardData?.getData('text/plain') ?? ''
  // A table brings a picture of itself along. macOS adds the name of a copied file as text.
  return text && !files.some((f) => text.includes(f.name)) ? [] : files
}

/** Files for the first task of a session. While the dialog is open, they can be pasted anywhere. */
export function useAttachments() {
  const [files, setFiles] = useState<Attachment[]>([]),
    [reading, setReading] = useState(0),
    [problem, setProblem] = useState<Problem>()
  // Several can be read at the same time, and each has to know about the others.
  const kept = useRef(files),
    last = useRef(0)
  function keep(next: Attachment[]) {
    kept.current = next
    setFiles(next)
  }
  const fits = (bytes: number) =>
    kept.current.length < maxFiles && kept.current.reduce((n, f) => n + f.bytes, bytes) <= maxFileBytes

  async function add(chosen: File[]) {
    if (!chosen.length) return
    setProblem(undefined)
    setReading((n) => n + 1)
    for (const file of chosen) {
      const { name, size: bytes, type } = file
      try {
        const url = fits(bytes) && (await read(file))
        if (url && fits(bytes))
          keep([
            ...kept.current,
            { key: ++last.current, name, bytes, url, picture: type.startsWith('image/') },
          ])
        else setProblem({ kind: 'full' })
      } catch {
        // A folder looks like a file until it is read.
        setProblem({ kind: 'unreadable', name })
      }
    }
    setReading((n) => n - 1)
  }
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      const found = pastedFiles(e)
      if (!found.length) return
      e.preventDefault()
      void add(found)
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  }, [])

  return {
    files,
    reading: reading > 0,
    problem,
    fits,
    add,
    remove(key: number) {
      setProblem(undefined)
      keep(kept.current.filter((f) => f.key !== key))
    },
    /** What the request carries. */
    async sent(extra?: File) {
      const all = files.map(({ name, url }) => ({ name, data: url.split(',')[1] ?? '' }))
      if (extra) all.push({ name: extra.name, data: (await read(extra)).split(',')[1] ?? '' })
      return all
    },
  }
}
export type Attachments = ReturnType<typeof useAttachments>
