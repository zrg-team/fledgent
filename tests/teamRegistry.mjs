import { createServer } from 'node:http'

export const from = { registry: 'skills.sh', id: 'acme/skills/private-review' }

// Serve a real package locally. No public registry or installed clients are needed.
export async function registry(t, w) {
  const pages = {
    '/skills/skills/all-time/0': {
      total: 1,
      skills: [
        {
          source: 'acme/skills',
          skillId: 'private-review',
          name: 'private-review',
          installs: 5000,
          weeklyInstalls: [],
        },
      ],
    },
    ['/skills/download/' + from.id]: {
      files: [
        {
          path: 'SKILL.md',
          contents:
            '---\nname: private-review\ndescription: Checks each screen for contrast and spacing. Use when you change a component.\n---\n# Steps\n\n' +
            '1. Open the page and compare it with the design.\n'.repeat(6) +
            'See [colors](references/colors.md).\n',
        },
        { path: 'references/colors.md', contents: 'Contrast guide' },
      ],
    },
  }
  const site = createServer((req, res) => {
    const page = pages[req.url.split('?')[0]]
    res.writeHead(page ? 200 : 404)
    res.end(JSON.stringify(page))
  })
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve))
  t.after(() => site.close())
  for (const key of Object.keys(w.env))
    if (/^FLEDGENT_(SESSION_|MCP_|TERMINAL)/.test(key)) delete w.env[key]
  Object.assign(w.env, {
    FLEDGENT_SKILLS_URL: 'http://127.0.0.1:' + site.address().port,
    FREEHAND_HOME: w.dir('freehand'),
    OPENCODE_CONFIG_CONTENT: '',
    NO_PROXY: '127.0.0.1',
    HTTP_PROXY: '',
    http_proxy: '',
  })
  return pages
}
