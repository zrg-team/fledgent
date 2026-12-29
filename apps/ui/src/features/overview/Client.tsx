import { clients, type Client, type Guides } from '@fledgent/contracts'
import { Brain, Check, Copy, GraduationCap, Play, RefreshCw, ScrollText } from 'lucide-react'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import type { Shared } from './Board'
import { hurdle, sayMade } from './model'
import { Quick, Row } from './parts'

type Props = Shared & { c: Client }
const hurdles = {
  missing: 'common.cliMissing',
  edited: 'common.state_modified',
  older: 'overview.older',
} as const

/** A client, what a session of it starts with, and the button that starts one. */
export function ClientRow({ ctx, whole: { skills, memory }, folds, c }: Props) {
  const { t } = useI18n()
  const { a } = ctx
  const why = hurdle(a, c)
  const gets = sayMade(
    skills.filter((x) => x.has).length,
    memory?.list.filter((m) => m.clients.includes(c)).length ?? 0,
    t,
  )
  return (
    <Row id={'client-' + c} folds={folds} label={names[c]} name="whWho">
      <Logo index={clients.indexOf(c)} />
      <span>
        <b className="cut">{names[c]}</b>
        <small className="cut" data-asks={!!why || undefined}>
          {!why && <Check aria-label={t('overview.knows')} />}
          {why
            ? t(hurdles[why])
            : gets.length
              ? t('overview.gets', { what: gets.join(' · ') })
              : t('overview.getsNothing')}
        </small>
      </span>
      {why === 'missing' ? null : why === 'edited' ? (
        <Quick
          icon={Copy}
          name={t('overview.copyPath')}
          tip={a.profiles[c].path}
          act={async () => ctx.copy(a.profiles[c].path)}
        />
      ) : why ? (
        <Quick
          icon={RefreshCw}
          as="asks"
          name={t('overview.update')}
          act={() => ctx.send({ op: 'install', client: c })}
        />
      ) : (
        <Quick
          icon={Play}
          name={t('overview.start')}
          tip={t('freehand.runWith', { client: names[c] })}
          act={() => ctx.run(a.id, c)}
        />
      )}
    </Row>
  )
}

/** What of the project a session of this client starts with, out of all there is. */
export function ClientFacts({ ctx, whole: { skills, memory }, guides, c }: Props & { guides?: Guides }) {
  const { t } = useI18n()
  const why = hurdle(ctx.a, c)
  const memories = memory?.list ?? []
  const rows = [
    { icon: GraduationCap, name: t('grown.skillsTitle'), of: skills.filter((x) => x.has).length },
    {
      icon: Brain,
      name: t('app.page_memory'),
      of: memories.length,
      n: memories.filter((m) => m.clients.includes(c)).length,
    },
    {
      icon: ScrollText,
      name: t('guides.title'),
      of: guides?.files.length ?? 0,
      n: guides?.files.filter((f) => f.clients.includes(c)).length ?? 0,
    },
  ]
  return (
    <div className="nodeBody whBody whFacts">
      {why === 'missing' && <p>{t('terminals.notInPath', { client: names[c] })}</p>}
      {why === 'edited' && (
        <p>
          {t('terminals.modified')} <code>{ctx.a.profiles[c].path}</code>
        </p>
      )}
      <small>{t('overview.startsWith')}</small>
      <div className="nodeLines">
        {rows.map(({ icon: Icon, name, of, n = of }) => (
          <div key={name} className="nodeLine isFact" data-less={n < of || undefined}>
            <Icon />
            <span className="cut">{name}</span>
            <em>{of ? t('overview.nOf', { n, of }) : '–'}</em>
          </div>
        ))}
      </div>
    </div>
  )
}
