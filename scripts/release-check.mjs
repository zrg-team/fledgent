// GitHub decides from the checked-out commit and published releases. An unfinished draft is invisible.
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, statSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { currentVersion, isNewer, isReleaseVersion } from './version.mjs'
import { book, folder, notesOf, problemsOf, read } from './notes.mjs'

export function releasePlan(version, latest) {
  if (!isReleaseVersion(version)) throw Error('Use a version such as 0.25.0 in the root package.json.')
  const tag = 'v' + version
  if (latest && !isNewer(version, latest.tagName.replace(/^v/, '')))
    return { tag, reason: `${tag} is no newer than the published release ${latest.tagName}.` }
  const notes = existsSync(book) && notesOf(version)
  if (!notes) return { tag, reason: `Waiting for notes for ${tag} in ${book}.` }
  const problems = problemsOf(version, notes)
  if (!read(notes).highlights.length) problems.push('Include a highlight with a picture.')
  const banner = statSync(folder(version) + '/cover.svg', { throwIfNoEntry: false })
  if (!banner?.isFile() || !banner.size) problems.push('Missing release banner.')
  return { tag, reason: problems.join('\n') }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = [
    'release',
    'list',
    '--exclude-drafts',
    '--exclude-pre-releases',
    '--limit',
    '1',
    '--json',
    'tagName',
  ]
  const [latest] = JSON.parse(execFileSync('gh', args, { encoding: 'utf8' }))
  const { tag, reason } = releasePlan(currentVersion(), latest)
  const summary = reason ? `Release skipped. ${reason}` : `Ready to release ${tag}.`
  console.log(summary)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n')
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `ready=${!reason}\ntag=${tag}\n`)
}
