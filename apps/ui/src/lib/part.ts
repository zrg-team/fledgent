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

const files = new Map<string, () => Promise<unknown>>()
/** Somebody points at what opens this page, so its file is read already. */
export const warm = (page: string) =>
  void files
    .get(page)?.()
    .catch(() => {})

/**
 * A large part of the page with a file of its own, which is read when it is needed for the first
 * time. From then on it is there at once, like every other part. One that is a page has its name.
 * `near` is what else can be done when somebody points at what opens it.
 */
export function part<C extends (props: never) => ReactNode>(
  load: () => Promise<C>,
  page: string | string[] = [],
  near?: () => unknown,
): C {
  let ready: FunctionComponent<object> | undefined
  const read = () => load().then((loaded) => (ready = loaded as unknown as FunctionComponent<object>))
  for (const name of [page].flat()) files.set(name, () => read().then(near))
  function Part(props: object) {
    const [, show] = useState(!!ready)
    useEffect(() => {
      if (!ready)
        read()
          .catch(orAnew)
          .then(() => show(true))
    }, [])
    return ready ? createElement(ready, props) : null
  }
  return Part as unknown as C
}
