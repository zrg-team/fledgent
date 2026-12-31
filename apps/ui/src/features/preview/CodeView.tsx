import type { ResultText } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Code } from '../../components/Code'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { preview } from '../../services/api'
import { fileOf } from './model'

/** Longer files are shown without colors, so that they open at once. */
const colored = 150_000

/** The code of a file with its line numbers. It is only read here. The agent changes it. */
export function CodeView({
  agent,
  path,
  at,
  line,
}: {
  agent: string
  path: string
  /** When it was changed. With a new time it is read again, and the page stays where it is. */
  at: number
  /** The line to start with. */
  line?: number
}) {
  const { t } = useI18n()
  const [file, setFile] = useState<ResultText>(),
    [problem, setProblem] = useState<Text>()
  useEffect(() => {
    let left = false
    preview.read(agent, path).then(
      (next) => !left && (setFile(next), setProblem(undefined)),
      (e) => !left && setProblem(toText(e)),
    )
    return () => {
      left = true
    }
  }, [agent, path, at])
  if (problem)
    return (
      <div className="pvEmpty">
        <Notice kind="warn">{translateText(problem, t)}</Notice>
      </div>
    )
  if (!file) return <div className="pvEmpty" />
  return <NumberedCode path={path} line={line} {...file} />
}

/** Both session results and changed files show the same read-only source. */
export function NumberedCode({
  path,
  line,
  text: source,
  cut,
}: {
  path: string
  line?: number
  text: string
  cut?: boolean
}) {
  const { t } = useI18n()
  const mark = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    mark.current?.scrollIntoView({ block: 'center' })
  }, [line])
  const text = source.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  const count = useMemo(() => text.split('\n').length, [text])
  const end = fileOf(path).split('.').at(-1)!
  return (
    <div className="pvCode" tabIndex={0} role="region" aria-label={path}>
      <div>
        <pre aria-hidden="true">{Array.from({ length: count }, (_, i) => i + 1).join('\n')}</pre>
        <Code text={text} lang={text.length > colored ? '' : end} />
        {!!line && line <= count && <i ref={mark} style={{ '--line': line - 1 } as CSSProperties} />}
      </div>
      {cut && <p>{t('preview.cut')}</p>}
    </div>
  )
}
