import type { Terminal as Screen } from '@xterm/xterm'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { useEffect, useRef, useState } from 'react'
import { Notice } from '../../components/Notice'
import { localizeSample } from '../../demo/localize'
import { useI18n } from '../../i18n/I18nProvider'
import { useEvery } from '../../lib/useEvery'
import { useVisible } from '../../lib/useVisible'
import { openScreen } from '../../lib/xterm'
import { demo, terminal } from '../../services/api'
import type { Source } from './source'

/** What a command in the background writes, as it would look in a terminal. Nobody types here. */
export function OutputScreen({
  from: source,
  label,
  ended,
}: {
  from: Source
  label: string
  ended?: boolean
}) {
  const { t } = useI18n()
  const box = useRef<HTMLDivElement>(null),
    shown = useRef<Screen>(null),
    at = useRef(0)
  const [state, setState] = useState<'reading' | 'empty' | 'some'>('reading'),
    [problem, setProblem] = useState<Text>('')
  const visible = useVisible(box)
  useEffect(() => {
    const place = box.current!
    const { screen, room } = openScreen(place, 'log')
    // A file has only line ends, and a terminal also needs the way back to the left.
    Object.assign(screen.options, { convertEol: true, disableStdin: true, cursorBlink: false })
    screen.write('\x1b[?25l')
    shown.current = screen
    let timer = 0
    const fit = () => {
      const size = room()
      if (size) screen.resize(size.cols, size.rows)
    }
    const sizes = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = window.setTimeout(fit, 90)
    })
    sizes.observe(place)
    fit()
    return () => {
      clearTimeout(timer)
      sizes.disconnect()
      screen.dispose()
      shown.current = null
    }
  }, [])
  const { client, key, agent, task } = source
  useEvery(visible ? (ended ? 30000 : 700) : 0, [client, key, task].join(), async (current) => {
    for (;;) {
      const from = at.current
      let page
      try {
        page = await terminal.view({ client, key, agent, task, from })
      } catch (e) {
        if (current()) setProblem(toText(e))
        return
      }
      if (!current()) return
      setProblem('')
      // The command has started its file anew.
      if (page.from < from) shown.current?.reset()
      at.current = page.to
      const text = demo ? localizeSample(page.text ?? '', t) : (page.text ?? '')
      if (text) shown.current?.write(text)
      setState((old) => (text || old === 'some' ? 'some' : 'empty'))
      if (!page.more) return
    }
  })
  return (
    <>
      <div className="terminalBox tmOutput" role="log" aria-label={label} data-empty={state !== 'some'}>
        <div ref={box} />
        {state !== 'some' && !problem && (
          <p className="tmQuiet">{t(state === 'reading' ? 'terminals.reading' : 'running.noOutput')}</p>
        )}
      </div>
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
    </>
  )
}
