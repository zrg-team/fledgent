import type { Hit } from '@fledgent/contracts'
import { Marked } from '../../components/Marked'

/** The text around the words of a search. */
export const Snippet = ({ hit: { text, marks } }: { hit: Hit }) => (
  <span className="tmSnippet">
    <Marked text={text} marks={marks} />
  </span>
)
