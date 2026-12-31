import { useState } from 'react'
import type { TeamMember } from '@fledgent/contracts'
import { Modal } from '../../components/Modal'
import { useI18n } from '../../i18n/I18nProvider'
import type { Task } from '../tasks/model'
import type { Tasks } from './Team'
import { matches } from './model'
type Frame = {
  tasks: Tasks
  close: () => void
  notify: (note: { text: string; undo?: () => void }) => void
}

export function Assign({
  tasks,
  list,
  members,
  close,
  notify,
}: Frame & { list: Task[]; members: TeamMember[] }) {
  const { t } = useI18n()
  const [even, set] = useState(false),
    [choices, choose] = useState<Record<string, string>>({})
  const rows = list.map((task, i) => ({
    task: task.name,
    member: choices[task.name] ?? (even ? members[i % members.length].name : matches(task, members)),
  }))
  const selected = rows.filter((r) => !!r.member)
  return (
    <Modal
      title={list.length === 1 ? t('team.assignOne') : t('team.assign', { n: list.length })}
      close={close}
      name="teamPage wide"
    >
      <div className="body">
        <div className="between wrap">
          <div className="seg">
            {[false, true].map((value) => (
              <button
                key={String(value)}
                aria-pressed={value === even}
                onClick={() => {
                  choose({})
                  set(value)
                }}
              >
                {t(value ? 'team.even' : 'team.fit')}
              </button>
            ))}
          </div>
          <small>{t('team.offline')}</small>
        </div>
        <div className="deal">
          {rows.map((r, i) => (
            <label key={r.task} className="dealRow">
              <span className="col">
                <b>{list[i].title}</b>
                <small>{r.member ? list[i].tags.join(' · ') : t('team.noMatch')}</small>
              </span>
              <select
                value={r.member}
                onChange={(e) => choose({ ...choices, [r.task]: e.target.value })}
              >
                <option value="">{t('team.choose')}</option>
                {members.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.name} · {m.title}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div className="end">
          <small>{t('team.nothingStarts')}</small>
          <button className="btn" onClick={close}>
            {t('team.cancel')}
          </button>
          <button
            className="btn primary"
            disabled={!selected.length || !tasks.ready}
            onClick={() => {
              notify({ text: t('team.given'), undo: tasks.assign(selected) })
              close()
            }}
          >
            {t('team.assignAll')} · {selected.length}
          </button>
        </div>
      </div>
    </Modal>
  )
}
export function Give({ tasks, member, close, notify }: Frame & { member: TeamMember }) {
  const { t } = useI18n()
  const [title, type] = useState('')
  function give(task?: Task) {
    const undo = task ? tasks.assign([{ task: task.name, member: member.name }]) : undefined
    if (!task && !tasks.create(title, member.name)) return
    notify({ text: t('team.given'), undo })
    close()
  }
  return (
    <Modal title={t('team.give') + ' · ' + member.name} close={close} name="teamPage">
      <form
        className="body"
        onSubmit={(e) => {
          e.preventDefault()
          give()
        }}
      >
        <label>
          {t('team.newTask')}
          <input
            placeholder={t('team.taskTitle')}
            maxLength={240}
            value={title}
            onChange={(e) => type(e.target.value)}
          />
        </label>
        <div className="between">
          <small>{t('team.nothingStarts')}</small>
          <button className="btn primary" disabled={!title.trim() || !tasks.ready}>
            {t('team.give')}
          </button>
        </div>
        {tasks.open
          .filter((task) => !task.owners.includes(member.name))
          .map((task) => (
            <button key={task.name} className="rowLink" type="button" onClick={() => give(task)}>
              {task.title}
            </button>
          ))}
      </form>
    </Modal>
  )
}
