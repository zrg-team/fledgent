import { useState } from 'react'
import type { TaskLocation } from '@fledgent/contracts'
import { Check, FolderOpen, ListChecks, LoaderCircle } from 'lucide-react'
import { Modal } from '../../components/Modal'
import { Notice } from '../../components/Notice'
import { Pick, type PickItem } from '../../components/Pick'
import { Setting } from '../../components/Setting'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { canPick, folder } from '../../services/api'
import {
  asking,
  blocking,
  canExclude,
  unanswered,
  useTaskExclusion,
  useTaskSettings,
  type Exclusion,
} from './location'

const waiting = {
  checking: 'tasks.controlChecking',
  chooseFolder: 'tasks.controlChoose',
  noGit: 'tasks.controlNoGit',
  failed: 'tasks.controlFailed',
} as const
const states = {
  computer: 'tasks.controlComputer',
  team: 'tasks.controlTeam',
  followed: 'tasks.controlFollowed',
  missing: 'tasks.controlMissing',
  refused: 'tasks.controlRefused',
} as const

/** What the systems around the project need, in one sentence. What stops the choice comes first. */
function useControlHint(exclusion: Exclusion, value: TaskLocation) {
  const { t, fmt } = useI18n()
  if (typeof exclusion === 'string') return t(waiting[exclusion])
  const one =
    blocking(exclusion) ??
    (unanswered(value, exclusion) || value.mode !== 'ignored' ? asking(exclusion)[0] : undefined)
  if (one && one.state !== 'ignored' && one.state !== 'ready')
    return t(states[one.state], { system: one.title })
  if (!exclusion.length) return t('tasks.controlNone')
  const systems = fmt.list(exclusion.map((x) => x.title))
  return t(exclusion.length > 1 ? 'tasks.ignoredHintMany' : 'tasks.ignoredHint', { systems })
}

type FolderProps = {
  value: TaskLocation
  exclusion: Exclusion
  change: (value: TaskLocation) => void
  fail: (e: unknown) => void
}

