import { clientFacts, type Client, type PatchLine, type StepRow } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { Fragment, memo, type ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import type { ResultRow } from './source'
import { outputLines } from './ansi'
import { commandKey, headOf, previewOf } from './look'

/** So many lines of a result are shown at first, and of a changed file. */
const few = 3
const some = 40

/** A row of the conversation. Its sign has a column of its own. */
export function Row({
  sign,
  kind,
  mood,
  title,
  children,
}: {
  sign: string
  kind: string
  mood?: string
  title?: string
  children: ReactNode
}) {
  return (
    <div className="tkRow" data-kind={kind} data-mood={mood} title={title}>
      <span aria-hidden="true">{sign}</span>
      <div>{children}</div>
    </div>
  )
}

/** What a tool wrote for its model only is left out, like in the client itself. */
const clean = (text: string) =>
  text.replace(/<system-reminder>[\s\S]*?(<\/system-reminder>|$)/g, '').trimEnd()

function Patch({ lines }: { lines: PatchLine[] }) {
  return (
    <div className="tkPatch">
      {lines.map(([at, text], i) => (
        <div key={i} data-sign={text[0]}>
          <span>{at ?? ''}</span>
          <code>{text}</code>
        </div>
      ))}
    </div>
  )
}

/** What a step gave back: its first lines, and the rest with a click. */
function Given({ client, step, result, runs, open, toggle }: StepProps) {
  const { t } = useI18n()
  const { signs, tells, opens } = clientFacts[client].look
  const patch = result?.failed ? undefined : (step.patch ?? result?.patch)
  const pending = tells && runs && step.act === 'run'
  if (!result && !patch && !pending) return null
  const text = clean(result?.text ?? ''),
    lines = patch ? [] : outputLines(text)
  const total = patch
    ? patch.length
    : text.endsWith('…')
      ? Math.max(result!.lines, lines.length)
      : lines.length
  const most = patch ? some : few
  // One more line takes no more room than the words about it.
  const shown = open || total <= most + 1 ? total : most
  let body: ReactNode
  if (patch) {
    const count = (sign: string) => patch.filter(([, text]) => text[0] === sign).length
    body = (
      <>
        <p>{changeOf(t, step.tool === 'Write', count('+'), count('-'))}</p>
        <Patch lines={patch.slice(0, shown)} />
      </>
    )
  } else if (pending) {
    body = <p className="tkDim">{t('terminals.mood_open')}…</p>
  } else if (!lines.length) {
    if (step.act !== 'run' && !result?.failed) return null
    body = result?.failed ? (
      <pre>{t('terminals.mood_failed')}</pre>
    ) : (
      <p className="tkDim">{t('terminals.noOutput')}</p>
    )
  } else {
    const error = tells && result?.failed && !/^(?:\x1b\[[\d;]*m)*error/i.test(text)
    body = (
      <pre>
        {error && 'Error: '}
        {lines.slice(0, shown).map((line, i) => (
          <Fragment key={i}>
            {i > 0 && '\n'}
            {line}
          </Fragment>
        ))}
      </pre>
    )
  }
  return (
    <div className="tkGiven" data-failed={result?.failed}>
      <span aria-hidden="true">{signs.result}</span>
      <div>
        {body}
        {(patch?.length ?? lines.length) > most && total > most + 1 && (
          <button aria-expanded={open} onClick={() => toggle(step.id)}>
            {open ? t('terminals.less') : t('terminals.moreLines', { count: total - shown })}
            {!open && opens && ' ' + t('terminals.expandKeys')}
          </button>
        )}
      </div>
    </div>
  )
}
function changeOf(t: Translator, made: boolean, more: number, less: number) {
  if (made && !less) return t('terminals.wrote', { count: more })
  const parts = [
    more && t('terminals.linesAdded', { count: more }),
    less && t('terminals.linesRemoved', { count: less }),
  ]
  return capital(parts.filter(Boolean).join(', '))
}
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

type StepProps = {
  client: Client
  step: StepRow
  result?: ResultRow
  runs: boolean
  open: boolean
  toggle: (id: string) => void
}

/** Keep a closing bracket visible even when a command continues beyond the preview. */
export const Step = memo(function Step({
  columns,
  commandOpen,
  ...props
}: StepProps & { columns: number; commandOpen: boolean }) {
  const { client, step, result, runs, toggle } = props
  const { sign, name, given } = headOf(client, step),
    { brackets } = clientFacts[client].look
  const mood = result?.failed ? 'failed' : runs ? 'runs' : result || step.patch ? 'done' : undefined
  const command = step.act === 'run'
  const short = command ? previewOf(given, Math.max(12, columns - name.length - 2)) : given
  const shown = commandOpen ? given : short
  const head = (
    <>
      {name && <b>{name}</b>}
      {shown && (brackets ? '(' + shown + ')' : (name && ' ') + shown)}
    </>
  )
  return (
    <Row sign={sign} kind="step" mood={mood} title={command ? step.label : undefined}>
      {short === given ? (
        <p className="tkHead" data-command={command}>
          {head}
        </p>
      ) : (
        <button
          className="tkHead"
          data-command
          aria-expanded={commandOpen}
          onClick={() => toggle(commandKey(step.id))}
        >
          {head}
        </button>
      )}
      <Given {...props} />
    </Row>
  )
})
