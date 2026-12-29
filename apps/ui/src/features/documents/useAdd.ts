import { useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { canPick, chooseDocuments, folder } from '../../services/api'

export { canPick }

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
  /** Says whether something was chosen and read. */
  async function pick(kind: 'files' | 'folder') {
    setFailed(false)
    let paths: (string | null)[]
    try {
      paths = kind === 'folder' ? [await folder()] : await chooseDocuments()
    } catch {
      setFailed(true)
      return false
    }
    const chosen = paths.filter((p): p is string => !!p)
    return chosen.length > 0 && add(chosen)
  }
  return { add, pick, failed }
}
