import type { AgentIcon } from '@fledgent/contracts'
import { Eraser, FlipHorizontal2, PaintBucket, Redo2, SquareDashed, Trash2, Undo2 } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { PixelSprite, pixelColors } from '../../components/PixelSprite'
import { useI18n } from '../../i18n/I18nProvider'

const blank = '0'.repeat(256)
const templates = {
  pixelBlank: blank,
  pixelHeart: [
    '................',
    '................',
    '...3333..3333...',
    '..311113311113..',
    '.31441111111123.',
    '.31411111111123.',
    '.31111111111123.',
    '.31111111111223.',
    '..311111111223..',
    '...3111111223...',
    '....31111223....',
    '.....311223.....',
    '......3123......',
    '.......33.......',
    '................',
    '................',
  ]
    .join('')
    .replaceAll('.', '0'),
  pixelRocket: [
    '................',
    '..........33333.',
    '........3311123.',
    '.......31441123.',
    '...2..314333113.',
    '.....3113433113.',
    '...33111333113..',
    '..322311111123..',
    '.322223111123...',
    '.333332311323...',
    '....322233223...',
    '...24323.3223...',
    '..24423..323....',
    '..422....33..2..',
    '.22.............',
    '................',
  ]
    .join('')
    .replaceAll('.', '0'),
  pixelPlanet: [
    '................',
    '...4............',
    '.......333......',
    '.....3311133....',
    '....31441111322.',
    '...3141111111322',
    '...3111111111222',
    '..231111112222..',
    '.2231112222113..',
    '22.32222111113..',
    '22222111111113..',
    '.22.311111113...',
    '.....3311133..4.',
    '.......333......',
    '................',
    '................',
  ]
    .join('')
    .replaceAll('.', '0'),
} as const

const axis = Array.from({ length: 16 }, (_, i) => i)
const bound = (x: number) => Math.max(0, Math.min(15, Math.floor(x)))
const reflect = (i: number) => i + 15 - 2 * (i % 16)

function fillArea(cells: string[], start: number, ink: string) {
  const from = cells[start]
  if (from === ink) return
  const todo = [start]
  while (todo.length) {
    const i = todo.pop()!
    if (cells[i] !== from) continue
    cells[i] = ink
    if (i % 16 > 0) todo.push(i - 1)
    if (i % 16 < 15) todo.push(i + 1)
    if (i >= 16) todo.push(i - 16)
    if (i < 240) todo.push(i + 16)
  }
}

/** Join samples so a fast stroke never skips cells. */
function stroke(pixels: string, a: number, b: number, ink: string, mirror: boolean) {
  const cells = [...pixels]
  const x = a % 16,
    y = Math.floor(a / 16)
  const dx = (b % 16) - x,
    dy = Math.floor(b / 16) - y
  const steps = Math.max(1, Math.abs(dx), Math.abs(dy))
  for (let n = 0; n <= steps; n++) {
    const i = Math.round(x + (dx * n) / steps) + 16 * Math.round(y + (dy * n) / steps)
    cells[i] = ink
    if (mirror) cells[reflect(i)] = ink
  }
  return cells.join('')
}

function cellAt(e: PointerEvent<HTMLDivElement>) {
  const { left, top, width, height } = e.currentTarget.getBoundingClientRect()
  return bound((16 * (e.clientX - left)) / width) + 16 * bound((16 * (e.clientY - top)) / height)
}

