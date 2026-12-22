import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { monitorShell, scriptHash } from './monitor-shell.mjs'

const sha256 = value => createHash('sha256').update(value).digest()

const securityHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': `default-src 'none'; script-src 'sha256-${scriptHash}'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
};

function isLocal(server, req) {
  const address = server.address();
  const host = address && typeof address === 'object'
    ? `127.0.0.1:${address.port}`
    : null;
  const { host: hosts, origin, referer, 'sec-fetch-site': site } =
    req.headersDistinct;

  if (!host || hosts?.length !== 1 || hosts[0] !== host) return false;

  const localOrigin = `http://${host}`;
  if (
    (origin && (origin.length !== 1 || origin[0] !== localOrigin)) ||
    (site && (site.length !== 1 || !['same-origin', 'none'].includes(site[0])))
  ) return false;

  if (referer) {
    try {
      if (referer.length !== 1 || new URL(referer[0]).origin !== localOrigin) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}

export function createMonitor({ token, read }) {
  if (typeof token !== 'string' || !token) throw new TypeError('Token is required');
  const expected = sha256(`Bearer ${token}`);

  const server = createServer((req, res) => {
    const send = (status, body = '', type = 'text/plain') => {
      res.writeHead(status, {
        ...securityHeaders,
        'Content-Type': `${type}; charset=utf-8`,
      });
      res.end(body);
    };

    if (!isLocal(server, req)) return send(403);
    const { authorization } = req.headersDistinct;
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return send(405);
    }
    if (req.url === '/') return send(200, monitorShell, 'text/html');
    if (req.url !== '/snapshot') return send(404);

    if (authorization?.length !== 1 || !timingSafeEqual(sha256(authorization[0]), expected)) {
      return send(401);
    }

    let body;
    try {
      body = JSON.stringify(read());
    } catch {
      return send(503, 'Service unavailable');
    }
    if (body === undefined) return send(503, 'Service unavailable');
    return send(200, body, 'application/json');
  });

  return server;
}
