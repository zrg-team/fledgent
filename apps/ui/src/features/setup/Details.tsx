import type { Client, Memory, Mismatch } from '@fledgent/contracts'
import { Check, CircleSlash2, FileText, Minus } from 'lucide-react'
import { ClientLogo } from '../../components/ClientLogo'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Facts } from '../../components/details/Facts'
import { RuleText } from '../../components/RuleText'
import { useI18n } from '../../i18n/I18nProvider'
import { kindIcon } from './icons'
import { answerOf, canGuess, canPick, sideOf, skips, type Answer, type Plan } from './model'
import { listOf, placeOf, titleOf, useAbout } from './words'

/** Everything about one row, to the right of the list: whole sentences, where they stand and what counts. */
export function Details({
  plan,
  lone,
  clients,
  of,
  close,
  pick,
}: {
  plan: Plan
  lone?: Memory[]
  clients: readonly Client[]
  of: string
  close: () => void
  pick: (id: string, answer: Answer) => void
}) {
  const x = plan.from.list.find((x) => x.id === of),
    memory = lone?.find((x) => x.id === of)
  return (
    <DetailsPanel of={of} close={close}>
      {x ? <One {...{ plan, x, clients, pick }} /> : memory && <Other x={memory} clients={clients} />}
    </DetailsPanel>
  )
}

function One({
  plan,
  x,
  clients,
  pick,
}: {
  plan: Plan
  x: Mismatch
  clients: readonly Client[]
  pick: (id: string, answer: Answer) => void
}) {
  const { t } = useI18n()
  const about = useAbout()
  const answer = answerOf(plan, x),
    single = x.sides.length < 2,
    free = canPick(x),
    without = clients.filter((c) => skips(x, c) || !sideOf(x, c)),
    Icon = kindIcon[x.area]
  // The reason why it stays also counts when the user has chosen something.
  const proof = about.proof(x),
    why = about.why(plan, x)
  return (
    <>
      <DetailsTitle kind={t(`setup.one_${x.area}`)} mark={<Icon />}>
        {titleOf(x)}
      </DetailsTitle>
      <div className="suProof">
        <p>{why}</p>
        {canGuess(x) ? <small>{t('setup.noProof')}</small> : why !== proof && <small>{proof}</small>}
        {x.parts?.map((p) => (
          <small key={p.what}>{t(`sync.part_${p.what}`, { names: p.names.join(', ') })}</small>
        ))}
        {!!x.files?.length && <small>{t('sync.files', { files: x.files.join(', ') })}</small>}
        {x.whole !== undefined && <small>{t('sync.whole', { count: x.whole })}</small>}
      </div>
      <div className="suSides">
        {x.sides.map((s, i) => (
          <section key={s.key} data-right={answer === i || undefined}>
            <header>
              {s.clients.map((c) => (
                <span key={c}>
                  <ClientLogo c={c} />
                </span>
              ))}
            </header>
            {s.text && (!single || s.above) && (
              <p>
                {s.above && <small>{s.above}</small>}
                <RuleText text={s.text} />
              </p>
            )}
            {(s.places.length ? s.places : [undefined]).map((p, n) => (
              <small key={n}>
                <FileText />
                <span>
                  {[
                    p?.file ?? placeOf(t, s),
                    p?.line && t('setup.line', { line: p.line }),
                    s.version,
                    s.at && about.ago(s.at),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </small>
            ))}
            {free && (
              <button className="btn small" aria-pressed={answer === i} onClick={() => pick(x.id, i)}>
                {answer === i && <Check />}
                {t(
                  answer === i
                    ? single
                      ? 'setup.allGet'
                      : 'setup.counts'
                    : single
                      ? 'setup.give'
                      : 'setup.use',
                )}
              </button>
            )}
          </section>
        ))}
        {without.length > 0 && (
          <section data-none>
            {without.map((c) => (
              <span key={c}>
                <ClientLogo c={c} />
                <em>
                  {skips(x, c) ? <CircleSlash2 /> : <Minus />}
                  {t(skips(x, c) ? 'setup.skips' : 'setup.lacks')}
                </em>
              </span>
            ))}
          </section>
        )}
      </div>
      {free && (
        <div className="suMore">
          <button
            className="btn small"
            aria-pressed={answer === 'leave'}
            onClick={() => pick(x.id, 'leave')}
          >
            {answer === 'leave' && <Check />}
            {t(answer === 'leave' ? 'setup.staysApart' : 'setup.leaveIt')}
          </button>
        </div>
      )}
      <p className="suStays">
        {t(
          answer === 'leave' ? 'setup.leftHint' : x.how === 'route' ? 'setup.routeHint' : 'setup.stays',
        )}
      </p>
    </>
  )
}

function Other({ x, clients }: { x: Memory; clients: readonly Client[] }) {
  const { t, fmt } = useI18n()
  const about = useAbout()
  const Icon = kindIcon.memory,
    readers = (list: readonly Client[]) => (
      <span className="suReaders">
        {list.map((c) => (
          <span key={c}>
            <ClientLogo c={c} />
          </span>
        ))}
      </span>
    )
  return (
    <>
      <DetailsTitle kind={t('setup.one_memory')} mark={<Icon />}>
        {x.title}
      </DetailsTitle>
      {x.text !== x.title && <p>{x.text}</p>}
      <Facts
        rows={[
          [t('setup.known'), readers(x.clients)],
          [t('setup.learnIt'), readers(clients.filter((c) => !x.clients.includes(c)))],
          [t('setup.changed'), about.ago(x.at)],
        ]}
      />
      <p>{t('setup.loneHint', { clients: listOf(fmt, x.clients) })}</p>
    </>
  )
}
