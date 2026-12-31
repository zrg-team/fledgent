import { Dices, Shirt, Undo2 } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { iconFaces, iconShapes, type TeamLook, type TeamMember, type View } from '@fledgent/contracts'
import { teamLooks as en } from '@fledgent/i18n/locales/en/teamLooks'
import { teamLooks as vi } from '@fledgent/i18n/locales/vi/teamLooks'
import { useI18n } from '../../i18n/I18nProvider'
import { Modal } from '../../components/Modal'
import { dyes, expressions, PARTS, sprites } from './art'
import { Picture } from './Picture'
import { randomLook, roleOf, twin, uniform } from './model'

type Slot = keyof typeof PARTS | 'shape' | 'eyes'
const slots: Slot[] = [
  'shape',
  'hat',
  'glasses',
  'face',
  'neck',
  'outfit',
  'back',
  'right',
  'left',
  'eyes',
]
export function Wardrobe({
  member,
  members,
  project,
  apply,
  close,
  keepCharacter = false,
}: {
  member: TeamMember
  members: TeamMember[]
  project: View
  apply: (look: TeamLook) => void
  close: () => void
  keepCharacter?: boolean
}) {
  const { t, locale } = useI18n(),
    role = roleOf(member.role)
  const labels = locale === 'vi' ? vi : en
  const [history, set] = useState([member.look]),
    [slot, pick] = useState<Slot>(keepCharacter ? 'hat' : 'shape')
  const look = history[history.length - 1]
  const others = members.filter((m) => m.id !== member.id)
  const similar = twin(look, others, project)
  const options =
    slot === 'shape'
      ? ['', ...Object.keys(sprites)]
      : slot === 'eyes'
        ? Object.keys(expressions)
        : ['none', ...Object.keys(PARTS[slot]).filter((k) => k !== 'none')]
  function name(slot: Slot, id: string | undefined) {
    if (slot === 'eyes') {
      const face = iconFaces.find((value) => value === id) ?? 'classic'
      return t(`agents.face_${face}`)
    }
    if (slot === 'shape') {
      const shape = iconShapes.find((value) => value === id)
      if (shape) return t(`agents.shape_${shape}`)
    }
    const items: Record<string, string> = labels[slot === 'right' || slot === 'left' ? 'hand' : slot]
    if (id && Object.hasOwn(items, id)) return items[id]
    return slot === 'shape' ? t('team.like') : t('team.none')
  }
  const lens = look.glasses ? PARTS.glasses[look.glasses]?.[2] : undefined
  const hidden = slot === 'eyes' && (lens?.band || (lens?.dark && lens.only === undefined))
  const active = look[slot] ?? (slot === 'shape' ? '' : slot === 'eyes' ? 'classic' : 'none')
  function choose(id: string) {
    if (active === id) return
    const patch: TeamLook = { [slot]: id || undefined }
    // A laptop uses both hands. Choosing another item frees the opposite hand in the same undo step.
    if ((slot === 'left' || slot === 'right') && id !== 'none') {
      const other = slot === 'left' ? 'right' : 'left'
      if (id === 'laptop' || look[other] === 'laptop') patch[other] = undefined
    }
    change(patch)
  }
  const wear = (change: TeamLook) => set([...history.slice(-49), change])
  const change = (patch: TeamLook) => wear({ ...look, ...patch })
  return (
    <Modal
      title={t('team.lookTitle', { name: member.name })}
      close={close}
      name="teamPage wear"
      instead={keepCharacter}
    >
      <div className="dress">
        <div className="mirror">
          <div className="memberStage" style={{ '--dye': look.main } as CSSProperties}>
            <Picture member={{ look }} project={project} size={224} />
          </div>
          <div className="sample">
            <Picture member={{ look }} project={project} size={22} />
            <span className="cut">{t('team.small')}</span>
            <div className="grow" />
            <Picture member={{ look }} project={project} size={48} />
          </div>
          <button
            className="btn primary"
            onClick={() => wear(randomLook(project, others, !keepCharacter))}
          >
            <Dices />
            {t('team.surprise')}
          </button>
          {role && (
            <button className="btn" onClick={() => wear({ ...uniform(role), shape: look.shape })}>
              <Shirt />
              {t('team.uniform')}
            </button>
          )}
          {history.length > 1 && (
            <button className="btn" onClick={() => set(history.slice(0, -1))}>
              <Undo2 />
              {t('team.undo')}
            </button>
          )}
          {similar && <small>{t('team.similar', { name: similar.name })}</small>}
        </div>
        <div className="parts">
          {slots
            .filter((k) => !keepCharacter || k !== 'shape')
            .map((k) => (
              <button key={k} aria-pressed={slot === k} onClick={() => pick(k)}>
                {t(`team.${k}`)}
                <small className="cut pieceName" title={name(k, look[k])}>
                  {name(k, look[k])}
                </small>
              </button>
            ))}
        </div>
        <div className="closet">
          <div className="pieces" key={slot}>
            {options.map((id) => {
              const item: TeamLook =
                slot === 'shape'
                  ? { shape: id || undefined }
                  : slot === 'eyes'
                    ? { ...look, glasses: undefined, eyes: id }
                    : {
                        shape: look.shape,
                        main: slot === 'outfit' || slot === 'back' ? look.main : '#8d99a3',
                        detail: look.detail,
                        top: look.top,
                        outfit: 'tee',
                        [slot]: id,
                      }
              return (
                <button
                  key={id}
                  className="pieceName"
                  aria-pressed={active === id}
                  onClick={() => choose(id)}
                >
                  <Picture
                    member={{ look: item }}
                    project={project}
                    size={56}
                    bust={['hat', 'face', 'glasses', 'eyes', 'shape'].includes(slot)}
                  />
                  {name(slot, id)}
                </button>
              )
            })}
          </div>
          <div className="dyes">
            {(['top', 'main', 'detail'] as const).map((k) => {
              const text = t(k === 'top' ? 'team.hat' : k === 'main' ? 'team.outfit' : 'team.detail')
              return (
                <div key={k} className="dye">
                  <span>{text}</span>
                  <div>
                    {dyes.map((color) => (
                      <button
                        key={color}
                        style={{ '--c': color } as CSSProperties}
                        aria-label={text + ' ' + color}
                        aria-pressed={look[k] === color}
                        onClick={() => change({ [k]: color })}
                      />
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <div className="end">
        <small aria-live="polite">{hidden ? labels.hiddenEyes : labels.projectColor}</small>
        <button className="btn" onClick={close}>
          {t('team.cancel')}
        </button>
        <button className="btn primary" onClick={() => apply(look)}>
          {t('team.done')}
        </button>
      </div>
    </Modal>
  )
}
