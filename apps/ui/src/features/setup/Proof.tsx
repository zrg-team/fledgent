import type { Client } from '@fledgent/contracts'
import { ArrowRight, Check, Scale, Share2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { burst, node } from './effects'
import { answerOf, knownBy, learns, sameIn, sideOf, sumOf, type Plan } from './model'
import { askOf, outcome, short, useAbout } from './words'
import type { Say, Show } from './World'

/** A question, its answer, and where each client has it from. */
type Question = { id: string; ask: string; answer: string; from: (c: Client) => string }

/**
 * The last step asks everybody the same again, and now the answer is the same. It also says how a session
 * knows it: from the file of its client, or because it is told when it starts.
 */
export function Proof({
  plan,
  clients,
  settled,
  setShow,
  look,
  finish,
}: {
  plan: Plan
  clients: readonly Client[]
  /** How many differences were settled. In a new project they come from the settings of the user. */
  settled?: string
  setShow: (show: Show) => void
  /** Leads to what nothing has shown. */
  look: () => void
  finish: (tour: boolean) => void
}) {
  const { t } = useI18n()
  const { source } = useAbout()
  const { from, about, added, autos, answers } = plan
  const questions = useMemo((): Question[] => {
    const told = () => t('setup.toldAtStart')
    // What the user has decided comes first, because they want to see that it counts.
    const list = [...from.list].sort((a, b) => Number(b.id in answers) - Number(a.id in answers))
    return [
      ...(about ? [{ id: 'about', ask: t('setup.askAbout'), answer: short(about), from: told }] : []),
      ...(added.length
        ? [{ id: 'how', ask: t('setup.askHow'), answer: short(added.join(' · ')), from: told }]
        : []),
      ...list.flatMap((x): Question[] => {
        const answer = answerOf(plan, x)
        // Servers are used and not known.
        if (answer === 'leave' || x.area === 'servers') return []
        return [
          {
            ...{ id: x.id, ask: askOf(t, x) },
            answer: short(x.sides.length > 1 ? outcome(t, x, answer) : t(`setup.iHave_${x.area}`)),
            from: (c) => (learns(x, answer, c) ? told() : source(sideOf(x, c)!)),
          },
        ]
      }),
    ].slice(0, 4)
  }, [plan, source, t])
  const [at, ask] = useState(-1)
  const x = questions[at],
    { guessed } = sumOf(plan),
    shares = autos.sync && from.memories > 0,
    others = from.fresh ? Number(settled ?? 0) : 0
  useEffect(() => {
    const timers = [
      setTimeout(() => burst(node('core'), 'good', 70), 250),
      // The first question asks itself.
      setTimeout(() => ask((n) => (n < 0 ? 0 : n)), 900),
    ]
    return () => timers.forEach(clearTimeout)
  }, [])
  useEffect(() => {
    const said = added.length + (about ? 1 : 0)
    const sayOf = (c: Client): Say =>
      x ? { text: x.answer, from: x.from(c), tone: 'good' } : { text: t('setup.iReady'), tone: 'good' }
    setShow({
      ...{ part: sameIn(plan), glow: true, bit: 'party', ask: x?.ask ?? '' },
      counts: Object.fromEntries(clients.map((c) => [c, from.fresh ? said + others : knownBy(plan, c)])),
      links: Object.fromEntries(clients.map((c) => [c, 'good'])),
      says: Object.fromEntries(clients.map((c) => [c, sayOf(c)])),
    })
  }, [plan, x, others, t])
  return (
    <>
      <header className="obHead">
        <h1>{t('setup.readyTitle', { name: plan.name })}</h1>
        <p>{t(questions.length ? 'setup.readySub' : 'setup.readyPlain')}</p>
      </header>
      <footer className="obFoot">
        {questions.length > 1 && (
          <div className="obChips" role="group" aria-label={t('setup.askThem')}>
            {questions.map((p, i) => (
              <button key={p.id} className="obChip" aria-pressed={i === at} onClick={() => ask(i)}>
                {p.ask}
              </button>
            ))}
          </div>
        )}
        <div className="obActs">
          <button className="btn primary obLarge obNext" onClick={() => finish(true)}>
            {t('setup.tour')}
            <ArrowRight />
          </button>
          <button className="btn obLarge" onClick={() => finish(false)}>
            {t('setup.open')}
          </button>
        </div>
        {(shares || others > 0 || guessed > 0) && (
          <div className="obLeft">
            {shares && (
              <p data-done>
                <Share2 />
                <span>{t('setup.sharedAll', { count: from.memories })}</span>
              </p>
            )}
            {others > 0 && (
              <p data-done>
                <Check />
                <span>{t('setup.settledToo', { count: others })}</span>
              </p>
            )}
            {guessed > 0 && (
              <p>
                <Scale />
                <button className="link" onClick={look}>
                  {t('setup.guesses', { count: guessed })}
                </button>
              </p>
            )}
          </div>
        )}
      </footer>
    </>
  )
}
