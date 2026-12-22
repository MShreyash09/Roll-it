import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { generateVAPIDKeys } from 'web-push'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { devices } from '../src/devices.mjs'
import { createPush } from '../src/monitor-push.mjs'
import { deliver } from '../src/notify.mjs'
import { createMonitor } from '../src/monitor-http.mjs'

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'roll-device-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('device sessions survive reopening, expire in seven days and reject ambiguous credentials', t => {
  const dir = workspace(t)
  const first = devices(dir)
  const { cookie, id } = first.pair('operator')
  for (const flag of ['Secure', 'HttpOnly', 'SameSite=Strict', 'Path=/', 'Max-Age=604800'])
    assert.ok(cookie.includes(flag))
  const header = cookie.split(';')[0]
  assert.equal(devices(dir).lookup(header).id, id)
  assert.equal(first.lookup(header + '; ' + header), undefined)
  assert.equal(devices(workspace(t)).lookup(header), undefined)
  const expired = Date.now() + 604801000
  t.mock.method(Date, 'now', () => expired)
  assert.equal(first.lookup(header), undefined)
  assert.deepEqual(first.list(), [])
})

test('HTTPS pairing preserves role and requires correct identity, origin and device on control requests', async t => {
  const sessions = devices(workspace(t))
  const tailnet = { host: 'test.ts.net:8443', login: 'owner@example.com' }
  const write = t.mock.fn()
  const server = createMonitor({ sessions, tailnet, token:'viewer', operator:'operator', write, read: canWrite => ({canWrite}) })
  server.listen(0, '127.0.0.1')
  await once(server,'listening')
  t.after(() => new Promise(resolve => server.close(resolve)))
  function send(path, headers = {}) {
    return fetch('http://127.0.0.1:' + server.address().port + path, {
      method: path === '/snapshot' ? 'GET' : 'POST',
      headers: { 'tailscale-user-login':tailnet.login, origin:'https://' + tailnet.host, 'x-roll':'1', ...headers }
    })
  }
  assert.equal((await send('/pair')).status,403)
  assert.equal((await send('/pair',{authorization:'Bearer operator',origin:'https://wrong.example'})).status,403)
  for (const role of ['viewer','operator']) {
    const response = await send('/pair',{authorization:'Bearer ' + role})
    assert.equal(response.status,204)
    const cookie = response.headers.get('set-cookie').split(';')[0]
    const data = await (await send('/snapshot',{cookie})).json()
    assert.equal(data.device.role,role)
    assert.equal(data.canWrite, role === 'operator')
    assert.equal((await send('/snapshot',{cookie,'tailscale-user-login':'other'})).status,403)
    const headers = { cookie, 'x-runner':'run', 'x-version':'1' }
    assert.equal((await send('/control/resume',headers)).status,403)
    headers['x-device'] = data.device.id
    assert.equal((await send('/control/resume',headers)).status,role === 'operator' ? 204 : 403)
    assert.equal((await send('/forget',headers)).status,204)
    assert.equal((await send('/snapshot',{cookie})).status,401)
  }
  assert.equal(write.mock.callCount(),1)
})

function subscription(endpoint) {
  return { endpoint, keys:{auth:randomBytes(16).toString('base64url'),p256dh:generateVAPIDKeys().publicKey} }
}

test('push deduplicates terminal status, excludes revoked devices and rejects untrusted destinations',async t=>{
  const dir = workspace(t)
  const sessions = devices(dir)
  const active = sessions.pair('viewer').id
  const revoked = sessions.pair('operator').id
  const send = t.mock.fn(async () => ({statusCode:201}))
  const start = () => createPush(dir,'mailto:owner@example.com',send)
  const push = start()
  for (const endpoint of ['https://localhost/test','https://fcm.googleapis.com.invalid/test','https://web.push.apple.com@evil.example/test'])
    assert.throws(()=>push.subscribe(active,subscription(endpoint)))
  push.subscribe(active,subscription('https://web.push.apple.com/a'))
  push.subscribe(revoked,subscription('https://fcm.googleapis.com/b'))
  sessions.revoke(revoked)
  const save = status => writeFileSync(join(dir,'morning.json'),JSON.stringify({
    status, ended:new Date(5000).toISOString(), reason:'PRIVATE_DATA'
  }))
  save('running')
  await deliver(dir,sessions,push,6000)
  save('blocked')
  await deliver(dir,sessions,push,400000)
  assert.equal(send.mock.callCount(),0)
  await deliver(dir,sessions,push,6000)
  await deliver(dir,sessions,start(),7000)
  assert.equal(send.mock.callCount(),1)
  assert.doesNotMatch(send.mock.calls[0].arguments[1],/PRIVATE_DATA/)
  assert.equal(push.subscribed(revoked),false)
  assert.equal(start().publicKey,push.publicKey)
  const gone=createPush(dir,'mailto:owner@example.com',async()=>({statusCode:410}))
  await gone.notify('later','generic',[active])
  assert.equal(push.subscribed(active),false)
})
