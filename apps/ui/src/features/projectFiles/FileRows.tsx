import {
  Braces,
  ChevronRight,
  CircleAlert,
  FileX,
  Folder,
  GraduationCap,
  KeyRound,
  Link2,
  ListChecks,
  LoaderCircle,
  PencilLine,
  ScrollText,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { asks, skillFolder, type FileState, type Row } from './model'
import { partIn } from './parts'

const kindIcons: Record<Row['kind'], LucideIcon> = {
  instructions: ScrollText,
  rules: ListChecks,
  skill: GraduationCap,
  about: Braces,
}
const stateIcons: Record<FileState, LucideIcon> = {
  outside: PencilLine,
  both: CircleAlert,
  broken: CircleAlert,
  missing: FileX,
  waits: LoaderCircle,
  key: KeyRound,
  link: Link2,
  newer: CircleAlert,
}
/** More than these quiet skills are one line that opens. */
const few = 4
/** More than these of one kind stand out: one click settles them, so nobody has to see each. */
const many = 4

export type Acts = {
  busy: boolean
  /** Missing where nothing can show it. */
  openFile?: (row: Row) => void
  /** To where the text with the key is, which is not in the file yet. */
  openText: (row: Row) => void
  undo: (row: Row) => void
  restore: (row: Row) => void
  notKey: (row: Row) => void
  /** Missing where this copy of the app is not updated by itself. */
  update?: () => void
  settle: (row: Row, keep: 'app' | 'file') => void
}

/** The files of a project. What stands out comes first, and quiet skills are one line. */
export function FileRows({ rows, acts }: { rows: Row[]; acts: Acts }) {
  const { t } = useI18n()
  const [open, show] = useState(false)
  const of = (state: FileState) => rows.filter((r) => r.state === state)
  const both = of('both'),
    outside = of('outside'),
    rest = rows.filter((r) => asks(r) && r.state !== 'both')
  const quiet = rows.filter((r) => !r.state),
    skills = quiet.filter((r) => r.kind === 'skill'),
    folded = skills.length > few || (quiet.length < rows.length && skills.length > 1)
  const line = (r: Row) => (
    <FileRow key={r.file} row={r} acts={acts} alone={both.length === 1 && r.state === 'both'} />
  )
  return (
    <ul className="rowList pfRows">
      <Many rows={both} line={line} />
      <Many rows={rest} line={line} />
      {of('waits').map(line)}
      <Many rows={outside} line={line} />
      {quiet.filter((r) => r.kind !== 'skill').map(line)}
      {folded ? (
        <li>
          <button type="button" aria-expanded={open} onClick={() => show(!open)}>
            <Folder />
            <span>
              <b>{skillFolder}</b>
              <small>{t('projectFiles.skills', { count: skills.length })}</small>
            </span>
            <ChevronRight className="pfFold" />
          </button>
        </li>
      ) : (
        skills.map(line)
      )}
      {folded && open && skills.map(line)}
    </ul>
  )
}

/** The first ones, and the others after a click. */
function Many({ rows, line }: { rows: Row[]; line: (row: Row) => React.ReactNode }) {
  const { t } = useI18n()
  const [all, show] = useState(false)
  const long = rows.length > many
  return (
    <>
      {(long && !all ? rows.slice(0, many - 1) : rows).map(line)}
      {long && (
        <li>
          <button type="button" aria-expanded={all} onClick={() => show(!all)}>
            {rows[0]!.state === 'outside' ? <PencilLine /> : <CircleAlert />}
            <span>
              {all ? t('projectFiles.showFewer') : t('projectFiles.showAll', { count: rows.length })}
            </span>
            <ChevronRight className="pfFold" />
          </button>
        </li>
      )}
    </>
  )
}

/** What a file is, or what stands out about it. */
function useAbout({ state, kind, count, line, why, edit, keys }: Row) {
  const { t, fmt } = useI18n()
  const key = keys?.[0]
  if (state === 'outside') return t('projectFiles.state_outside', { at: fmt.moment(edit!.at) })
  if (state === 'key')
    return key ? t('projectFiles.state_key', { line: key.line, text: key.hint }) : t('settings.file_key')
  if (state === 'broken' && why)
    return line
      ? t('projectFiles.state_brokenLine', { line, why: t(`settings.file_${why}`) })
      : t('projectFiles.state_broken', { why: t(`settings.file_${why}`) })
  if (state && state !== 'broken') return t(`projectFiles.state_${state}`)
  return kind === 'rules' ? t('projectFiles.about_rules', { count }) : t(`projectFiles.about_${kind}`)
}

function FileRow({ row, acts, alone }: { row: Row; acts: Acts; alone: boolean }) {
  const { t, fmt } = useI18n()
  const [open, show] = useState(alone)
  const { state, kind, file, edit, clash } = row
  const Icon = state ? stateIcons[state] : kindIcons[kind],
    about = useAbout(row)
  const action = (name: string, act: () => void, more?: boolean) => (
    <button
      type="button"
      className="btn small"
      aria-expanded={more}
      disabled={acts.busy && more === undefined}
      onClick={act}
    >
      {name}
    </button>
  )
  return (
    <li data-state={state} data-ask={asks(row) || undefined}>
      <div className="row" data-quiet={!state || undefined}>
        <Icon className={state === 'waits' ? 'turning' : undefined} />
        <span>
          <b>{file}</b>
          <small>{about}</small>
        </span>
        <div className="pfActs">
          {state === 'outside' && (
            <>
              {action(
                t(open ? 'projectFiles.hideChange' : 'projectFiles.showChange'),
                () => show(!open),
                open,
              )}
              {action(t('projectFiles.undo'), () => acts.undo(row))}
            </>
          )}
          {state === 'both' && clash && action(t('projectFiles.compare'), () => show(!open), open)}
          {(state === 'broken' || state === 'link') &&
            acts.openFile &&
            action(t('projectFiles.openFile'), () => acts.openFile?.(row))}
          {(state === 'broken' || state === 'missing') &&
            action(t('projectFiles.restore'), () => acts.restore(row))}
          {state === 'key' && (
            <>
              {action(t('projectFiles.openText'), () => acts.openText(row))}
              {action(t('projectFiles.notKey', { count: row.keys?.length ?? 1 }), () =>
                acts.notKey(row),
              )}
            </>
          )}
          {state === 'newer' && acts.update && action(t('projectFiles.update'), acts.update)}
        </div>
      </div>
      {open && edit && (
        <div className="pfDiff">
          {edit.less.map((x, i) => (
            <p key={i} data-d="less">
              {x}
            </p>
          ))}
          {edit.more.map((x, i) => (
            <p key={i} data-d="more">
              {x}
            </p>
          ))}
        </div>
      )}
      {open && clash && (
        <div className="pfSides">
          {(['file', 'app'] as const).map((side) => (
            <section key={side}>
              <small>
                {t(side === 'file' ? 'projectFiles.sideFile' : 'projectFiles.sideHere')} ·{' '}
                {fmt.moment(side === 'file' ? clash.theirsAt : clash.oursAt)}
              </small>
              <div>
                {clash.parts.map((p, i) => {
                  const { label, text } = partIn(file, p, side === 'file' ? p.theirs : p.ours, t)
                  return (
                    <p key={i}>
                      {label && <small>{label}: </small>}
                      {text || t('projectFiles.nothing')}
                    </p>
                  )
                })}
              </div>
              {action(t('projectFiles.useThis'), () => acts.settle(row, side))}
            </section>
          ))}
        </div>
      )}
    </li>
  )
}
