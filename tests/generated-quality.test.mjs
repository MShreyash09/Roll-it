import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import test from 'node:test'
import {liveCampaign} from '../src/generated-quality.mjs'
import {verifyLive} from '../src/live-worker.mjs'
import {omegaOptions} from '../src/omega-options.mjs'
import {checkoutCases} from '../src/repair.mjs'

const quality={branch:'fix/one',revision:'a'.repeat(40),taskId:'task'}
const secret='fake-secret-that-must-not-be-recorded'

const evidence=(identity,q)=>({...identity,scope:'branch',branch:q.branch,
  analysisId:'one',latestAnalysisId:'one',analysisStatus:'SUCCESS',gate:'OK',
  included:true,analyzedAt:new Date().toISOString()})

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'generated-quality-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'campaign.sqlite')
  const stage=join(dir,'stages.sqlite')
  const adapter=join(dir,'adapter.mjs')
  const sources=[]
  const scans=[]
  function dispatch(task,input){
    const result=task.consumer==='checkout'
      ? verifyLive({...task,checkpoint:{path:stage,input}},{
        request(){
          const source=`export default input=>input\n// request ${sources.length+1}\n`
          sources.push(source)
          return source
        },
        run(source){
          // Force a rollback failure on the first generated candidate.
          if(source===sources[1])return task.rows.map(r=>r.expected)
          const failed=source===sources[0]?'rollback':'upgrade'
          return task.rows.map(r=>r.phase===failed?null:r.expected)
        },
      })
      : {consumer:task.consumer,status:'passed'}
    return {session:`test-${task.consumer}`,result}
  }
  const run=(q,scan=evidence)=>liveCampaign({
    path,pin:'test-pin',dispatch,makeRows:checkoutCases,quality:q,
    scan(identity,config){
      scans.push({identity,config})
      return scan(identity,config)
    },
  })
  return {path,stage,adapter,sources,scans,run}
}

function assertUnpublished(result){
  assert.equal(result.publish,false)
  assert.equal(result.checkout.publish,false)
  assert.ok(!result.simulatedDraft)
  assert.ok(!result.checkout.draft)
}

function assertBlocked(result){
  assert.equal(result.status,'blocked')
  assert.equal(result.checkout.quality.status,'blocked')
  assertUnpublished(result)
}

async function generate(f){
  const result=await f.run()
  assertBlocked(result)
  assert.equal(result.reason,'missing candidate analysis')
  assert.equal(result.checkout.behaviour,'passed')
  assert.equal(f.scans.length,0)
  assert.equal(f.sources.length,2)
  assert.deepEqual(readFileSync(f.adapter),Buffer.from(f.sources.at(-1)))
}

test('live quality scans the same verified adapter afresh on each resume',async t=>{
  const f=fixture(t)
  await generate(f)
  const requests=f.sources.length
  for(let i=1;i<=2;i++){
    const result=await f.run(quality)
    assert.equal(result.status,'ready for human review')
    assert.equal(result.checkout.quality.status,'passed')
    assert.equal(result.jobs[2].reused,true)
    assertUnpublished(result)
    assert.equal(f.sources.length,requests)
    assert.equal(f.scans.length,i)
    assert.deepEqual(f.scans.at(-1),{identity:result.checkout.candidate,config:quality})
    assert.equal(result.checkout.candidate.revision,quality.revision)
    assert.equal(result.checkout.candidate.sha256,result.verifiedSha256)
    assert.deepEqual(readFileSync(f.adapter),Buffer.from(f.sources.at(-1)))
  }
})

test('live quality rejects evidence that does not approve the current candidate',async t=>{
  const f=fixture(t)
  await generate(f)
  const requests=f.sources.length
  const cases=[
    ['wrong bytes',{sha256:'0'.repeat(64)}],
    ['main analysis',{scope:'main',branch:'main'}],
    ['wrong branch',{branch:'fix/other'}],
    ['stale analysis',{analyzedAt:'2000-01-01T00:00:00.000Z'}],
    ['future analysis',{analyzedAt:new Date(Date.now()+60_000).toISOString()}],
    ['changed revision',{revision:'b'.repeat(40)}],
    ['pending analysis',{analysisStatus:'PENDING'}],
    ['failed analysis',{analysisStatus:'FAILED'}],
    ['failed gate',{gate:'ERROR'}],
    ['missing latest analysis',{latestAnalysisId:undefined}],
    ['superseded analysis',{latestAnalysisId:'two'}],
  ]
  for(const [name,patch] of cases)await t.test(name,async ()=>{
    const scans=f.scans.length
    assertBlocked(await f.run(quality,(identity,q)=>({...evidence(identity,q),...patch})))
    assert.equal(f.scans.length,scans+1)
    assert.equal(f.sources.length,requests)
  })

  await t.test('scan errors do not expose raw secrets',async ()=>{
    const scans=f.scans.length
    const result=await f.run(quality,async ()=>{throw new Error(secret)})
    assertBlocked(result)
    assert.equal(result.reason,'candidate scan unavailable')
    assert.equal(f.scans.length,scans+1)
    assert.equal(f.sources.length,requests)
    assert.ok(!JSON.stringify(result).includes(secret))
    const db=new DatabaseSync(f.path,{readOnly:true})
    try{
      const decisions=db.prepare('SELECT evidence FROM decisions').all()
      assert.ok(decisions.length>0)
      assert.ok(decisions.every(({evidence})=>!evidence.includes(secret)))
    }finally{db.close()}
  })
})

test('live quality blocks invalid candidates and corrupted checkpoints without scanning',async t=>{
  for(const [name,corrupt,q] of [
    ['main candidate',null,{...quality,branch:'main'}],
    ['corrupt exported adapter','adapter',quality],
    ['corrupt stored stage','stage',quality],
  ])await t.test(name,async t=>{
    const f=fixture(t)
    await generate(f)
    const requests=f.sources.length
    if(corrupt)writeFileSync(f[corrupt],'corrupted checkpoint\n')
    assertBlocked(await f.run(q))
    assert.equal(f.scans.length,0)
    assert.equal(f.sources.length,requests)
  })
})

test('omega quality options require live mode and a complete identity',()=>{
  const args=['--quality',quality.branch,quality.revision,quality.taskId]
  const options=omegaOptions(['demo','--live',...args])
  assert.deepEqual(options.quality,quality)
  assert.throws(()=>omegaOptions(['demo',...args]))
  assert.throws(()=>omegaOptions(['demo','--live',...args.slice(0,-1)]))
})
