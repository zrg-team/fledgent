import { Check, Palette, PanelsTopLeft, Plus, Search } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { View } from '@fledgent/contracts'
import { AgentAvatar } from '../features/agents/AgentAvatars'
import { useI18n } from '../i18n/I18nProvider'

/** A list of all agents below the name of the open one. Typing narrows it down. */
export function AgentSwitcher({
  allProjects,
  agents,
  current,
  choose,
  editIcon,
  add,
}: {
  allProjects: () => void
  agents: View[]
  current: string
  choose: (id: string) => void
  editIcon: (id: string) => void
  add: () => void
}) {
  const { t } = useI18n()
  const [query, search] = useState(''),
    [at, move] = useState(() =>
      Math.max(
        0,
        agents.findIndex((a) => a.id === current),
      ),
    )
  const box = useRef<HTMLUListElement>(null),
    list = useId()
  const wanted = query.trim().toLowerCase()
  const found = agents.filter((a) => (a.name + '\n' + a.root).toLowerCase().includes(wanted))
  useEffect(() => {
    box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [at, query])
  function key(e: KeyboardEvent) {
    if (!found.length) return
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step) move((at + step + found.length) % found.length)
    else if (e.key === 'Enter' && found[at]) choose(found[at].id)
    else return
    e.preventDefault()
  }
  return (
    <>
      <label className="popSearch">
        <Search />
        <input
          autoFocus
          role="combobox"
          aria-haspopup="grid"
          aria-expanded="true"
          aria-controls={list}
          aria-activedescendant={found[at] && list + found[at].id}
          aria-label={t('app.searchRepo')}
          placeholder={t('app.searchRepo')}
          value={query}
          onKeyDown={key}
          onChange={(e) => {
            search(e.target.value)
            move(0)
          }}
        />
      </label>
      <ul id={list} ref={box} role="grid" aria-label={t('app.switchAgent')}>
        {found.map((a, i) => (
          <li
            key={a.id}
            role="row"
            aria-selected={i === at}
            onPointerMove={() => move(i)}
            onFocus={() => move(i)}
          >
            <div role="gridcell" id={list + a.id}>
              <button className="switchAgent" tabIndex={-1} onClick={() => choose(a.id)}>
                <AgentAvatar id={a.id} />
                <span>
                  <b className="cut">{a.name}</b>
                  <small className="cut" title={a.root}>
                    {a.root}
                  </small>
                </span>
                {a.id === current && <Check />}
              </button>
            </div>
            <div role="gridcell">
              <button
                className="iconBtn small"
                tabIndex={i === at ? 0 : -1}
                aria-haspopup="dialog"
                aria-label={t('agents.editNamed', { name: a.name })}
                data-tip={t('agents.editIcon')}
                onClick={() => editIcon(a.id)}
              >
                <Palette />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {!found.length && <p>{t('app.noAgent')}</p>}
      <button className="switchAdd" onClick={allProjects}>
        <PanelsTopLeft />
        {t('app.allProjects')}
      </button>
      <button className="switchAdd" onClick={add}>
        <Plus />
        {t('app.addAgent')}
      </button>
    </>
  )
}
