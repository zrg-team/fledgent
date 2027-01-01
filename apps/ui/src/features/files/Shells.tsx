import {
  ChevronDown,
  Fish,
  GitBranch,
  Layers,
  Maximize2,
  Minimize2,
  Plus,
  Shell,
  SquareChevronRight,
  SquareTerminal,
  TriangleAlert,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Popover } from '../../components/Popover'
import { Splitter } from '../../components/Splitter'
import { Terminal } from '../../components/Terminal'
import { useI18n } from '../../i18n/I18nProvider'
import { Tool } from '../preview/Toolbar'
import type { Shells as Use } from './useShells'

const icons: Record<string, LucideIcon> = {
  pwsh: SquareChevronRight,
  powershell: SquareChevronRight,
  'git-bash': GitBranch,
  fish: Fish,
  nu: Shell,
}
const iconOf = (shell: string) => icons[shell] ?? (shell.startsWith('wsl-') ? Layers : SquareTerminal)

/** The same keys as in most editors. They are written like this on a Mac, too. */
const showKey = 'Ctrl `',
  newKey = 'Ctrl Shift `'

/**
 * The terminals at the bottom of **Files**: one line with a tab for each, and the chosen one below
 * it. Only that one is drawn. The others go on without costing anything.
 */
export function Shells({ of }: { of: Use }) {
  const { t } = useI18n()
  const { box, list, at, open, kinds, usual, full, acts } = of
  const [choosing, offer] = useState(false)
  const more = useRef<HTMLButtonElement>(null),
    tabs = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const tab = tabs.current?.querySelector('[aria-selected="true"]')?.parentElement
    tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [at?.id, list.length, open])
  /** Arrow keys move between the tabs. Delete closes one. */
  function move(e: KeyboardEvent<HTMLDivElement>) {
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')]
    const place = all.indexOf(e.target as HTMLElement)
    if (place < 0) return
    if (e.key === 'Delete') return void acts.close(list[place]!.id)
    const to = { ArrowRight: place + 1, ArrowLeft: place - 1, Home: 0, End: all.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    all[(to + all.length) % all.length]!.focus()
  }
  return (
    <section
      ref={box}
      className="shells"
      data-open={open}
      data-some={!!list.length}
      data-foot={full ? undefined : true}
      aria-label={t('shells.title')}
    >
      {open && !full && <Splitter edge="top" resize={acts.resize} />}
      <header>
        <button
          className="shellsName"
          data-side="top"
          data-tip={
            t(open ? 'shells.hide' : list.length ? 'shells.show' : 'shells.first') + ' · ' + showKey
          }
          aria-label={t('shells.title')}
          aria-pressed={open}
          aria-keyshortcuts="Control+`"
          onClick={() => (open ? acts.show(false) : acts.toggle())}
        >
          <SquareTerminal />
          <span>{t('shells.title')}</span>
        </button>
        {!!list.length && (
          <div
            ref={tabs}
            className="shellTabs"
            role="tablist"
            aria-label={t('shells.all')}
            onKeyDown={move}
          >
            {list.map((x) => {
              const on = open && x === at,
                Icon = x.ended ? TriangleAlert : iconOf(x.shell)
              return (
                <span
                  key={x.id}
                  role="presentation"
                  data-on={on}
                  data-ended={!!x.ended}
                  // The middle button closes a tab, like everywhere.
                  onAuxClick={(e) => e.button === 1 && void acts.close(x.id)}
                  onMouseDown={(e) => e.button === 1 && e.preventDefault()}
                >
                  <button
                    role="tab"
                    aria-selected={on}
                    tabIndex={x === at ? 0 : -1}
                    onClick={() => acts.choose(x.id)}
                  >
                    <Icon />
                    <span className="cut">{x.name}</span>
                  </button>
                  <Tool
                    icon={X}
                    label={t('shells.close', { name: x.name })}
                    act={() => void acts.close(x.id)}
                  />
                </span>
              )
            })}
          </div>
        )}
        {usual && (
          <span className="shellsNew">
            <button
              className="iconBtn"
              data-side="top"
              data-tip={t('shells.start', { name: usual.name }) + ' · ' + newKey}
              aria-label={t('shells.start', { name: usual.name })}
              aria-keyshortcuts="Control+Shift+`"
              onClick={() => void acts.start()}
            >
              <Plus />
            </button>
            <button
              ref={more}
              className="iconBtn"
              data-side="top"
              data-tip={t('shells.choose')}
              aria-label={t('shells.choose')}
              aria-haspopup="menu"
              aria-expanded={choosing}
              onClick={() => {
                if (!choosing) void acts.kinds().catch(() => {})
                offer(!choosing)
              }}
            >
              <ChevronDown />
            </button>
          </span>
        )}
        {open && (
          <span className="shellsRoom">
            <Tool
              icon={full ? Minimize2 : Maximize2}
              label={t(full ? 'shells.smaller' : 'shells.larger')}
              act={() => {
                of.fill(!full)
                acts.focus()
              }}
            />
            <Tool icon={ChevronDown} label={t('shells.hide')} act={() => acts.show(false)} />
          </span>
        )}
      </header>
      {open && (
        <Terminal
          id={at!.id}
          label={at!.name}
          shell
          active={of.typing}
          files={{ find: acts.find, open: (hit, outside) => void acts.follow(hit, outside) }}
          ended={acts.ended}
        />
      )}
      {choosing && (
        <Popover at={more} role="menu" label={t('shells.choose')} close={() => offer(false)}>
          <h3>{t('shells.choose')}</h3>
          {kinds.map(({ id, name }) => {
            const Icon = iconOf(id)
            return (
              <button
                key={id}
                role="menuitem"
                onClick={() => {
                  offer(false)
                  void acts.start(id)
                }}
              >
                <Icon />
                <span className="cut">{name}</span>
              </button>
            )
          })}
        </Popover>
      )}
    </section>
  )
}
