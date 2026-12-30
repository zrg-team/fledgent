import { type FocusEvent, useState } from 'react'

/**
 * Whether the pointer or the keyboard is at a row. Its buttons are only made then: in a long list,
 * those that nobody can see would be half of all elements.
 */
export function useNear() {
  const [near, set] = useState(false)
  return [
    near,
    {
      // Entering is not told when the row before has gone from under the pointer.
      onPointerOver: () => set(true),
      onPointerLeave: () => set(false),
      onFocus: () => set(true),
      onBlur: (e: FocusEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set(false)
      },
    },
  ] as const
}
