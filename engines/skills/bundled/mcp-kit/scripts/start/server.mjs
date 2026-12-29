// Notes that an agent can search and read. Replace the two tools with your own.
// Only the protocol goes to standard output. Messages for people: console.error.
import { McpServer } from '@modelcontextprotocol/server'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import fs from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'

// The one folder that this server may read. It comes from the user, never from the model.
const root = await fs.realpath(path.resolve(process.argv[2] ?? '.'))

/** A file below the folder, or an error. It also stops links that lead out of it. */
async function inside(name) {
  const file = await fs.realpath(path.resolve(root, name)).catch(() => {
    throw Error(`There is no note "${name}". Use search_notes to find the right name.`)
  })
  if (path.relative(root, file).startsWith('..') || path.isAbsolute(path.relative(root, file)))
    throw Error('This file is outside of the notes.')
  return file
}
async function notes() {
  const all = await fs.readdir(root, { recursive: true, withFileTypes: true })
  return all
    .filter((x) => x.isFile() && x.name.endsWith('.md') && !x.parentPath.includes('node_modules'))
    .map((x) => path.relative(root, path.join(x.parentPath, x.name)).replaceAll('\\', '/'))
}
const say = (text) => ({ content: [{ type: 'text', text }] })
/** Errors go back to the model as text, so that it can try something else. */
const safe = (work) => async (input) => {
  try {
    return say(await work(input))
  } catch (e) {
    return { ...say(e.message), isError: true }
  }
}

serveStdio(() => {
  const server = new McpServer({ name: 'NEW-SERVER', version: '1.0.0' })
  server.registerTool(
    'search_notes',
    {
      title: 'Search notes',
      description:
        'Finds notes that contain a word or phrase. Returns the name of each note with the first line that matches. Use it before read_note.',
      inputSchema: z.object({
        text: z.string().min(2).max(100).describe('A word or phrase, such as "opening hours"'),
        limit: z.number().int().min(1).max(50).default(10).describe('How many notes at most'),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe(async ({ text, limit }) => {
      const found = []
      for (const name of await notes()) {
        const lines = (await fs.readFile(path.join(root, name), 'utf8')).split('\n')
        const line = lines.findIndex((x) => x.toLowerCase().includes(text.toLowerCase()))
        if (line >= 0) found.push(`${name}:${line + 1}  ${lines[line].trim().slice(0, 160)}`)
      }
      if (!found.length) return `No note contains "${text}". Try a shorter word.`
      const more = found.length - limit
      return found.slice(0, limit).join('\n') + (more > 0 ? `\n${more} more. Use a longer phrase.` : '')
    }),
  )
  server.registerTool(
    'read_note',
    {
      title: 'Read a note',
      description:
        'Returns the text of one note. Long notes come in parts of 200 lines, and the last line says how to get the next part.',
      inputSchema: z.object({
        name: z.string().describe('The name from search_notes, such as "shop/hours.md"'),
        from: z.number().int().min(1).default(1).describe('The first line'),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe(async ({ name, from }) => {
      if (!name.endsWith('.md')) throw Error('Only notes can be read. Their names end with .md.')
      const lines = (await fs.readFile(await inside(name), 'utf8')).split('\n'),
        end = from + 199
      const next = lines.length > end ? `\n(${lines.length} lines. Next part: from ${end + 1})` : ''
      return lines.slice(from - 1, end).join('\n') + next
    }),
  )
  return server
})
