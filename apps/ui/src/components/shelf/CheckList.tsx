import { CircleAlert, CircleCheck, CircleX } from 'lucide-react'

export type CheckState = 'pass' | 'warn' | 'fail'
export type CheckItem = {
  id: string
  state: CheckState
  /** What the icon means, for screen readers. */
  meaning: string
  title: string
  text: string
}

const icons = { pass: CircleCheck, warn: CircleAlert, fail: CircleX }
const order = { fail: 0, warn: 1, pass: 2 }

export const worstFirst = (items: CheckItem[]) =>
  [...items].sort((x, y) => order[x.state] - order[y.state])

export function CheckList({ items }: { items: CheckItem[] }) {
  return (
    <ul className="checkList">
      {items.map(({ id, state, meaning, title, text }) => {
        const Icon = icons[state]
        return (
          <li key={id} data-state={state}>
            <Icon aria-label={meaning} />
            <span>
              <b>{title}</b>
              <small>{text}</small>
            </span>
          </li>
        )
      })}
    </ul>
  )
}
