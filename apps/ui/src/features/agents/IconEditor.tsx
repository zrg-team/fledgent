import {
  iconEffects,
  iconFaces,
  iconHats,
  iconMotions,
  iconShapes,
  type AgentIcon,
} from '@fledgent/contracts'
import { Dice5, Palette, Pencil, Rabbit, RotateCcw, Waves } from 'lucide-react'
import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import type { BitScene } from '../../app/bitScene'
import { Bot, defaultIcon } from '../../components/Brand'
import { Choices } from '../../components/Choices'
import { Modal } from '../../components/Modal'
import { useI18n } from '../../i18n/I18nProvider'
import { IconColors, swatches } from './IconColors'
import { IconMotion, type PreviewMode } from './IconMotion'
import { PixelEditor } from './PixelEditor'
import { projectPose, projectScenes, reactsToActivity } from './projectPose'

const tabs = [
  { id: 'character', icon: Rabbit },
  { id: 'colors', icon: Palette },
  { id: 'motion', icon: Waves },
  { id: 'draw', icon: Pencil },
] as const
type Tab = (typeof tabs)[number]['id']
const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)]
type Change = (part: Partial<AgentIcon>) => void

/** Edits stay here until saved. Null means to go back to the original icon. */
export function IconEditor({
  index,
  name,
  initial,
  save,
  close,
  children,
}: {
  index: number
  name: string
  initial?: AgentIcon
  save: (icon: AgentIcon | null) => boolean | Promise<boolean>
  close: () => void
  children?: ReactNode
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState(initial ?? null),
    [tab, show] = useState<Tab>(initial?.pixels ? 'draw' : 'character'),
    [preview, setPreview] = useState<PreviewMode | BitScene>('motion'),
    [saving, setSaving] = useState(false)
  const icon = draft ?? defaultIcon(index)
  const mode = tab === 'motion' ? preview : 'motion'
  const pose =
    mode === 'motion' || mode === 'hover'
      ? { icon: { ...icon, motion: icon[mode] ?? icon.motion }, scene: undefined }
      : projectPose(icon, mode)
  const empty = !!icon.pixels && !/[1-4]/.test(icon.pixels)
  function change(part: Partial<AgentIcon>) {
    setDraft((prev) => {
      const next = { ...(prev ?? defaultIcon(index)), ...part }
      // Drawings have no separate eyes to animate.
      if (next.pixels) {
        for (const key of ['motion', 'hover', 'working', 'waiting'] as const)
          if (next[key] === 'blink') next[key] = 'pulse'
      }
      return next
    })
  }
  function shuffle() {
    // A shuffle can recolor a drawing, but should never throw away its pixels.
    const look = icon.pixels
      ? { eyes: pick(swatches)[1] }
      : {
          shape: pick(iconShapes.filter((x) => x !== icon.shape)),
          face: pick(iconFaces),
          hat: pick(iconHats),
          eyes: undefined,
        }
    change({
      ...look,
      color: pick(swatches)[1],
      accent: pick(swatches)[1],
      effect: pick(iconEffects),
      motion: pick(iconMotions.filter((x) => x !== 'none')),
      hover: pick(['dance', 'jump', 'jelly', 'tilt'] as const),
    })
    setPreview('motion')
    if (tab === 'draw' && !icon.pixels) show('character')
  }
  return (
    <Modal title={t('agents.editIcon')} name="iconDialog" close={close} busy={saving} instead>
      {children}
      <form
        className="iconEditor"
        inert={saving}
        aria-busy={saving}
        onSubmit={async (e) => {
          e.preventDefault()
          if (empty || saving) return
          if (draft === (initial ?? null)) return close()
          setSaving(true)
          if (await save(draft)) close()
          else setSaving(false)
        }}
      >
        <div className="iconPreview" style={{ '--preview-color': icon.color } as CSSProperties}>
          <div className="iconScene">
            <Bot n={index} icon={pose.icon} scene={pose.scene} />
          </div>
          <div className="iconCaption">
            <b className="cut" title={name}>
              {name || t('common.agent')}
            </b>
            <small>
              {icon.pixels ? t('agents.drawing') : t(`agents.shape_${icon.shape}`)} ·{' '}
              {pose.scene === 'working' || pose.scene === 'waiting'
                ? t(`agents.${pose.scene}`)
                : pose.scene && pose.scene !== 'idle'
                  ? t(`agents.scene_${pose.scene}`)
                  : t(`agents.motion_${pose.icon.motion}`)}
            </small>
          </div>
          {tab === 'motion' && (
            <label className="iconTest">
              {t('agents.preview')}
              <select
                value={preview}
                onChange={(e) => setPreview(e.target.value as PreviewMode | BitScene)}
              >
                <option value="motion">{t('agents.usual')}</option>
                {(['hover', 'working', 'waiting'] as const).map((key) => (
                  <option key={key} value={key}>
                    {t(`agents.${key}`)}
                  </option>
                ))}
                {reactsToActivity(icon) && (
                  <optgroup label={t('agents.scenePreview')}>
                    {projectScenes.map(
                      (key) =>
                        key !== 'working' &&
                        key !== 'waiting' && (
                          <option key={key} value={key}>
                            {t(`agents.scene_${key}`)}
                          </option>
                        ),
                    )}
                  </optgroup>
                )}
              </select>
            </label>
          )}
          <button className="btn" type="button" onClick={shuffle}>
            <Dice5 /> {t('agents.shuffle')}
          </button>
        </div>
        <div className="iconControls">
          <Choices
            name="wide iconTabs"
            label={t('agents.editIcon')}
            items={tabs.map((x) => ({ ...x, name: t(`agents.${x.id}`) }))}
            chosen={tab}
            choose={(id) => {
              show(id)
              setPreview('motion')
            }}
          />
          {tab === 'character' && <Character icon={icon} change={change} />}
          {tab === 'colors' && <IconColors icon={icon} change={change} />}
          {tab === 'motion' && <IconMotion icon={icon} change={change} setPreview={setPreview} />}
          <div hidden={tab !== 'draw'}>
            <PixelEditor icon={icon} change={change} />
          </div>
        </div>
        {empty && (
          <small role="alert" data-tone="ask">
            {t('agents.emptyDrawing')}
          </small>
        )}
        {[icon.motion, icon.hover, icon.working, icon.waiting, icon.effect].some(
          (x) => x && x !== 'none',
        ) && <small className="iconReduced">{t('agents.reduced')}</small>}
        <div className="formEnd">
          <button
            type="button"
            className="link"
            disabled={!draft}
            onClick={() => {
              setDraft(null)
              show('character')
            }}
          >
            <RotateCcw /> {t('agents.reset')}
          </button>
          <button type="button" className="btn ghost" onClick={close}>
            {t('common.cancel')}
          </button>
          <button className="btn primary" disabled={empty || saving}>
            {t('common.save')}
          </button>
        </div>
      </form>
    </Modal>
  )
}

type Controls = { icon: AgentIcon; change: Change }

/** Each thumbnail shows just the choice being made, with the user's colors. */
function Character({ icon, change }: Controls) {
  const { t } = useI18n()
  const group = useId()
  const still = {
    ...icon,
    pixels: undefined,
    motion: 'none',
    hover: undefined,
    effect: undefined,
    blink: false,
  } as const
  const groups = [
    {
      part: 'shape',
      options: iconShapes.map((value) => ({ value, label: t(`agents.shape_${value}`) })),
    },
    { part: 'face', options: iconFaces.map((value) => ({ value, label: t(`agents.face_${value}`) })) },
    { part: 'hat', options: iconHats.map((value) => ({ value, label: t(`agents.hat_${value}`) })) },
  ] as const
  return (
    <>
      {icon.pixels && <small>{t('agents.replaceDrawing')}</small>}
      {groups.map(({ part, options }) => {
        const selected = options.find((option) => option.value === icon[part]) ?? options[0]
        return (
          <div key={part}>
            <h3>
              {t(`agents.${part}`)} <small>{selected.label}</small>
            </h3>
            <div className={'iconShapes ' + part} role="radiogroup" aria-label={t(`agents.${part}`)}>
              {options.map(({ value: option, label }) => (
                <label key={option} title={label}>
                  <input
                    type="radio"
                    name={group + part}
                    aria-label={label}
                    checked={!icon.pixels && selected.value === option}
                    onChange={() => change({ [part]: option, pixels: undefined })}
                  />
                  <Bot n={0} icon={{ ...still, hat: 'none', [part]: option }} />
                </label>
              ))}
            </div>
          </div>
        )
      })}
    </>
  )
}
