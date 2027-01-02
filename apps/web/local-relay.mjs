import { createServer } from 'node:http'
import { attachRelay } from './relay.mjs'

const site = new URL(process.argv[2])
if (
  site.protocol !== 'https:' &&
  !(site.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname))
)
  throw Error('Expected the Fledgent site address')
const server = attachRelay(
  createServer((_req, res) => res.writeHead(404).end()),
  site.origin,
)
server.once('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error
  server.listen(0, '127.0.0.1')
})
server.once('listening', () => {
  console.log('Paste this address into ' + site.origin)
  console.log('ws://127.0.0.1:' + server.address().port + '/wisp/')
  console.log('Leave this window open. Press Ctrl+C to stop.')
})
server.listen(8080, '127.0.0.1')
