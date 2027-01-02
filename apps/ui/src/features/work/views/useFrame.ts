import type { WorkVersion } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'
import { preview } from '../../../services/api'
import { projectHost } from '../../../services/host'

/** What the page around a picture or a video says, see `engines/app/src/service/preview/work.txt`. */
export type Said = {
  ready?: { width: number; height: number; duration?: number }
  broken?: true
  point?: { x: number; y: number }
  stop?: true
  time?: number
  playing?: boolean
}
type Order = {
  pin?: { x: number; y: number } | null
  pick?: boolean
  focus?: boolean
  seek?: number
  play?: boolean
}

/** One version in a frame of its own. It can not reach the app, so the two of them only send words. */
export function useFrame(
  project: string,
  { file, stamp }: WorkVersion,
  hear: (said: Said) => void,
  changed: () => void,
) {
  const { locale } = useI18n()
  /** The web version has no preview server, so no file has an address there. The chat still works. */
  const unable = !!projectHost
  const frame = useRef<HTMLIFrameElement>(null)
  const [shown, show] = useState<{ url: string; page?: string }>()
  const [problem, setProblem] = useState<Text>()
  const now = useRef({ hear, changed })
  now.current = { hear, changed }
  useEffect(() => {
    if (unable) return
    let left = false
    preview.open(project, file, locale, undefined, true).then(
      (next) => !left && (show(next), setProblem(undefined)),
      (e) => !left && setProblem(toText(e)),
    )
    return () => {
      left = true
    }
  }, [project, file, stamp, locale])
  // The sample has the page itself, which has no address of its own.
  const origin = shown?.page === undefined && shown ? new URL(shown.url).origin : undefined
  useEffect(() => {
    if (!shown) return
    function listen(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow) return
      if (origin && event.origin !== origin) return
      if (event.data?.fledgent?.resultChanged === true) now.current.changed()
      const said = event.data?.fledgentWork
      if (said && typeof said === 'object') now.current.hear(said as Said)
    }
    addEventListener('message', listen)
    return () => removeEventListener('message', listen)
  }, [shown, origin])
  const tell = useCallback(
    (order: Order) => frame.current?.contentWindow?.postMessage({ fledgentWork: order }, origin ?? '*'),
    [origin],
  )
  return { frame, shown, problem, unable, tell }
}
