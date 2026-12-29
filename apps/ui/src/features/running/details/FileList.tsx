import type { LiveFile } from '@fledgent/contracts'
import { ChevronRight, Copy, Folder, Lock, Search } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'
import { Count } from '../Count'
import { fileOf, folderOf, groupsOf, linesOf, ownOf, type FileGroup } from '../files'
import type { Session } from '../model'
import type { Open } from '../nodes'
import { Part } from './parts'

/** So many groups are shown between the other parts of a session. */
const few = 3
const icons = { folder: Folder, same: Copy, made: Lock }

/**
 * What a session has changed. Many files stay easy to read: they are in their folders, the same small
 * change in many files is one line, and what a program has written comes last.
 */
export function FileList({ s, open, short }: { s: Session; open: Open; short?: boolean }) {
  const { t } = useI18n()
  const [text, find] = useState('')
  const words = text.trim().toLowerCase()
  const found = words ? s.files.filter((f) => f.path.toLowerCase().includes(words)) : s.files
  const groups = groupsOf(found)
  // A few files need no folders to open.
  const plain = s.files.length <= 6
  const [opened, set] = useState<ReadonlySet<string>>(
    () => new Set(short ? [] : groups.slice(0, 1).map((g) => g.key)),
  )
  const all = linesOf(ownOf(s.files))
  const shown = short && !plain ? groups.slice(0, few) : groups
  const left = groups.length - shown.length
  function toggle(key: string) {
    const next = new Set(opened)
    if (!next.delete(key)) next.add(key)
    set(next)
  }
  return (
    <Part name={t('running.files', { count: ownOf(s.files).length })} value={<Count {...all} />}>
      {!short && !plain && (
        <label className="field">
          <Search />
          <input
            type="search"
            value={text}
            placeholder={t('running.findFile')}
            aria-label={t('running.findFile')}
            onChange={(e) => find(e.target.value)}
          />
        </label>
      )}
      {plain ? (
        <ul className="rowList rnFiles">
          {found.map((f) => (
            <FileRow key={f.path} f={f} s={s} open={open} whole />
          ))}
        </ul>
      ) : (
        <ul className="rowList rnFiles">
          {shown.map((g) => (
            <Group
              key={g.key}
              g={g}
              s={s}
              open={open}
              shown={!!words || opened.has(g.key)}
              toggle={() => toggle(g.key)}
            />
          ))}
          {left > 0 && (
            <li>
              <button onClick={() => open({ pane: 'files', session: s.id })}>
                <span>{t('running.allFiles')}</span>
                <ChevronRight />
              </button>
            </li>
          )}
          {!groups.length && <li className="row">{t('running.noFile')}</li>}
        </ul>
      )}
    </Part>
  )
}

function Group({
  g,
  s,
  open,
  shown,
  toggle,
}: {
  g: FileGroup
  s: Session
  open: Open
  shown: boolean
  toggle: () => void
}) {
  const { t } = useI18n()
  const Icon = icons[g.kind]
  const name = g.kind === 'same' ? g.key : g.kind === 'made' ? t('running.madeFiles') : g.key || './'
  return (
    <>
      <li>
        <button aria-expanded={shown} className="rnFolder" onClick={toggle}>
          <ChevronRight />
          <Icon />
          <span className="cut" title={name}>
            {name}
            {g.kind === 'same' && <small>{t('running.sameChange')}</small>}
          </span>
          <small>{t('running.fileCount', { count: g.list.length })}</small>
          <Count {...linesOf(g.list)} />
        </button>
      </li>
      {shown &&
        g.list.map((f) => <FileRow key={f.path} f={f} s={s} open={open} whole={g.kind !== 'folder'} />)}
    </>
  )
}

function FileRow({ f, s, open, whole }: { f: LiveFile; s: Session; open: Open; whole?: boolean }) {
  const { t } = useI18n()
  return (
    <li>
      <button
        className="rnFile"
        data-how={f.how}
        onClick={() => open({ pane: 'file', session: s.id, path: f.path })}
      >
        <i title={t(`running.how_${f.how}`)}>{t(`running.how_${f.how}`).charAt(0)}</i>
        <span className="cut" title={f.path}>
          {fileOf(f.path)}
          {whole && <small>{folderOf(f.path)}</small>}
        </span>
        {f.also && <small data-asks>{t('running.twoSessions')}</small>}
        <Count {...f} />
      </button>
    </li>
  )
}
