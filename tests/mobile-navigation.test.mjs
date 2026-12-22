import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import { createMonitor } from '../src/monitor-http.mjs'

test('mobile app navigation opens only the shell for the correct Tailscale user', async t => {
  const tailnet = { host: 'runner.example.ts.net:8443', login: 'owner@example.com' }
  const read = t.mock.fn()
  const write = t.mock.fn()
  const server = createMonitor({ token: 'viewer', operator: 'operator', read, write, tailnet })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => server.close(resolve)))
  const headers = {
    host: tailnet.host, 'tailscale-user-login': tailnet.login,
    'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document',
    'sec-fetch-site': 'cross-site', referer: 'android-app://com.google.android.googlequicksearchbox/'
  }
  function send(path, overrides = {}, method = 'GET') {
    return new Promise((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: server.address().port, method, path,
        headers: { ...headers, ...overrides }, agent: false }, response => {
        response.resume()
        resolve(response.statusCode)
      })
      req.on('error', reject)
      req.end()
    })
  }
  assert.equal(await send('/'), 200)
  assert.equal(await send('/', { 'sec-fetch-site': 'none' }), 200)
  assert.equal(await send('/', { 'tailscale-user-login': 'someone-else' }), 403)
  assert.equal(await send('/', { host: 'other.example' }), 403)
  assert.equal(await send('/', { 'sec-fetch-dest': 'iframe' }), 403)
  assert.equal(await send('/snapshot', { authorization: 'Bearer viewer' }), 403)
  assert.equal(await send('/control/resume', { authorization: 'Bearer operator',
    origin: 'https://' + tailnet.host, 'x-runner': 'session', 'x-version': '1' }, 'POST'), 403)
  assert.equal(read.mock.callCount(), 0)
  assert.equal(write.mock.callCount(), 0)
})
