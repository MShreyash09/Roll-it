import { deviceRequest, session, snapshotBody } from './device-api.mjs'
import { assets } from './pwa-assets.mjs'
import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { monitorShell, scriptHash } from './monitor-shell.mjs'

const sha256 = value => createHash('sha256').update(value).digest()

const securityHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': `default-src 'none'; worker-src 'self'; manifest-src 'self'; img-src 'self'; script-src 'sha256-${scriptHash}'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
};

function single(headers, name) {
  const values = headers[name]
  return values?.length === 1 ? values[0] : undefined
}

// Camera and Lens can supply an app referrer or a cross-site navigation.
// Only the empty shell is a landing page. Never relax the API request checks.
function landingPage(req) {
  if (req.method !== 'GET' || req.url !== '/') return false
  const headers = req.headersDistinct
  if (headers['sec-fetch-mode'] && single(headers, 'sec-fetch-mode') !== 'navigate') return false
  return !headers['sec-fetch-dest'] || single(headers, 'sec-fetch-dest') === 'document'
}

function allowedOrigin(server, req, tailnet) {
  const headers = req.headersDistinct
  const localHost = '127.0.0.1:' + server.address().port
  const host = single(headers, 'host')
  const origin = tailnet ? 'https://' + tailnet.host : `http://127.0.0.1:${server.address().port}`
  if (tailnet && single(headers, 'tailscale-user-login') !== tailnet.login) return false
  if (host !== localHost && (!tailnet || host !== tailnet.host)) return false
  if (landingPage(req)) return true
  if (headers.origin || req.method === 'POST') {
    if (single(headers, 'origin') !== origin) return false
  }
  if (headers['sec-fetch-site'] && !['same-origin', 'none'].includes(single(headers, 'sec-fetch-site'))) return false
  const referer = single(headers, 'referer')
  return !headers.referer || referer?.startsWith(origin + '/')
}

function authorized(req, expected) {
  const auth = single(req.headersDistinct, 'authorization')
  return Boolean(expected && auth && timingSafeEqual(sha256(auth), expected))
}

function post(req, send, write, actor) {
  const action = /^\/control\/(pause|resume|stop|retry)$/.exec(req.url)?.[1]
  if (!action || !write) return send(404)
  const headers = req.headersDistinct
  const runner = single(headers, 'x-runner')
  const version = single(headers, 'x-version')
  if (!runner || !/^\d{1,15}$/.test(version) || headers['transfer-encoding'] ||
      (headers['content-length'] && single(headers, 'content-length') !== '0')) return send(400)
  try {
    write(runner, Number(version), action, actor)
    return send(204)
  } catch {
    return send(409)
  }
}

export function createMonitor({ token, read, operator, write, tailnet, sessions, push }) {
  if (typeof token !== 'string' || !token) throw new TypeError('Token is required');
  const expected = sha256(`Bearer ${token}`);

  if (operator && operator === token) throw Error('Separate operator credential required')
  if (tailnet && (!tailnet.login || !tailnet.host)) throw Error('Missing identity')
  if (sessions && !tailnet) throw Error('Pairing requires private HTTPS')
  const editor = operator && sha256('Bearer ' + operator)

  function authenticate(req) {
    const device = session(req, sessions)
    const authorizedEditor = authorized(req, editor)
    const viewer = authorized(req, expected)
    const canWrite = authorizedEditor || Boolean(editor && device?.role === 'operator')
    return { device, authorizedEditor, viewer, canWrite }
  }

  function handlePost(req, res, send, { device, authorizedEditor, viewer, canWrite }) {
    if (!req.url.startsWith('/control/')) {
      const role = authorizedEditor ? 'operator' : viewer && 'viewer'
      void deviceRequest(req, res, send, role, sessions, push)
      return
    }
    if (!canWrite || (device && req.headers['x-device'] !== device.id)) return send(403)
    return post(req, send, write, tailnet?.login ?? 'Local operator')
  }

  const server = createServer((req, res) => {
    const send = (status, body = '', type = 'text/plain') => {
      res.writeHead(status, {
        ...securityHeaders,
        'Content-Type': `${type}; charset=utf-8`,
      });
      res.end(body);
    };

    if (!allowedOrigin(server, req, tailnet)) return send(403)
    const asset = assets.get(req.url)
    if (asset && req.method === 'GET') return send(200, asset.body, asset.type)
    let access
    try { access = authenticate(req) } catch { return send(503) }
    if (req.method === 'POST') return handlePost(req, res, send, access)
    if (req.method !== 'GET') return send(405)
    if (req.url === '/') return send(200, monitorShell, 'text/html')
    if (req.url !== '/snapshot') return send(404)
    const { canWrite, viewer, device } = access
    if (!canWrite && !viewer && !device) return send(401)
    let body;
    try {
      body = snapshotBody(read, canWrite, device, Boolean(sessions), push)
    } catch {
      return send(503, 'Service unavailable');
    }
    if (body === undefined) return send(503, 'Service unavailable');
    return send(200, body, 'application/json');
  });

  return server;
}
