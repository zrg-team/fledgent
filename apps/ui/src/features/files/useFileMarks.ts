import { useEffect, useState } from 'react'
import { unseen } from '../../lib/sight'
import { demo, files } from '../../services/api'
import { fileMarks } from './status'

/** Git must never hold up the first listing, or run once per expanded folder. */
export function useFileMarks(id: string, hidden: boolean, revision: number) {
  const [marks, set] = useState(() => fileMarks([]))
  useEffect(() => {
    if (hidden) return
    let left = false,
      busy = false,
      timer = 0
    async function read() {
      if (left || busy || unseen()) return
      busy = true
      clearTimeout(timer)
      const start = performance.now()
      try {
        const items = await files.status(id)
        if (!left) set(() => fileMarks(items))
      } catch {
        if (!left) set(() => fileMarks([]))
      } finally {
        busy = false
        if (!left && !demo)
          timer = window.setTimeout(read, Math.max(10000, (performance.now() - start) * 20))
      }
    }
    void read()
    document.addEventListener('visibilitychange', read)
    window.addEventListener('focus', read)
    return () => {
      left = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', read)
      window.removeEventListener('focus', read)
    }
  }, [id, hidden, revision])
  return marks
}
