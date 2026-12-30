import { airship } from './AirshipCover'
import { balance } from './BalanceCover'
import { merchant } from './MerchantCover'
import { playtest } from './PilotCover'
import { dialogue } from './SpiritCover'
import { voyage } from './VoyageCover'

export const playCovers = {
  'playtest-inbox': playtest,
  'game-localization': merchant,
  'game-balance': balance,
  'godot-project': airship,
  'level-maps': voyage,
  'branching-dialogue': dialogue,
}
