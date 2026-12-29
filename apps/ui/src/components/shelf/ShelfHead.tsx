import { Compass, Library } from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { Choices } from '../Choices'
import { PageBar } from '../PageBar'

/** First what the agent has, then what can be added. */
export type ShelfPart = 'installed' | 'discover'

/** The row above the Skills page and the MCP page: a few facts, and the two parts that both have. */
export function ShelfHead({
  of,
  facts,
  count,
  chosen,
  choose,
}: {
  of: 'skills' | 'mcp'
  facts?: ReactNode
  /** How many are installed. */
  count: number
  chosen: ShelfPart
  choose: (part: ShelfPart) => void
}) {
  const { t, fmt } = useI18n()
  return (
    <PageBar facts={facts}>
      <Choices
        label={t(`${of}.tabs`)}
        chosen={chosen}
        choose={choose}
        items={[
          { id: 'installed', icon: Library, name: t(`${of}.installedTab`), count: fmt.number(count) },
          { id: 'discover', icon: Compass, name: t(`${of}.discover`) },
        ]}
      />
    </PageBar>
  )
}
