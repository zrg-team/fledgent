import type { LucideIcon } from 'lucide-react'
import type { ComponentProps } from 'react'

/** Lines that fit below the title. */
export const screenLines = 6

export type ScreenLine = { name?: string; text: string }
export type Screen = { title: string; list: ScreenLine[]; note?: string }

/**
 * The large node in the middle. Its screen shows the commands of the node under the pointer, and always
 * has the same height.
 */
export function MainNode({
  icon: Icon,
  title,
  state,
  screen: { title: about, list, note },
  ...rest
}: {
  icon: LucideIcon
  title: string
  state: string
  screen: Screen
} & Omit<ComponentProps<'button'>, 'title'>) {
  return (
    <button className="node mainNode" {...rest}>
      <span className="mainTop">
        <Icon />
        <strong>{title}</strong>
        <em>{state}</em>
      </span>
      <span className="screen">
        <i className="cut">{'# ' + about}</i>
        {list.map(({ name, text }, i) => (
          <span key={i} data-named={!!name}>
            {name && <i className="cut">{name}</i>}
            <code className="cut">{text}</code>
          </span>
        ))}
        {note && <i className="cut">{'# ' + note}</i>}
      </span>
    </button>
  )
}
