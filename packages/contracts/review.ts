/**
 * A page that Fledgent draws itself, such as the view of a 3D file, has no elements to point at. It
 * says with `window.fledgentPlaces` what is at a point, and where a place is now.
 */
export type Places = {
  /** Nothing when there is only air, or when the click was the end of a drag. */
  at: (x: number, y: number) => { selector: string; text: string } | undefined
  over: (x: number, y: number, picking: boolean) => void
  where: (selector: string) => { x: number; y: number } | undefined
}
/**
 * Runs in every page that Fledgent shows, and lets the user point at parts of it. It is sent as
 * text, so it can use nothing from outside of itself. The page `apps/ui/src/features/preview`
 * hears `{ fledgent: { start | ready | trouble | picked | stop } }` and says `{ marks, pick }`.
 */
function review() {
  type Mark = { n: number; selector: string }
  const inApp = parent !== window
  const tell = (message: object) => inApp && parent.postMessage({ fledgent: message }, '*')

  // What was wrong before a reload does not count any more.
  tell({ start: true })
  // The page shows the newest files. New styles are put in place without a jump.
  // The sample has no server.
  const changes = location.protocol === 'about:' ? undefined : new EventSource('/__fledgent/changes')
  if (changes)
    changes.onmessage = ({ data }) => {
      const files: string[] = JSON.parse(data)
      if (inApp && window.name === 'fledgent-result') {
        // A preview server is shared by several open results. Keep this frame's loaded view intact.
        const pathOf = (url: string) => {
          try {
            const resource = new URL(url, location.href)
            if (resource.origin === location.origin) return decodeURIComponent(resource.pathname)
          } catch {}
          return undefined
        }
        const image = document.querySelector<HTMLImageElement>('body.picture-page .picture-room img')
        const tile = document.querySelector('.many') && image
        const paths = tile
          ? [pathOf(tile.src)]
          : [
              pathOf(location.href),
              ...performance.getEntriesByType('resource').map((entry) => pathOf(entry.name)),
            ]
        if (files.some((file) => paths.includes(file))) tell({ resultChanged: true })
        return
      }
      const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]')]
      const own = files.map((file) => links.filter((l) => new URL(l.href).pathname === file))
      if (!own.every((list) => list.length)) return location.reload()
      for (const link of own.flat()) {
        const next = link.cloneNode() as HTMLLinkElement
        next.href = link.href.split('?')[0] + '?now=' + Date.now()
        next.onload = () => link.remove()
        link.after(next)
      }
    }
  addEventListener('pagehide', () => changes?.close())
  if (!inApp) return

  // Problems that a person does not see.
  let told = 0
  const trouble = (text: unknown) => told++ < 20 && tell({ trouble: String(text).slice(0, 300) })
  addEventListener(
    'error',
    (e) => {
      const el = e.target as HTMLElement & { src?: string; href?: string }
      if (e instanceof ErrorEvent) trouble(e.message)
      else if (el?.tagName) trouble(el.tagName.toLowerCase() + ': ' + (el.src || el.href || ''))
    },
    true,
  )
  addEventListener('unhandledrejection', (e) => trouble(e.reason?.message ?? e.reason))

  let picking = false,
    marks: Mark[] = [],
    over: Element | undefined
  const host = document.createElement('fledgent-review')
  const layer = host.attachShadow({ mode: 'closed' })
  layer.innerHTML = `<style>
    :host { all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none; }
    div { position: absolute; box-sizing: border-box; }
    .over { border: 2px solid #2fbf95; border-radius: 4px; background: #2fbf9522; }
    .pin { display: grid; place-items: center; width: 24px; height: 24px; margin: -12px 0 0 -12px;
      border: 2px solid #fff; border-radius: 50%; background: #0f7a5c; color: #fff;
      font: 700 12px/1 system-ui, sans-serif; box-shadow: 0 2px 8px #0006; }
  </style>`
  const frame = document.createElement('div')
  frame.className = 'over'

  /** A short way to one element that a person can read. */
  function wayTo(el: Element) {
    const one = (way: string) => {
      try {
        return document.querySelectorAll(way).length === 1
      } catch {
        return false
      }
    }
    let way = ''
    for (let x: Element | null = el; x && x !== document.documentElement; x = x.parentElement) {
      const tag = x.tagName.toLowerCase()
      if (x.id && one('#' + CSS.escape(x.id))) return ('#' + CSS.escape(x.id) + ' ' + way).trim()
      let step = tag + [...x.classList].slice(0, 2).map((c) => '.' + CSS.escape(c)).join('') // prettier-ignore
      const alike = [...(x.parentElement?.children ?? [])].filter((y) => y.matches(step))
      if (alike.length > 1) step = `${tag}:nth-child(${[...x.parentElement!.children].indexOf(x) + 1})`
      way = way ? step + ' > ' + way : step
      if (one(way)) return way
    }
    return way || el.tagName.toLowerCase()
  }
  const plain = (text?: string | null) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
  const places = () => (window as { fledgentPlaces?: Places }).fledgentPlaces
  /** The corner of a marked place, if it can be seen. */
  function corner(selector: string) {
    const own = places()
    if (own) return own.where(selector)
    try {
      const box = document.querySelector(selector)?.getBoundingClientRect()
      if (box && box.bottom > 0 && box.top < innerHeight) return { x: box.left, y: box.top }
    } catch {}
    return undefined
  }
  function draw() {
    layer.querySelectorAll('.pin').forEach((pin) => pin.remove())
    for (const { n, selector } of marks) {
      const at = corner(selector)
      if (!at) continue
      const pin = document.createElement('div')
      pin.className = 'pin'
      pin.textContent = String(n)
      pin.style.left = Math.min(innerWidth - 14, Math.max(14, at.x)) + 'px'
      pin.style.top = Math.max(14, at.y) + 'px'
      layer.append(pin)
    }
    if (!picking || !over?.isConnected) return frame.remove()
    const box = over.getBoundingClientRect()
    Object.assign(frame.style, {
      left: box.left - 3 + 'px',
      top: box.top - 3 + 'px',
      width: box.width + 6 + 'px',
      height: box.height + 6 + 'px',
    })
    layer.append(frame)
  }
  let waiting = 0
  const soon = () => {
    waiting ||= requestAnimationFrame(() => {
      waiting = 0
      draw()
    })
  }
  addEventListener('scroll', soon, { capture: true, passive: true })
  addEventListener('resize', soon)
  addEventListener(
    'pointermove',
    (e) => {
      const own = places()
      if (own) return own.over(e.clientX, e.clientY, picking)
      if (!picking) return
      const el = document.elementFromPoint(e.clientX, e.clientY)
      over = el && el !== document.documentElement && el !== document.body ? el : undefined
      soon()
    },
    { capture: true, passive: true },
  )
  // While something is being chosen, the page itself hears nothing of the click.
  for (const kind of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
    addEventListener(
      kind,
      (e) => {
        if (!picking) return
        const own = places()
        if (own) {
          // The view can still be turned while something is being chosen.
          const found = kind === 'click' && own.at((e as MouseEvent).clientX, (e as MouseEvent).clientY)
          return found && tell({ picked: { ...found, tag: 'model' } })
        }
        e.preventDefault()
        e.stopImmediatePropagation()
        const el = e.target as Element
        if (kind !== 'click' || !el?.tagName) return
        const words = plain((el as HTMLElement).innerText ?? el.textContent)
        const text = words || plain(el.getAttribute('alt') ?? el.getAttribute('aria-label'))
        tell({ picked: { selector: wayTo(el), tag: el.tagName.toLowerCase(), text } })
      },
      true,
    )
  addEventListener('keydown', (e) => e.key === 'Escape' && picking && tell({ stop: true }), true)
  addEventListener('message', (e) => {
    const order = e.source === parent && e.data?.fledgent
    if (!order) return
    if (order.marks) marks = order.marks
    if ('pick' in order) picking = order.pick
    if (!picking) over = undefined
    document.documentElement.style.cursor = picking ? 'crosshair' : ''
    soon()
  })
  const ready = () => {
    document.documentElement.append(host)
    tell({ ready: { title: document.title, path: location.pathname } })
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', ready)
  else ready()
}
export const reviewScript = `(${review})()`
