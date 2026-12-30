import type { Client, View } from '@fledgent/contracts'
import { ArrowRight, Blocks, Check, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { beat, calm } from './calm'
import { burst, fly, node, run } from './effects'
import type { Plan } from './model'
import { plain, short } from './words'
import type { Show } from './World'

/** So many rules of other projects are offered, and only those that fit on a button. */
const offered = 6,
  longest = 90
/** What already counts in other projects of the user, the most common first. */
function usualIn(projects: readonly View[]) {
  const all = new Map<string, { text: string; from: string[] }>()
  for (const { name, policy } of projects) {
    const own = policy.instructions?.split('\n').filter((line) => /^\s*[-*] /.test(line)) ?? []
    for (const line of [...policy.rules.map((r) => r.text), ...own]) {
      const text = plain(line),
        key = text.toLowerCase()
      if (!text || text.length > longest) continue
      const known = all.get(key) ?? { text, from: [] }
      if (!known.from.includes(name)) known.from.push(name)
      all.set(key, known)
    }
  }
  return [...all.values()].sort((a, b) => b.from.length - a.from.length).slice(0, offered)
}

/** The second step of a new project: it is said once, and everybody around the project hears it. */
export function Idea({
  plan,
  clients,
  projects,
  change,
  setShow,
  useApp,
  next,
}: {
  plan: Plan
  clients: readonly Client[]
  projects: readonly View[]
  change: (part: Partial<Plan>) => void
  setShow: (show: Show) => void
  useApp: () => void
  next: () => void
}) {
  const { t, fmt } = useI18n()
  const [about, write] = useState(plan.about),
    [told, tell] = useState(!!plan.about),
    [more, type] = useState(''),
    [heard, hear] = useState('')
  const field = useRef<HTMLTextAreaElement>(null),
    timer = useRef(0)
  const usual = useMemo(() => usualIn(projects), [projects])
  useEffect(() => () => clearTimeout(timer.current), [])
  const example = useExample(!told && !about)
  const has = (text: string) => plan.added.includes(text)

  /** From where it was said into the project, and from there to all of them. */
  async function say(from: Element | null, words: string, part: Partial<Plan>) {
    change(part)
    await fly(from, node('core'), short(words, 60), { takes: 620 })
    for (const c of clients) void run(node('core'), node(c)).then(() => burst(node(c), 'good', 8))
    await beat(420)
    hear(short(words))
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => hear(''), 2600)
  }
  const drop = (text: string) => change({ added: plan.added.filter((x) => x !== text) })
  function flip(el: Element, text: string) {
    if (has(text)) drop(text)
    else void say(el, text, { added: [...plan.added, text] })
  }
  useEffect(() => {
    const count = plan.added.length + (plan.about ? 1 : 0)
    setShow({
      ...{ part: 100, counts: Object.fromEntries(clients.map((c) => [c, count])) },
      bit: heard ? 'done' : told ? 'learning' : 'thinking',
      links: Object.fromEntries(clients.map((c) => [c, 'good'])),
      says: heard ? Object.fromEntries(clients.map((c) => [c, { text: heard, tone: 'good' }])) : {},
    })
  }, [plan, heard, told, clients.length])

  if (!told)
    return (
      <>
        <header className="obHead" key="what">
          <h1>{t('setup.ideaTitle')}</h1>
          <p>{t('setup.ideaSub')}</p>
        </header>
        <footer className="obFoot">
          <form
            className="obTell"
            onSubmit={(e) => {
              e.preventDefault()
              const text = about.trim()
              if (text) void say(field.current, text, { about: text })
              tell(true)
            }}
          >
            <textarea
              ref={field}
              autoFocus
              rows={2}
              maxLength={2000}
              aria-label={t('setup.ideaTitle')}
              placeholder={example}
              value={about}
              onChange={(e) => write(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
                e.preventDefault()
                e.currentTarget.form!.requestSubmit()
              }}
            />
            <button className={about.trim() ? 'btn primary obLarge' : 'btn obLarge'}>
              {about.trim() ? t('setup.tell') : t('setup.skip')}
              <ArrowRight />
            </button>
          </form>
          <button className="link" onClick={useApp}>
            <Blocks />
            {t('setup.withApp')}
          </button>
        </footer>
      </>
    )
  const mine = plan.added.filter((x) => !usual.some((u) => u.text === x))
  return (
    <>
      <header className="obHead" key="how">
        <h1>{t('setup.howTitle')}</h1>
        <p>{t(usual.length ? 'setup.howSub' : 'setup.howOwn')}</p>
      </header>
      <footer className="obFoot">
        <div className="obChips">
          {usual.map(({ text, from }) => (
            <button
              key={text}
              className="obChip"
              aria-pressed={has(text)}
              data-tip={t('setup.fromProjects', { projects: fmt.list(from) })}
              data-side="top"
              onClick={(e) => flip(e.currentTarget, text)}
            >
              {has(text) ? <Check /> : <Plus />}
              {text}
            </button>
          ))}
          {mine.map((x) => (
            <button key={x} className="obChip" aria-pressed="true" onClick={() => drop(x)}>
              <Check />
              {x}
            </button>
          ))}
          <form
            className="obOwn"
            onSubmit={(e) => {
              e.preventDefault()
              const own = more.trim()
              if (!own || has(own)) return
              void say(e.currentTarget, own, { added: [...plan.added, own] })
              type('')
            }}
          >
            <Plus />
            <input
              aria-label={t('setup.addOwn')}
              placeholder={t('setup.addOwn')}
              maxLength={300}
              value={more}
              onChange={(e) => type(e.target.value)}
            />
          </form>
        </div>
        <button className="btn primary obLarge obNext" onClick={next}>
          {t('setup.next')}
          <ArrowRight />
        </button>
      </footer>
    </>
  )
}

/** Examples that are typed into the empty field, one after the other. */
function useExample(on: boolean) {
  const { t } = useI18n()
  const list = [t('setup.example1'), t('setup.example2'), t('setup.example3')]
  const [shown, show] = useState(calm() ? list[0]! : '')
  useEffect(() => {
    if (!on || calm()) return
    let n = 0,
      i = 0,
      timer = 0
    const step = () => {
      const words = list[i % list.length]!
      show(words.slice(0, ++n))
      if (n > words.length) {
        n = 0
        i++
      }
      timer = window.setTimeout(step, n ? 42 : 1900)
    }
    timer = window.setTimeout(step, 700)
    return () => clearTimeout(timer)
  }, [on, t])
  return shown
}
