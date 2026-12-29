import { type Client, type PartKind, type PartState } from '@fledgent/contracts'
import { translateText, type Text } from '@fledgent/i18n'
import {
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleSlash,
  LoaderCircle,
  TriangleAlert,
} from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { skillTitle, toolOf, type PartRow } from './model'

export type ShownState = PartRow['state'] | PartState | 'waiting'
export type ShownPart = {
  kind: PartKind | 'folder' | 'brief'
  id: string
  state: ShownState
  why?: Text
}

const icons = {
  ok: CircleCheck,
  done: CircleCheck,
  there: CircleCheck,
  doing: LoaderCircle,
  waiting: CircleDashed,
  missed: TriangleAlert,
  gone: TriangleAlert,
  off: CircleSlash,
  out: CircleMinus,
} satisfies Record<ShownState, unknown>

/** The parts of an app with their state. `short` is for many of them where most are all right. */
export function PartList({ rows, short = false }: { rows: ShownPart[]; short?: boolean }) {
  const { t } = useI18n()
  const title = ({ kind, id }: ShownPart) =>
    kind === 'skill'
      ? skillTitle(id)
      : kind === 'tool'
        ? toolOf(id, t).title
        : kind === 'profile'
          ? t('apps.part_profile', { client: names[id as Client] ?? id })
          : t(`apps.part_${kind}`)
  return (
    <ul className="partList" data-short={short || undefined}>
      {rows.map((r) => {
        const Icon = icons[r.state]
        return (
          <li key={r.kind + r.id} data-state={r.state}>
            <Icon className={r.state === 'doing' ? 'turning' : ''} />
            <span>
              <b>{title(r)}</b>
              {r.why && <small>{translateText(r.why, t)}</small>}
            </span>
            {!(short && r.state === 'ok') && <small>{t(`apps.state_${r.state}`)}</small>}
          </li>
        )
      })}
    </ul>
  )
}
