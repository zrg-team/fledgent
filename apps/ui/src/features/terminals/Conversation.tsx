import type { Source } from './source'
import type { FindIn } from './find'
import { FindPanel } from './FindPanel'
import { Talk } from './Talk'

/** What an agent and the user said. A search opens to the right of it. */
export function Conversation({
  find,
  bare,
  ...talk
}: {
  from: Source
  ended?: boolean
  /** Since when it works on something. */
  works?: number
  find: FindIn
  /** Nobody uses tools in it, so a search does not offer to look there. */
  bare?: boolean
}) {
  return (
    <div className="tmBoth">
      <Talk {...talk} find={find.find} />
      {find.find && <FindPanel from={talk.from} find={find} bare={bare} />}
    </div>
  )
}
