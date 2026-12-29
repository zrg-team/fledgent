import fs from 'node:fs'
import path from 'node:path'

/** The app, as `npm run build` leaves it. */
export const program = path.resolve('dist/fledgent-app' + (process.platform === 'win32' ? '.exe' : ''))
/** All clients that it knows. */
export const clients = Object.keys(
  JSON.parse(fs.readFileSync('engines/app/contracts.json', 'utf8')).clients,
)

/**
 * Deletes the folder of a test. A program that has just ended can hold it for a moment on Windows,
 * and `maxRetries` does not wait when it is the folder itself. One that goes on makes the test fail.
 */
export function remove(dir) {
  const until = Date.now() + 5000
  for (;;) {
    try {
      return fs.rmSync(dir, { recursive: true, force: true })
    } catch (e) {
      if (Date.now() > until) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
    }
  }
}
