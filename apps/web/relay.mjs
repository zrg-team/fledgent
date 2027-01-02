import { server as wisp, logging } from '@mercuryworkshop/wisp-js/server'

// Only the bundled client needs outbound connections for account sign-in.
export function attachRelay(server, site) {
  logging.set_level(logging.WARN)
  Object.assign(wisp.options, {
    hostname_whitelist: [/^opencode\.ai$/i, /^models\.opencode\.ai$/i],
    port_whitelist: [443],
    allow_direct_ip: false,
    allow_private_ips: false,
    allow_loopback_ips: false,
    allow_udp_streams: false,
    parse_real_ip: false,
    stream_limit_total: 32,
    dns_result_order: 'ipv4first',
  })
  server.on('upgrade', (req, socket, head) => {
    const port = server.address().port
    const host = req.headers.host
    const allowed = host === '127.0.0.1:' + port || (!site && host === 'localhost:' + port)
    if (!allowed || req.headers.origin !== (site ?? 'http://' + host) || req.url !== '/wisp/') {
      return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    }
    wisp.routeRequest(req, socket, head)
  })
  return server
}
