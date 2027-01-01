import type { MemoryPage, View } from '@fledgent/contracts'
import { Maximize2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { MemoryGraph, useBoard, usePicture } from './MemoryGraph'
import { ofMember } from './model'
import { usePlace } from './store'
import { useOwners } from './useOwners'

const nothing: Pick<MemoryPage, 'list' | 'links'> = { list: [], links: [] }
const noNames = new Map<string, string>()

/**
 * What one member remembers: the graph of the Memory page with this member in the middle, its own notes
 * around it, and those of the project that they lead to.
 */
export function MemberMap({
  member,
  project,
  chosen,
  open,
  enlarge,
  changed,
}: {
  member: string
  project: View
  chosen: string
  open: (id: string) => void
  /** Shows the same on the Memory page, with more room. */
  enlarge: () => void
  /** A session has written something down. */
  changed: () => void
}) {
  const { t } = useI18n()
  const { value: page } = usePlace(project.id)
  const own = useMemo(() => (page ? ofMember(page, member) : nothing), [page, member])
  const owners = useOwners(own.list, project)
  const of = project.id + '.' + member,
    board = useBoard(of),
    drawn = usePicture(of, own, 'member', noNames, '', noNames, owners, member)
  // The list beside it was read at the same time as the first page.
  const seen = useRef(page?.rev)
  useEffect(() => {
    if (seen.current !== undefined && seen.current !== page?.rev) changed()
    seen.current = page?.rev
  }, [page?.rev])
  const none = useCallback(() => {}, [])
  if (!drawn || !own.list.length) return null
  return (
    <div className="memberMap">
      <MemoryGraph
        {...{ board, drawn, project, chosen, open }}
        room="inside"
        // Both hubs only say whose notes these are.
        pick={none}
      />
      <button
        type="button"
        className="iconBtn"
        aria-label={t('team.openMemory')}
        data-tip={t('team.openMemory')}
        onClick={enlarge}
      >
        <Maximize2 />
      </button>
    </div>
  )
}
