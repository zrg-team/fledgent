import {
  ArrowLeft,
  ChevronsUpDown,
  ExternalLink,
  FolderOpen,
  Globe,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCw,
  Smartphone,
  Square,
  Tablet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { type ReactNode, useRef, useState } from 'react'
import { Choices } from '../../components/Choices'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { screens, type Device } from './model'

const devices = { desktop: Monitor, tablet: Tablet, phone: Smartphone } satisfies Record<
  Device,
  LucideIcon
>

/** In the panel beside a session, a result leads back to the list and can be closed. */
export type Beside = { back: () => void; close: () => void }

/** The list of all results: beside the view until it is hidden, or in a popover at the name of the result. */
export type Others =
  | { hidden: boolean; flip: () => void }
  | { count: number; list: (done: () => void) => ReactNode }

/** The name of a result, and what can be done with the view of it. */
export function Toolbar({
  icon: Icon,
  title,
  status,
  trail,
  about,
  others,
  actions,
  beside,
  device,
  turn,
  reload,
  browser,
  program,
  folder,
  stop,
}: {
  icon: LucideIcon
  title: string
  status?: ReactNode
  trail?: ReactNode
  about: string
  others?: Others
  actions?: ReactNode
  beside?: Beside
  device?: Device
  turn?: (device: Device) => void
  reload?: () => void
  browser?: () => void
  program?: () => void
  folder?: () => void
  stop?: () => void
}) {
  const { t } = useI18n()
  const tools = [
    [stop, Square, 'preview.stop'],
    [reload, RotateCw, 'preview.reload'],
    [folder, FolderOpen, 'preview.folder'],
    [browser, program ? Globe : ExternalLink, 'preview.browser'],
    [program, ExternalLink, 'preview.defaultApp'],
  ] as const
  const name = (
    <span className="tmTitle">
      <b className="cut" title={title}>
        {status}
        {title}
      </b>
      <small className="cut" title={about}>
        <Icon />
        {trail ?? about}
      </small>
    </span>
  )
  return (
    <header className="pvTop">
      {beside ? (
        <Tool icon={ArrowLeft} label={t('preview.back')} act={beside.back} />
      ) : (
        others &&
        'flip' in others && (
          <Tool
            icon={others.hidden ? PanelLeftOpen : PanelLeftClose}
            label={t(others.hidden ? 'preview.showList' : 'preview.hideList')}
            act={others.flip}
          />
        )
      )}
      {others && 'list' in others ? <Pick {...others}>{name}</Pick> : name}
      {actions}
      {device && turn && (
        <Choices
          label={t('preview.size')}
          chosen={device}
          choose={turn}
          items={(Object.keys(devices) as Device[]).map((id) => ({
            id,
            icon: devices[id],
            tip: t(`preview.device_${id}`, { width: screens[id].width }),
          }))}
        />
      )}
      <span className="tmTools">
        {tools.map(
          ([act, icon, label]) => act && <Tool key={label} icon={icon} label={t(label)} act={act} />,
        )}
        {beside && <Tool icon={X} label={t('preview.close')} act={beside.close} />}
      </span>
    </header>
  )
}

/** With little room, the name of the result opens the list of all. */
function Pick({ count, list, children }: Extract<Others, { count: number }> & { children: ReactNode }) {
  const { t, fmt } = useI18n()
  const [open, show] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const close = () => show(false)
  return (
    <div className="tmPick">
      <button ref={button} aria-haspopup="dialog" aria-expanded={open} onClick={() => show(!open)}>
        {children}
        <em className="count">{fmt.number(count)}</em>
        <ChevronsUpDown />
      </button>
      {open && (
        <Popover at={button} close={close} label={t('app.page_results')} name="pvPick">
          {list(close)}
        </Popover>
      )}
    </div>
  )
}

export function Tool({ icon: Icon, label, act }: { icon: LucideIcon; label: string; act: () => void }) {
  return (
    <button className="iconBtn" data-tip={label} aria-label={label} onClick={act}>
      <Icon />
    </button>
  )
}
