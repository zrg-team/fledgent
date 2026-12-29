import type { LocaleMeta } from '../../types'

export const meta: LocaleMeta = {
  name: 'English',
  tag: 'en-US',
  // Without a comma before the last word, like all texts of the app.
  lists: 'en-GB',
  dateTime: { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' },
  day: { month: 'short', day: 'numeric' },
}
