import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { controller, stopped } from '../src/controller.mjs'
import { command, inspectControls } from '../src/control-store.mjs'
import { createMonitor } from '../src/monitor-http.mjs'
import { activeControls, submit } from '../src/remote.mjs'
import { snapshot } from '../src/monitor-snapshot.mjs'

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'roll-controls-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function act(dir, action) {
  const {runnerId, version} = inspectControls(dir)
  command(dir, runnerId, version, action, 'operator')
}

test('pause and stop require checkpoint acknowledgment and reject stale, duplicate and unknown commands', t => {
  const dir = workspace(t)
  const run = controller(dir, 'one', () => act(dir, 'resume'))
  const {version} = inspectControls(dir)
  for (const action of ['publish','retry','pause','constructor']) assert.throws(() => act(dir, action))
  run.checkpoint()
  assert.throws(() => command(dir, 'one', version, 'stop', 'actor'))
  act(dir, 'pause')
  assert.equal(inspectControls(dir).state, 'pausing')
  run.checkpoint()
  assert.equal(inspectControls(dir).state, 'running')
  act(dir, 'stop')
  assert.throws(() => run.checkpoint(), stopped)
  run.end()
  assert.deepEqual(inspectControls(dir).actions, [])
  assert.ok(inspectControls(dir).events.some(e => e.actor === 'operator' && e.action === 'stop'))
})

test('only one failed non-generation worker retry is allowed even across coordinator restarts', t => {
  const dir = workspace(t)
  const wait = () => act(dir, inspectControls(dir).state === 'paused' ? 'resume' : 'retry')
  let run = controller(dir, 'one', wait)
  run.checkpoint()
  const failure = Object.assign(Error('worker'), {code:'OMEGA_WORKER_FAILED'})
  const fail = t.mock.fn(() => { throw failure })
  assert.throws(() => run.dispatch(fail, {consumer:'checkout'}), failure)
  assert.equal(fail.mock.callCount(), 1)
  assert.throws(() => run.dispatch(fail, {consumer:'notification'}), failure)
  assert.equal(fail.mock.callCount(), 3)
  run.end()
  run = controller(dir, 'two', wait)
  assert.throws(() => command(dir, 'one', inspectControls(dir).version, 'resume', 'actor'))
  run.checkpoint()
  assert.throws(() => run.dispatch(fail, {consumer:'invoice'}), failure)
  assert.equal(fail.mock.callCount(), 4)
  run.checkpoint('finalizing')
  assert.throws(() => act(dir,'stop'))
  run.end()
})

test('stale heartbeat and mismatched runner fail closed, including for operator submissions', t => {
  const dir = workspace(t)
  controller(dir, 'one')
  writeFileSync(join(dir,'morning.json'), JSON.stringify({
    id:'test',status:'running',runnerId:'one',jobs:[],publish:false
  }))
  for (const pulse of [{id:'other',at:Date.now()},{id:'one',at:Date.now()-20000}]) {
    writeFileSync(join(dir,'runner.json'), JSON.stringify(pulse))
    assert.equal(activeControls(dir), null)
    assert.throws(() => submit(dir,'one',inspectControls(dir).version,'resume','operator'))
  }
  writeFileSync(join(dir,'runner.json'), JSON.stringify({id:'one',at:Date.now()}))
  const controls = activeControls(dir)
  assert.match(snapshot(dir, Date.now(), controls).html, /Paused/)
  submit(dir,'one',controls.version,'resume','operator')
  assert.throws(() => submit(dir,'one',controls.version,'stop','operator'))
})

test('private proxy requires owner identity and operator POST from the configured HTTPS origin', async t => {
  const tailnet = { host:'runner.example.ts.net:8443', login:'owner@example.com' }
  const write = t.mock.fn()
  const server = createMonitor({ token:'viewer', operator:'operator', read:()=>({}), write, tailnet })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const base = { host:tailnet.host, origin:'https://'+tailnet.host, authorization:'Bearer operator',
    'tailscale-user-login':tailnet.login, 'x-runner':'session', 'x-version':'5' }
  function post(overrides, path='/control/pause') {
    return new Promise((resolve,reject) => {
      const req = request({host:'127.0.0.1',port:server.address().port,path,method:'POST',
        headers:{...base,...overrides},agent:false}, res => {
        res.resume()
        resolve(res.statusCode)
      })
      req.on('error',reject)
      req.end()
    })
  }
  for (const headers of [{authorization:'Bearer viewer'},{origin:''},{origin:'https://wrong.example'},
    {'tailscale-user-login':''},{'tailscale-user-login':'other'}, {host:'outside.example'}]) {
    assert.equal(await post(headers),403)
  }
  assert.equal(await post({},'/control/merge'),404)
  assert.equal(write.mock.callCount(),0)
  assert.equal(await post({}),204)
  assert.deepEqual(write.mock.calls[0].arguments,['session',5,'pause',tailnet.login])
})
