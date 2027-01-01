import { loadsOnDemand, type TeamMember } from '@fledgent/contracts'
import { Brain, Check, Plus, Shirt, UserRoundPlus, X } from 'lucide-react'
import { useState, type Dispatch, type SetStateAction } from 'react'
import type { Ctx } from '../../app/context'
import { Confirm } from '../../components/Confirm'
import { EditText } from '../../components/EditText'
import { useI18n } from '../../i18n/I18nProvider'
import type { Draft } from './draft'
import { Instructions } from './Instructions'
import { Kit } from './Kit'
import { dropped } from './kitItem'
import { Works } from './MemberPanel'
import { keepsOwn, MemoryChoice } from './MemoryMode'
import { Part, type SectionProps } from './Part'
import { Picture } from './Picture'
import { Wardrobe } from './Wardrobe'

type Props = {
  ctx: Ctx
  draft: Draft
  editing?: TeamMember
  members: TeamMember[]
  change: Dispatch<SetStateAction<Draft | undefined>>
  busy: boolean
  invalid: boolean
  saving: boolean
  failed: boolean
  commit: (draft: Draft) => Promise<boolean>
}

export function DraftPreview({
  ctx,
  members,
  draft,
  editing,
  change,
  invalid,
  busy,
  saving,
  failed,
  commit,
}: Props) {
  const { t, fmt } = useI18n()
  const { member: m, notes } = draft
  const [dressing, dress] = useState(false)
  const [approved, approve] = useState<string>()
  const [confirming, confirm] = useState(false)
  const loss = editing ? dropped(editing, m) : []
  const access = JSON.stringify(m.servers)
  const broad = m.servers.right === 'all' || Object.values(m.servers.rights).includes('all')
  const update: SectionProps['update'] = async (edit) => {
    change((now) => {
      if (!now) return now
      const patch = typeof edit === 'function' ? edit(now.member) : edit
      return { ...now, member: { ...now.member, ...patch } }
    })
    return true
  }
  const props = { m, update, ctx }
  return (
    <aside className="memberSide draftPreview" aria-label={t('team.draft')}>
      <div className="sideScroll" inert={busy || saving}>
        <div className="draftWho">
          <button
            type="button"
            className="draftPicture"
            onClick={() => dress(true)}
            aria-label={t('team.dress')}
            data-tip={t('team.dress')}
          >
            <Picture member={m} project={ctx.a} size={92} />
            <Shirt />
          </button>
          <div className="col">
            <h2>
              <EditText
                name="short"
                label={t('team.names')}
                value={m.name}
                max={40}
                needed
                save={(name) => update({ name })}
              />
            </h2>
            <EditText
              name="short memberRole"
              label={t('team.role')}
              value={m.title}
              max={64}
              placeholder={t('team.addRole')}
              save={(title) => update({ title })}
            />
            <small>{editing ? t('team.editing', { name: editing.name }) : t('team.dna')}</small>
          </div>
        </div>
        <Instructions m={m} update={update} />
        <div className="memberParts">
          {!loadsOnDemand(ctx.a) && <p className="need">{t('team.clientOnly')}</p>}
          <Kit {...props} kind="servers" draft />
          <Kit {...props} kind="skills" draft />
          <DraftMemory
            {...props}
            notes={notes}
            set={(notes) => change((now) => now && { ...now, notes })}
          />
          <Works {...props} />
        </div>
      </div>
      <div className="draftSave" data-foot>
        {invalid && <small role="alert">{t('team.invalid')}</small>}
        {failed && <small role="alert">{t('questions.failedSave')}</small>}
        {broad && (
          <label>
            <input
              type="checkbox"
              checked={approved === access}
              disabled={busy || saving}
              onChange={(e) => approve(e.target.checked ? access : undefined)}
            />
            {t('team.confirmAll')}
          </label>
        )}
        <button
          type="button"
          className="btn primary"
          disabled={busy || saving || invalid || (broad && approved !== access)}
          onClick={() => (loss.length ? confirm(true) : void commit(draft))}
        >
          {editing ? <Check /> : <UserRoundPlus />}
          {t(saving ? 'team.pending' : editing ? 'team.update' : 'team.add')}
        </button>
      </div>
      {confirming && editing && (
        <Confirm
          title={t('team.loseTitle', { name: fmt.list(loss) })}
          action={t('team.update')}
          forGood
          run={() => commit(draft)}
          problem={t('questions.failedSave')}
          close={() => confirm(false)}
        >
          <p>{t('team.loseText', { name: editing.name })}</p>
        </Confirm>
      )}
      {dressing && (
        <Wardrobe
          member={m}
          members={members}
          project={ctx.a}
          keepCharacter
          close={() => dress(false)}
          apply={(look) => {
            void update({ look })
            dress(false)
          }}
        />
      )}
    </aside>
  )
}

function DraftMemory({
  ctx,
  m,
  update,
  notes,
  set,
}: SectionProps & { notes: string[]; set: (notes: string[]) => void }) {
  const { t } = useI18n()
  const [adding, add] = useState(false)
  // Without a place for them, they would wait where nobody reads them.
  const own = keepsOwn(m.memory.mode)
  const summary = [
    t(`team.memory_${m.memory.mode}`),
    ...(own && notes.length ? [t('team.notes', { count: notes.length })] : []),
  ].join(' · ')
  return (
    <Part id="memory" name={t('team.memory')} icon={Brain} about={summary}>
      <MemoryChoice {...{ ctx, m, update }} />
      {own &&
        notes.map((text, i) => (
          <div key={i} className="kitRow memberNote">
            <EditText
              label={t('team.note')}
              value={text}
              lines
              styled
              needed
              max={16000}
              save={async (next) => {
                set(notes.toSpliced(i, 1, next))
                return true
              }}
            />
            <button
              type="button"
              className="iconBtn small"
              aria-label={t('common.remove') + ' ' + (i + 1)}
              data-tip={t('common.remove')}
              onClick={() => set(notes.toSpliced(i, 1))}
            >
              <X />
            </button>
          </div>
        ))}
      {!own ? null : adding ? (
        <div className="kitRow memberNote">
          <EditText
            label={t('team.note')}
            placeholder={t('team.note')}
            value=""
            lines
            styled
            focus
            max={16000}
            left={() => add(false)}
            save={async (text) => {
              if (text) set([...notes, text])
              return true
            }}
          />
        </div>
      ) : (
        <button className="kitAdd" type="button" onClick={() => add(true)}>
          <Plus />
          {t('team.addNote')}
        </button>
      )}
    </Part>
  )
}
