import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { demo } from '../../services/api'
import type { Mark } from './model'

/** With their notes they still fit into the first request of a session. */
const most = 8
const cut = (x: unknown, length: number) =>
  String(x ?? '')
    .replace(/\s+/g, ' ')
    .slice(0, length)

/**
 * Talks with the script that Fledgent puts into a shown page. The page itself is not trusted: its
 * words only become marks and problems, which the user sees before an agent gets them.
 */
export function useReview(frame: RefObject<HTMLIFrameElement | null>, url: string | undefined) {
  const [marks, setMarks] = useState<Mark[]>([]),
    [picking, pick] = useState(false),
    [troubles, setTroubles] = useState<string[]>([]),
    [ready, setReady] = useState(false)
  const now = useRef({ marks, picking })
  now.current = { marks, picking }

  const tell = useCallback(() => {
    if (!url) return
    const { marks, picking } = now.current
    const places = marks.map(({ n, selector }) => ({ n, selector }))
    const to = demo ? '*' : new URL(url).origin
    frame.current?.contentWindow?.postMessage({ fledgent: { marks: places, pick: picking } }, to)
  }, [url])
  useEffect(tell, [tell, marks, picking])
  useEffect(() => {
    setMarks([])
    setTroubles([])
    setReady(false)
    pick(false)
    if (!url) return
    function hear(e: MessageEvent) {
      if (e.source !== frame.current?.contentWindow) return
      if (!demo && e.origin !== new URL(url!).origin) return
      const said = e.data?.fledgent
      if (!said) return
      if (said.start) setTroubles([])
      if (said.ready) {
        setReady(true)
        tell()
      }
      if (said.stop) pick(false)
      if (said.trouble) {
        const text = cut(said.trouble, 300)
        setTroubles((old) => (old.includes(text) || old.length > most ? old : [...old, text]))
      }
      if (said.picked && now.current.picking) {
        const selector = cut(said.picked.selector, 300),
          tag = cut(said.picked.tag, 40),
          text = cut(said.picked.text, 80)
        setMarks((old) => {
          // A second click on the same place takes it back.
          if (old.some((x) => x.selector === selector))
            return old.filter((x) => x.selector !== selector).map((x, i) => ({ ...x, n: i + 1 }))
          if (old.length >= most) return old
          return [...old, { n: old.length + 1, selector, tag, text, note: '' }]
        })
      }
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [url])

  return {
    marks,
    picking,
    pick,
    troubles,
    ready,
    note: (n: number, note: string) =>
      setMarks((old) => old.map((x) => (x.n === n ? { ...x, note } : x))),
    drop: (n: number) =>
      setMarks((old) => old.filter((x) => x.n !== n).map((x, i) => ({ ...x, n: i + 1 }))),
    clear() {
      setMarks([])
      pick(false)
    },
  }
}
export type Review = ReturnType<typeof useReview>
