import type { FilePlace } from '@fledgent/contracts'
import { Brand } from '../../components/Brand'

/** A folder with its papers: shared, only here, or kept by Bit. */
export const PlaceArt = ({ where }: { where: FilePlace }) => (
  <span className="pfArt" data-where={where} aria-hidden="true">
    <span className="pfFolder">
      <i />
      <i />
      <i />
      <b />
    </span>
    {where === 'project' && (
      <svg viewBox="0 0 40 60">
        <path d="M2 30H14C22 30 20 10 30 10M14 30C22 30 20 50 30 50" />
        <circle cx="33" cy="10" r="5" />
        <circle cx="33" cy="50" r="5" />
      </svg>
    )}
    {where === 'managed' && (
      <span className="pfBit">
        <Brand scene="idle" />
        <i />
      </span>
    )}
  </span>
)
