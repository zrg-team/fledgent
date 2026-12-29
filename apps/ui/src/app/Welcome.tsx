import {
  ArrowRight,
  Blocks,
  Cable,
  Check,
  FileText,
  FolderPlus,
  GraduationCap,
  LockKeyhole,
  MessagesSquare,
  Wrench,
} from 'lucide-react'
import type { CSSProperties } from 'react'
import { Brand } from '../components/Brand'
import { useI18n } from '../i18n/I18nProvider'
import { allNames } from '../lib/clients'

/** What an agent grows from, with its place around the figure in percent. */
const context = [
  { id: 'sessions', icon: MessagesSquare, x: 9, y: 26 },
  { id: 'skills', icon: GraduationCap, x: 15, y: 80 },
  { id: 'documents', icon: FileText, x: 31, y: 6 },
  { id: 'servers', icon: Cable, x: 91, y: 26 },
  { id: 'tools', icon: Wrench, x: 85, y: 80 },
  { id: 'apps', icon: Blocks, x: 69, y: 6 },
] as const

/** Shown until the first agent exists. */
export function Welcome({ create, choose }: { create: () => void; choose: () => void }) {
  const { t, fmt } = useI18n()
  return (
    <>
      <div className="welcomeSky" aria-hidden="true">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          {context.map(({ id, x, y }) => (
            <path
              key={id}
              vectorEffect="non-scaling-stroke"
              d={`M${x} ${y}C${(x + 50) / 2} ${y} ${(x + 50) / 2} 50 50 50`}
            />
          ))}
        </svg>
        <span className="welcomeBit">
          <Brand scene="wave" />
        </span>
        {context.map(({ id, icon: Icon, x, y }, i) => (
          <span
            key={id}
            className="welcomeItem"
            style={{ left: x + '%', top: y + '%', '--late': -i * 1.1 + 's' } as CSSProperties}
          >
            <Icon />
            {t(`app.context_${id}`)}
          </span>
        ))}
      </div>
      <h1>{t('app.welcomeTitle')}</h1>
      <p>{t('app.welcomeBody')}</p>
      <div className="flex">
        <button className="btn primary" onClick={create}>
          <FolderPlus />
          {t('app.chooseFolder')}
        </button>
        <button className="btn" onClick={choose}>
          <Blocks />
          {t('app.chooseApp')}
        </button>
        <button
          className="btn ghost"
          onClick={() => {
            location.search = '?sample'
          }}
        >
          {t('app.exploreSample')}
          <ArrowRight />
        </button>
      </div>
      <ul>
        <li>
          <LockKeyhole />
          {t('app.promiseLocal')}
        </li>
        <li>
          <Check />
          {t('app.promiseNoKey')}
        </li>
        <li>
          <Check />
          {t('app.promiseClients', { clients: fmt.list(allNames) })}
        </li>
      </ul>
    </>
  )
}
