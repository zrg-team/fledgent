import { useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { chooseDocuments, demo, folder, native } from '../../services/api'

/** The web version has no file picker that gives a path, so the user types it there. */
export const canPick = native && !demo

/** Adds files or a folder and reads them at once. */
export function useAdd(ctx: Ctx) {
  // The agent can change while the picker is open.
  const latest = useRef(ctx)
  latest.current = ctx
  const [failed, setFailed] = useState(false)
  const add = (paths: string[], topic?: string) =>
    latest.current.send({
      op: 'readDocuments',
      add: paths,
      ...(topic !== undefined && { file: paths[0], topic: topic || undefined }),
    })
  async function pick(kind: 'files' | 'folder') {
    setFailed(false)
    let paths: (string | null)[]
    try {
      paths = kind === 'folder' ? [await folder()] : await chooseDocuments()
    } catch {
      setFailed(true)
      return
    }
    const chosen = paths.filter((p): p is string => !!p)
    if (chosen.length) await add(chosen)
  }
  return { add, pick, failed }
}
