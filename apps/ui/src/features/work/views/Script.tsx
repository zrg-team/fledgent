import type { ResultText, WorkPlace } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Notice } from '../../../components/Notice'
import { localizeSample } from '../../../demo/localize'
import { useI18n } from '../../../i18n/I18nProvider'
import { demo, preview } from '../../../services/api'
import { longest, type WorkView } from '../model'

/** Where each paragraph starts and ends. Lines without text stand between them. */
function paragraphs(text: string) {
  return [...text.matchAll(/\S[^\n]*(?:\n(?!\s*\n|\s*$)[^\n]*)*/g)].map((m) => ({
    start: m.index,
    end: m.index + m[0].trimEnd().length,
  }))
}

/**
 * Where a place of the old text is in the new one. With as many of the same words as before it is the one
 * with the same number. Otherwise nobody can say which of them was meant.
 */
function moved(place: Extract<WorkPlace, { kind: 'text' }>, old: string, text: string) {
  const all = (whole: string) => {
    const starts: number[] = []
    for (let at = whole.indexOf(place.text); at >= 0; at = whole.indexOf(place.text, at + 1))
      starts.push(at)
    return starts
  }
  const before = all(old),
    now = all(text),
    start = now[before.indexOf(place.start)]
  if (before.length !== now.length || start === undefined || start === place.start) return
  return { ...place, start, end: start + place.text.length }
}

/**
 * A text as it is in the file. Its letters are never changed for the screen, so a place is the same one in
 * the file, also when the same sentence stands there twice.
 */
export function Script({ ctx, version, place, select }: WorkView) {
  const { t } = useI18n()
  const [read, set] = useState<ResultText>()
  const [problem, setProblem] = useState<Text>()
  const [long, tooLong] = useState(false)
  const sheet = useRef<HTMLDivElement>(null)
  const last = useRef<{ text?: string; place?: WorkPlace; select: WorkView['select'] }>({ select })
  useEffect(() => {
    let left = false
    preview.read(ctx.a.id, version.file).then(
      (next) => {
        if (left) return
        set(next)
        setProblem(undefined)
        // Somebody else has saved the file while a part of it was selected.
        const { text, place, select } = last.current
        const to = text !== undefined && place?.kind === 'text' && moved(place, text, next.text)
        if (to) select?.(to)
      },
      (e) => !left && setProblem(toText(e)),
    )
    return () => {
      left = true
    }
  }, [ctx.a.id, version.file, version.stamp])
  const own = read?.text ?? '',
    text = demo ? localizeSample(own, t) : own
  last.current = { text: read?.text, place, select }
  // Somebody can have chosen it in a text that is no longer the same.
  const chosen =
    place?.kind === 'text' && text.slice(place.start, place.end) === place.text ? place : undefined
  // The mouse can be let go outside of the text.
  const taking = useRef(take)
  taking.current = take
  useEffect(() => {
    if (!select) return
    const let_go = () => taking.current()
    document.addEventListener('pointerup', let_go)
    return () => document.removeEventListener('pointerup', let_go)
  }, [!select])
  useLayoutEffect(() => {
    sheet.current?.querySelector('mark')?.scrollIntoView({ block: 'nearest' })
  }, [chosen?.start, chosen?.end])
  function choose(start: number, end: number) {
    while (start < end && /\s/.test(text[start]!)) start++
    while (end > start && /\s/.test(text[end - 1]!)) end--
    if (start === end) return
    tooLong(end - start > longest)
    if (end - start <= longest) select!({ kind: 'text', start, end, text: text.slice(start, end) })
  }
  function take() {
    const now = getSelection(),
      box = sheet.current!
    if (!select || !now || now.isCollapsed || !now.rangeCount) return
    const range = now.getRangeAt(0)
    if (!range.intersectsNode(box)) return
    // The selection can begin or end outside. The letters before it say where it is in the file.
    const before = document.createRange()
    before.selectNodeContents(box)
    const inside = before.cloneRange()
    if (box.contains(range.startContainer)) inside.setStart(range.startContainer, range.startOffset)
    if (box.contains(range.endContainer)) inside.setEnd(range.endContainer, range.endOffset)
    before.setEnd(inside.startContainer, inside.startOffset)
    const start = before.toString().length
    choose(start, start + inside.toString().length)
    now.removeAllRanges()
  }
  /** Without a mouse, the arrow keys go from paragraph to paragraph, and with Shift they take more. */
  function keys(e: KeyboardEvent) {
    if (!select || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Escape' && place) {
      e.stopPropagation()
      return select()
    }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    const all = step ? paragraphs(text) : []
    if (!all.length) return
    e.preventDefault()
    if (!chosen) return choose(all[0]!.start, all[0]!.end)
    const first = Math.max(
        0,
        all.findLastIndex((p) => p.start <= chosen.start),
      ),
      end = Math.max(
        first,
        all.findLastIndex((p) => p.start < chosen.end),
      )
    const to = all[Math.min(all.length - 1, Math.max(0, (e.shiftKey || step > 0 ? end : first) + step))]!
    if (!e.shiftKey) choose(to.start, to.end)
    else if (to.end > all[first]!.start) choose(all[first]!.start, to.end)
  }
  if (problem)
    return (
      <div className="pvEmpty">
        <Notice kind="warn">{translateText(problem, t)}</Notice>
      </div>
    )
  return (
    <div className="workPaper">
      {read?.cut && <small role="status">{t('work.cut')}</small>}
      {long && <small role="alert">{t('work.tooLong', { count: longest })}</small>}
      <div
        ref={sheet}
        className="workText"
        role={select ? 'group' : undefined}
        tabIndex={0}
        aria-label={version.file}
        aria-description={select && t('work.textKeys')}
        onKeyDown={keys}
      >
        {chosen ? (
          <>
            {text.slice(0, chosen.start)}
            <mark>{text.slice(chosen.start, chosen.end)}</mark>
            {text.slice(chosen.end)}
          </>
        ) : (
          text
        )}
      </div>
    </div>
  )
}