function TaskFolder({ value, change, fail, disabled, exclusion }: FolderProps & { disabled?: boolean }) {
  const { t } = useI18n()
  // A rule that counts for more than this project waits here for a yes.
  const [asked, ask] = useState(false)
  const mode = asked ? 'ignored' : value.mode
  const waits = mode === 'ignored' && (asked || unanswered(value, exclusion)) && canExclude(exclusion)
  const hint = useControlHint(exclusion, asked ? { mode: 'ignored' } : value)
  const items: PickItem<TaskLocation['mode']>[] = [
    { id: 'project', name: t('tasks.inProject'), about: t('tasks.projectHint') },
    {
      id: 'ignored',
      name: t('tasks.ignored'),
      about: hint,
      disabled: !canExclude(exclusion),
    },
    { id: 'private', name: t('tasks.private'), about: t('tasks.privateHint') },
    {
      id: 'custom',
      name: value.mode === 'custom' ? t('tasks.customFolder') : t('tasks.chooseAnotherFolder') + '…',
      about: t(canPick ? 'tasks.customFolderHint' : 'tasks.pickOnDesktop'),
      disabled: !canPick,
    },
  ]
  async function pick() {
    try {
      const path = await folder()
      if (path) change({ mode: 'custom', folder: path })
    } catch (e) {
      fail(e)
    }
  }
  return (
    <div className="ftDest">
      <Pick
        label={t('tasks.taskFolder')}
        items={items}
        chosen={mode}
        disabled={disabled}
        choose={(mode) => {
          ask(mode === 'ignored' && asking(exclusion).length > 0)
          if (mode === 'custom') void pick()
          else if (mode === 'ignored' && asking(exclusion).length) return
          else if (mode !== value.mode) change({ mode })
        }}
      />
      {mode === 'custom' && (
        <button
          type="button"
          className="btn small"
          disabled={!canPick || disabled}
          title={value.folder}
          aria-label={t('tasks.chooseAnotherFolder')}
          onClick={pick}
        >
          <FolderOpen />
          <span className="cut">{value.folder}</span>
        </button>
      )}
      {waits ? (
        <div className="ftAsk" role="group">
          {asking(exclusion).map((x) => (
            <small key={x.name}>
              {t(x.state === 'team' ? 'tasks.askTeam' : 'tasks.askComputer', {
                file: x.file ?? x.title,
                system: x.title,
              })}
            </small>
          ))}
          <div>
            <button
              type="button"
              className="btn small"
              disabled={disabled}
              onClick={() => {
                ask(false)
                change({ mode: 'ignored', agreed: asking(exclusion).map((x) => x.name) })
              }}
            >
              <Check />
              {t('tasks.askAdd')}
            </button>
            {asked && (
              <button type="button" className="btn small ghost" onClick={() => ask(false)}>
                {t('common.cancel')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <small>{items.find((item) => item.id === mode)?.about}</small>
      )}
    </div>
  )
}

export function TaskChoice(props: FolderProps & { enable: () => void }) {
  const { t } = useI18n()
  const { value, change } = props
  const enabled = value.mode !== 'off'
  return (
    <div className="ftChoice">
      <label>
        <input
          type="checkbox"
          checked={enabled}
          onChange={() => (enabled ? change({ mode: 'off' }) : props.enable())}
        />
        {t('app.page_tasks')}
        <small>{t('tasks.oneMarkdownFilePerTask')}</small>
      </label>
      {enabled && <TaskFolder {...props} />}
    </div>
  )
}

export function TaskSettings({ id }: { id: string }) {
  const { t } = useI18n()
  const { value, enabled, destination, busy, error, failed, apply } = useTaskSettings(id)
  const exclusion = useTaskExclusion(enabled || error ? id : undefined)

  if (!value && error)
    return (
      <section className="card pad ftSetting">
        <Setting title={t('app.page_tasks')} body={t('tasks.readError')}>
          <button className="btn small" onClick={() => void apply()}>
            {t('tasks.retry')}
          </button>
        </Setting>
      </section>
    )
  return (
    <section className="card pad ftSetting" aria-busy={busy || !value}>
      <Setting title={t('app.page_tasks')} body={t('tasks.settingsHint')}>
        <Toggle
          label={t('app.page_tasks')}
          on={enabled}
          disabled={busy || !value}
          flip={() => void apply(enabled ? { mode: 'off' } : destination)}
        />
      </Setting>
      {(enabled || error) && (
        <div className="setting ftFolder">
          <b>{t('tasks.taskFolder')}</b>
          <TaskFolder
            value={destination}
            exclusion={exclusion}
            change={apply}
            fail={() => failed(true)}
            disabled={busy}
          />
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

/** Tasks is optional. While it is off, its tab asks for the folder first. */
export function TaskSetup({ id, close, done }: { id: string; close: () => void; done: () => void }) {
  const { t } = useI18n()
  const { value: saved, destination, busy, error, failed, apply } = useTaskSettings(id)
  const [chosen, choose] = useState<TaskLocation>()
  const exclusion = useTaskExclusion(id)
  const value = chosen ?? destination
  const blocked = value.mode === 'ignored' && (!canExclude(exclusion) || unanswered(value, exclusion))
  async function turnOn() {
    if (!(await apply(value))) return
    close()
    done()
  }
  return (
    <Modal title={t('tasks.turnOn')} name="ftSetup" busy={busy} close={close}>
      <p>{t('tasks.setUpBody')}</p>
      <div className="formPart">
        <span className="formName">{t('tasks.taskFolder')}</span>
        <TaskFolder
          value={value}
          exclusion={exclusion}
          change={(next) => {
            failed(false)
            choose(next)
          }}
          fail={() => failed(true)}
          disabled={busy || (!saved && !error)}
        />
      </div>
      {error && (
        <div role="alert">
          <Notice kind="warn">{error}</Notice>
        </div>
      )}
      <div className="formEnd">
        <button className="btn ghost" disabled={busy} onClick={close}>
          {t('common.cancel')}
        </button>
        <button
          className="btn primary"
          disabled={blocked || busy || (!saved && !error)}
          onClick={() => void turnOn()}
        >
          {busy ? <LoaderCircle className="turning" /> : <ListChecks />}
          {t('tasks.turnOn')}
        </button>
      </div>
    </Modal>
  )
}
