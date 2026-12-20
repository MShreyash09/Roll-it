import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {candidateCampaign} from '../src/candidate-campaign.mjs'
import {campaign} from '../src/campaign.mjs'
import {project} from '../src/sonar.mjs'

const revision='a'.repeat(40)
const candidate={revision,fixtureDigest:'b'.repeat(64),base:'c'.repeat(40),head:'d'.repeat(40)}
const identity={project,revision,sha256:'e'.repeat(64),adapter:'adapter.mjs'}
const analysis={...identity,analysisId:'analysis-1',scope:'branch',branch:'fix',
  analyzedAt:'2026-12-20T00:00:00Z',analysisStatus:'SUCCESS',included:true,gate:'OK'}

function setup(t,change={}){
  const dir=mkdtempSync(join(tmpdir(),'roll-it-candidate-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'state.sqlite')
  const calls=[]
  const dispatch=task=>{
    const {consumer}=task
    calls.push(consumer)
    const result={consumer,status:'passed'}
    if(consumer==='checkout'){
      assert.deepEqual(task.candidate,candidate)
      assert.equal(task.rows,undefined)
      result.report={base:candidate.base,head:candidate.head,fixtureDigest:candidate.fixtureDigest,
        candidate:identity,status:'blocked',publish:false,scope:{status:'in scope',candidate:revision},
        patched:[{pass:true}],behaviour:'passed',...change}
    }
    return {session:'session-'+consumer,result}
  }
  const run=options=>candidateCampaign({path,pin:'one',candidate,dispatch,...options})
  return {path,run,calls}
}

test('host renews gate evidence after recovery without redispatching any completed worker',async t=>{
  const {path,run,calls}=setup(t)
  await assert.rejects(run({afterBehaviour(){throw Error('interrupted')}}),/interrupted/)
  const first=await run()
  assert.equal(first.status,'blocked')
  assert.equal(first.checkout.quality.reason,'missing candidate analysis')
  const passed=await run({scan:async input=>{
    assert.deepEqual(input,identity)
    return analysis
  }})
  assert.equal(passed.status,'ready for human review')
  assert.equal(passed.publish,false)
  assert.equal(passed.checkout.quality.analysisId,'analysis-1')
  assert.ok(passed.jobs.every(job=>job.reused))
  assert.equal(passed.simulatedDraft,undefined)
  for(const change of [{gate:'ERROR'},{revision:candidate.head},{sha256:'0'.repeat(64)}]){
    const denied=await run({scan:async()=>({...analysis,...change})})
    assert.equal(denied.status,'blocked')
    assert.equal(denied.checkout.quality.status,'blocked')
  }
  const outage=await run({scan:async()=>{throw Error('sensitive provider error')}})
  assert.equal(outage.status,'blocked')
  assert.doesNotMatch(JSON.stringify(outage),/sensitive/)
  assert.deepEqual(calls,['invoice','notification','checkout'])
  const db=new DatabaseSync(path,{readOnly:true})
  try{
    assert.deepEqual(db.prepare('SELECT status FROM decisions ORDER BY rowid').all().map(d=>d.status),
      ['blocked','ready for human review','blocked','blocked','blocked','blocked'])
    for(const table of ['drafts','receipts']) assert.equal(db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n,0)
  }finally{db.close()}
  await assert.rejects(run({candidate:{...candidate,revision:'f'.repeat(40)}}),/inputs changed/)
  assert.throws(()=>campaign({path,pin:'one',dispatch:assert.fail,makeRows:assert.fail}),/inputs changed/)
})

test('failed behaviour stops before scan and remains visible',async t=>{
  const {run}=setup(t,{behaviour:undefined,reason:'rollback failed'})
  let scans=0
  const result=await run({scan:()=>{scans++;return analysis}})
  assert.equal(result.status,'blocked')
  assert.equal(result.reason,'rollback failed')
  assert.equal(scans,0)
})

test('host rejects substituted source identity and worker-supplied quality decisions',async t=>{
  for(const change of [{candidate:{...identity,revision:candidate.base}},{fixtureDigest:'other'},
    {quality:{status:'passed'}},{status:'ready for human review'},{patched:[{pass:false}]}]){
    const {run}=setup(t,change)
    await assert.rejects(run({scan:async()=>analysis}),/checkout/i)
  }
})
