import { Palette, PanelsTopLeft, Plus } from 'lucide-react'
import { SwitchList } from '../components/SwitchList'
import type { View } from '@fledgent/contracts'
import { AgentAvatar } from '../features/agents/AgentAvatars'
import { useI18n } from '../i18n/I18nProvider'

/** A list of all agents below the name of the open one. Typing narrows it down. */
export function AgentSwitcher({
  allProjects,
  agents,
  current,
  choose,
  editIcon,
  add,
}: {
  allProjects?: () => void
  agents: View[]
  current: string
  choose: (id: string) => void
  editIcon: (id: string) => void
  add?: () => void
}) {
  const { t } = useI18n()
  return (
    <>
      <SwitchList
        items={agents.map((a) => ({
          id: a.id,
          name: a.name,
          about: a.root,
          mark: <AgentAvatar id={a.id} />,
        }))}
        current={current}
        choose={choose}
        label={t('app.switchAgent')}
        placeholder={t('app.searchRepo')}
        empty={t('app.noAgent')}
        action={({ id, name }, active) => (
          <button
            type="button"
            className="iconBtn small"
            tabIndex={active ? 0 : -1}
            aria-haspopup="dialog"
            aria-label={t('agents.editNamed', { name })}
            data-tip={t('agents.editIcon')}
            onClick={() => editIcon(id)}
          >
            <Palette />
          </button>
        )}
      />
      {allProjects && (
        <button className="switchAdd" onClick={allProjects}>
          <PanelsTopLeft />
          {t('app.allProjects')}
        </button>
      )}
      {add && (
        <button className="switchAdd" onClick={add}>
          <Plus />
          {t('app.addAgent')}
        </button>
      )}
    </>
  )
}
