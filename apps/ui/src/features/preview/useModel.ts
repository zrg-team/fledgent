import type { ModelFacts, ModelLook } from '@fledgent/contracts'
import { useEffect, useState, type RefObject } from 'react'

const number = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0)

/** Talks with the view of a 3D file. What it says about the file is only shown. */
export function useModel(frame: RefObject<HTMLIFrameElement | null>, url: string | undefined) {
  const [facts, setFacts] = useState<ModelFacts>()
  useEffect(() => {
    // A new version of the file keeps the old facts until its own are there.
    setFacts(undefined)
    if (!url) return
    const { origin } = new URL(url)
    function hear(e: MessageEvent) {
      if (e.source !== frame.current?.contentWindow || e.origin !== origin) return
      const said = e.data?.fledgent
      if (said?.model === null) setFacts(undefined)
      if (!said?.model) return
      const { size, unit, triangles, parts, clips } = said.model
      setFacts({
        size: [number(size?.[0]), number(size?.[1]), number(size?.[2])],
        unit: unit === 'm' || unit === 'mm' ? unit : undefined,
        triangles: number(triangles),
        parts: number(parts),
        clips: Array.isArray(clips) ? clips.slice(0, 60).map((x) => String(x).slice(0, 60)) : [],
      })
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [url])
  const look = (look: ModelLook) =>
    url && frame.current?.contentWindow?.postMessage({ fledgent: { look } }, new URL(url).origin)
  return { facts, look }
}
