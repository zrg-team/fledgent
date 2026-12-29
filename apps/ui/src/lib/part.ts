import { createElement, useEffect, useState, type FunctionComponent, type ReactNode } from 'react'

/** After an update, a page that is still open can ask for a file that is gone. It starts anew. */
export function orAnew(problem: unknown): never {
  const again = 'fledgent-anew'
  if (!sessionStorage.getItem(again)) {
    sessionStorage.setItem(again, '1')
    location.reload()
  }
  throw problem
}

/**
 * A large part of the page with a file of its own, which is read when it is needed for the first
 * time. From then on it is there at once, like every other part.
 */
export function part<C extends (props: never) => ReactNode>(load: () => Promise<C>): C {
  let ready: FunctionComponent<object> | undefined
  function Part(props: object) {
    const [, show] = useState(!!ready)
    useEffect(() => {
      if (!ready)
        load()
          .catch(orAnew)
          .then((loaded) => {
            ready = loaded as unknown as FunctionComponent<object>
            show(true)
          })
    }, [])
    return ready ? createElement(ready, props) : null
  }
  return Part as unknown as C
}
