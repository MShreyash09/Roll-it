import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {request} from 'node:http'
import {createMonitor} from '../src/monitor-http.mjs'

const token='0123456789abcdef0123456789abcdef'
const bearer='Bearer '+token
const snapshot={jobs:[{id:42,status:'running'}]}

async function fixture(t,read=()=>snapshot){
  const server=createMonitor({token,read})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const {port}=server.address()
  // Pass the raw path through to the server so dot segments survive the client.
  return (path,authorization,method='GET')=>new Promise((resolve,reject)=>{
    const headers=authorization ? {authorization} : {}
    const req=request({host:'127.0.0.1',port,path,method,headers,agent:false},res=>{
      let body=''
      res.setEncoding('utf8')
      res.on('data',chunk=>{body+=chunk})
      res.on('error',reject)
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}))
    })
    req.on('error',reject)
    req.end()
  })
}

test('public shell omits the token and snapshot requires a valid bearer header',async t=>{
  const read=t.mock.fn(()=>snapshot)
  const send=await fixture(t,read)
  const shell=await send('/')
  assert.equal(shell.status,200)
  assert.match(shell.body,/<html\b/i)
  assert.ok(!shell.body.includes(token))
  for(const auth of [undefined,'Bearer wrong',token,'Basic '+token]){
    const response=await send('/snapshot',auth)
    assert.ok([401,403].includes(response.status))
    assert.ok(!response.body.includes(token))
  }
  assert.equal(read.mock.callCount(),0)
})

test('authenticated snapshot returns fresh JSON with caching disabled',async t=>{
  const send=await fixture(t)
  const {status,headers,body}=await send('/snapshot',bearer)
  assert.equal(status,200)
  assert.match(headers['content-type'],/^application\/json\b/i)
  assert.match(headers['cache-control'],/\bno-store\b/i)
  assert.deepEqual(JSON.parse(body),snapshot)
})

test('traversal and POST requests are rejected before reading the snapshot',async t=>{
  const read=t.mock.fn(()=>snapshot)
  const send=await fixture(t,read)
  for(const [path,method] of [['/../package.json','GET'],['/%2e%2e%2fpackage.json','GET'],['/snapshot','POST']]){
    const {status}=await send(path,bearer,method)
    assert.ok(status>=400 && status<500,method+' '+path+' returned '+status)
  }
  assert.equal(read.mock.callCount(),0)
})

test('snapshot read errors return 503 without internal details',async t=>{
  const send=await fixture(t,()=>{throw new Error('private-database-path')})
  const {status,body}=await send('/snapshot',bearer)
  assert.equal(status,503)
  assert.doesNotMatch(body,/private-database-path|monitor-http\.test\.mjs/)
  assert.ok(!body.includes(token))
})
