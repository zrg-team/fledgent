import type { PatchLine } from '@fledgent/contracts'
import { useRows } from '../../files/useRows'

/** Keep the whole patch scrollable while mounting only the rows near the viewport. */
export function Patch({ path, patch }: { path: string; patch: PatchLine[] }) {
  const { ref, rows, pixels, onScroll } = useRows(patch.length, 20)
  return (
    <div className="rnDiff" ref={ref} tabIndex={0} role="region" aria-label={path} onScroll={onScroll}>
      <div style={{ height: pixels }}>
        {rows.map(({ index, top }) => {
          const [n, line] = patch[index]!
          return (
            <div key={index} style={{ top }} data-sign={line[0]}>
              <span aria-hidden>{n}</span>
              <code>
                <i>{line[0]}</i>
                {line.slice(1) || ' '}
              </code>
            </div>
          )
        })}
      </div>
    </div>
  )
}
