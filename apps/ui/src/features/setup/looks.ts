import { clients, type FolderLook, type FoundFolder, type Memory, type View } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { useEffect, useMemo, useState } from 'react'
import { localizeSample } from '../../demo/localize'
import { useI18n } from '../../i18n/I18nProvider'
import { untilSeen } from '../../lib/sight'
import { demo, guides, memory, setupFound, setupLook, syncLook } from '../../services/api'
import { foundOf, type Found } from './model'

type Looked = { look: FolderLook; took: number }
/** What was found in a folder, so that a click on it shows that at once. */
const looks = new Map<string, Promise<Looked>>()
async function measured(ask: () => Promise<FolderLook>): Promise<Looked> {
  const began = performance.now(),
    look = await ask()
  return { look, took: (performance.now() - began) / 1000 }
}
/** Compares what the clients know about a folder that is no project yet. */
export function lookAt(root: string) {
  const known = looks.get(root)
  if (known) return known
  const next = measured(() => setupLook(root))
  looks.set(root, next)
  next.catch(() => looks.delete(root))
  return next
}
/** The same for a project, whose setup is not finished. */
export const lookAgain = (a: View) =>
  measured(async (): Promise<FolderLook> => {
    const [sync, { files }, home] = await Promise.all([syncLook(a.id), guides(a.id), memory.home()])
    const place = home?.places.find((p) => p.agent === a.id),
      sessions = (c: (typeof clients)[number]) => a.scan.totals[c],
      worked = clients.filter((c) => sessions(c) || place?.clients[c])
    const found: FoundFolder = {
      ...{ path: a.root, name: a.name, used: 0, memories: place?.count ?? 0 },
      clients: worked.sort((x, y) => sessions(y) - sessions(x)),
      sessions: worked.reduce((n, c) => n + sessions(c), 0),
    }
    const memories = place?.clients ?? {}
    return { root: a.root, name: a.name, found, place: place?.id, memories, guides: files, sync }
  })
/** What the page shows of it, in the language of the user. */
export const shownOf = ({ look, took }: Looked, t: Translator): Found =>
  foundOf(demo ? localizeSample(look, t) : look, took)

/** So many of the folders are compared before anybody asks. The list shows how they are. */
const ahead = 12

/** Folders in which clients have worked, and how much differs in each. Nothing until the answer. */
export function useFolders() {
  const [folders, find] = useState<FoundFolder[]>(),
    [counts, count] = useState<Record<string, number>>({})
  useEffect(() => {
    let stopped = false
    // Files can have changed since the page was open the last time.
    looks.clear()
    async function look() {
      // An older service does not know the question. Any folder can still be chosen.
      const all = await setupFound().catch(() => [])
      if (stopped) return
      find(all)
      // One after the other, so that the computer has time for a click.
      for (const { path } of all.slice(0, ahead)) {
        await untilSeen()
        if (stopped) return
        const looked = await lookAt(path).catch(() => undefined)
        if (looked && !stopped) count((old) => ({ ...old, [path]: foundOf(looked.look, 0).list.length }))
      }
    }
    void look()
    return () => void (stopped = true)
  }, [])
  return { folders, counts }
}

/** Memories that not every client has. Nothing until they are read. */
export function useLone({ place, clients }: Found): Memory[] | undefined {
  const { t } = useI18n()
  const [list, show] = useState<Memory[]>()
  useEffect(() => {
    if (!place) return
    let stopped = false
    memory.place(place).then(
      (page) => !stopped && show(page?.list),
      () => !stopped && show([]),
    )
    return () => void (stopped = true)
  }, [place])
  return useMemo(() => {
    if (!place) return []
    // The list of the notes is no memory itself.
    const own = list?.filter(
      (m) => !m.hows.includes('index') && clients.some((c) => !m.clients.includes(c)),
    )
    return own && (demo ? localizeSample(own, t) : own)
  }, [place, list, clients, t])
}
