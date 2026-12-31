import type { TeamLook, View } from '@fledgent/contracts'
import { part } from '../../lib/part'
export type PictureProps = {
  member: { look: TeamLook }
  project: Pick<View, 'icon'> & Partial<Pick<View, 'id'>>
  size?: number
  bust?: boolean
}
// Do not decode the wardrobe for projects that have no members.
export const MemberIcon = part(() => import('./Picture').then((m) => m.Picture)) as (
  props: PictureProps,
) => React.ReactNode