export function PixelEditor({
  icon,
  change,
}: {
  icon: AgentIcon
  change: (part: Partial<AgentIcon>) => void
}) {
  const { t } = useI18n()
  const id = useId()
  const colors = pixelColors(icon)
  const labels: Record<string, string> = {
    0: t('agents.pixelTransparent'),
    1: t('agents.pixelPrimary'),
    2: t('agents.pixelAccent'),
    3: t('agents.pixelInk'),
    4: t('agents.pixelWhite'),
  }
  const [ink, select] = useState('1'),
    [fill, bucket] = useState(false),
    [mirror, flip] = useState(false)
  const [cursor, move] = useState(0)
  const [past, setPast] = useState<string[]>([]),
    [future, setFuture] = useState<string[]>([])
  const drag = useRef<{ id: number; last: number; pixels: string; recorded: boolean } | null>(null)
  const pixels = icon.pixels ?? blank
  const draw = (pixels?: string) => change({ pixels })
  // Switching to a character keeps the last drawing available until this dialog closes.
  const lastDrawing = useRef(icon.pixels)
  useEffect(() => {
    if (icon.pixels) lastDrawing.current = icon.pixels
  }, [icon.pixels])

  function record(before: string, next: string) {
    if (before === next) return
    setPast((history) => [...history.slice(-63), before])
    setFuture([])
    draw(next)
  }
  function undo() {
    if (!past.length || drag.current) return
    setFuture([...future, pixels])
    setPast(past.slice(0, -1))
    draw(past.at(-1))
  }
  function redo() {
    if (!future.length || drag.current) return
    setPast([...past, pixels])
    setFuture(future.slice(0, -1))
    draw(future.at(-1))
  }

  if (!icon.pixels)
    return (
      <div className="pixelStart">
        <p>{t('agents.pixelStart')}</p>
        <div>
          {Object.entries(templates).map(([key, data]) => (
            <button
              type="button"
              key={key}
              onClick={() => {
                setPast([])
                setFuture([])
                draw(data)
              }}
            >
              {data === blank ? <SquareDashed /> : <PixelSprite icon={{ ...icon, pixels: data }} />}
              {t(`agents.${key as keyof typeof templates}`)}
            </button>
          ))}
        </div>
        {lastDrawing.current && (
          <button type="button" className="link" onClick={() => draw(lastDrawing.current)}>
            <Undo2 size={15} />
            {t('agents.pixelRestore')}
          </button>
        )}
      </div>
    )

  function paint(i: number) {
    if (fill) {
      const cells = [...pixels]
      fillArea(cells, i, ink)
      if (mirror) fillArea(cells, reflect(i), ink)
      record(pixels, cells.join(''))
    } else record(pixels, stroke(pixels, i, i, ink, mirror))
  }

  function trace(e: PointerEvent<HTMLDivElement>) {
    const pen = drag.current
    if (!pen || pen.id !== e.pointerId) return
    const i = cellAt(e)
    const next = stroke(pen.pixels, pen.last, i, ink, mirror)
    pen.last = i
    move(i)
    if (pen.pixels !== next) {
      // The whole stroke, however long, is one undo.
      if (!pen.recorded) record(pen.pixels, next)
      else draw(next)
      pen.recorded = true
      pen.pixels = next
    }
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === e.pointerId) drag.current = null
  }
  function key(e: KeyboardEvent) {
    const x = cursor % 16,
      y = Math.floor(cursor / 16)
    if (e.key === ' ' || e.key === 'Enter') paint(cursor)
    else if (e.key === 'Delete' || e.key === 'Backspace')
      record(pixels, stroke(pixels, cursor, cursor, '0', mirror))
    else if (e.key === 'ArrowLeft') move(bound(x - 1) + y * 16)
    else if (e.key === 'ArrowRight') move(bound(x + 1) + y * 16)
    else if (e.key === 'ArrowUp') move(x + bound(y - 1) * 16)
    else if (e.key === 'ArrowDown') move(x + bound(y + 1) * 16)
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  const tools = [
    { icon: Eraser, label: t('agents.pixelErase'), pressed: ink === '0', run: () => select('0') },
    { icon: PaintBucket, label: t('agents.pixelFill'), pressed: fill, run: () => bucket(!fill) },
    { icon: FlipHorizontal2, label: t('agents.pixelMirror'), pressed: mirror, run: () => flip(!mirror) },
    {
      icon: Trash2,
      label: t('agents.pixelClear'),
      disabled: pixels === blank,
      run: () => record(pixels, blank),
    },
    { icon: Undo2, label: t('agents.pixelUndo'), disabled: !past.length, run: undo },
    { icon: Redo2, label: t('agents.pixelRedo'), disabled: !future.length, run: redo },
  ]
  return (
    <div
      className="pixelEditor"
      onKeyDown={(e) => {
        if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      }}
    >
      <div className="pixelWorkspace">
        <div
          className="pixelGrid"
          role="grid"
          tabIndex={0}
          aria-label={t('agents.pixelGrid')}
          aria-activedescendant={id + cursor}
          aria-describedby={id + 'hint'}
          onKeyDown={key}
          onPointerDown={(e) => {
            if (e.button !== 0 || drag.current) return
            const i = cellAt(e)
            e.currentTarget.focus({ preventScroll: true })
            move(i)
            if (fill) return paint(i)
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { id: e.pointerId, last: i, pixels, recorded: false }
            trace(e)
          }}
          onPointerMove={trace}
          onPointerUp={(e) => {
            trace(e)
            finish(e)
          }}
          onPointerCancel={finish}
          onLostPointerCapture={finish}
        >
          {axis.map((row) => (
            <div key={row} role="row">
              {axis.map((col) => {
                const i = row * 16 + col
                return (
                  <span
                    key={col}
                    role="gridcell"
                    id={id + i}
                    aria-label={labels[pixels[i]]}
                    data-cursor={i === cursor}
                    style={{ backgroundColor: colors[pixels[i]] }}
                  />
                )
              })}
            </div>
          ))}
        </div>
        <div className="pixelTools">
          {Object.keys(colors).map((c) => (
            <button
              type="button"
              key={c}
              title={labels[c]}
              aria-label={labels[c]}
              aria-pressed={ink === c}
              onClick={() => select(c)}
            >
              <span style={{ backgroundColor: colors[c] }} />
            </button>
          ))}
          {tools.map(({ icon: Icon, label, pressed, disabled, run }) => (
            <button
              type="button"
              key={label}
              title={label}
              aria-label={label}
              aria-pressed={pressed}
              disabled={disabled}
              onClick={run}
            >
              <Icon />
            </button>
          ))}
        </div>
      </div>
      <div className="between">
        <small id={id + 'hint'}>{t('agents.pixelHint')}</small>
        <button type="button" className="link" onClick={() => draw()}>
          {t('agents.pixelBack')}
        </button>
      </div>
    </div>
  )
}
