import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {verifyLive} from '../src/live-worker.mjs'
import {checkoutCases} from '../src/repair.mjs'
import {campaign} from '../src/campaign.mjs'
import {omegaOptions} from '../src/omega-options.mjs'
import {repairPrompt} from '../src/tirion.mjs'

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'roll-it-live-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const rows=checkoutCases(),inputs=rows.map(r=>r.input),expected=rows.map(r=>r.expected)
  const checkpoint={path:join(dir,'stages.sqlite'),input:'a'.repeat(64)}
  const job={consumer:'checkout',rows,checkpoint}
  const wrong=(...phases)=>rows.map(r=>phases.includes(r.phase)?{unexpected:true}:r.expected)
  const requests=[],sources=[],runs=[]
  const request=(...args)=>{
    requests.push(args)
    const source=`// candidate ${requests.length}\n`
    sources.push(source)
    return source
  }
  const verify=(output=()=>expected,generate=request)=>verifyLive(job,{request:generate,
    run(source,actualInputs){
      assert.deepEqual(actualInputs,inputs)
      runs.push(source)
      const n=sources.indexOf(source)+1
      return n?output(n,source):wrong('upgrade')
    }
  })
  return {job,checkpoint,expected,wrong,requests,sources,runs,request,verify}
}

test('verifyLive persists the candidate before execution and verifies on the first pass',t=>{
  const f=fixture(t)
  const result=f.verify((n,source)=>{
    const db=new DatabaseSync(f.checkpoint.path,{readOnly:true})
    try{
      const row=db.prepare('SELECT output FROM stages WHERE name=?').get(`source-${n}`)
      assert.equal(JSON.parse(row.output),source)
    }finally{db.close()}
    return f.expected
  })
  assert.equal(result.status,'verified')
  assert.deepEqual(result.report.baselineFailures,['upgrade'])
  assert.deepEqual(result.report.attempts.map(a=>a.failed),[[]])
  const [original]=f.runs
  assert.deepEqual(f.requests,[[original,['upgrade'],1,original]])
  assert.deepEqual(f.runs,[original,f.sources[0]])
})

test('verifyLive retries a rollback failure with the previous source and the original',t=>{
  const f=fixture(t)
  const result=f.verify(n=>n===1?f.wrong('rollback'):f.expected)
  assert.equal(result.status,'verified')
  assert.deepEqual(result.report.attempts.map(a=>[a.number,a.failed]),[[1,['rollback']],[2,[]]])
  const [original]=f.runs
  assert.deepEqual(f.requests,[
    [original,['upgrade'],1,original],
    [f.sources[0],['rollback'],2,original]
  ])
  assert.deepEqual(f.runs,[original,...f.sources])
})

test('verifyLive reuses a completed checkpoint without requesting again',t=>{
  const f=fixture(t)
  const first=f.verify()
  assert.equal(first.status,'verified')
  const resumed=f.verify()
  assert.deepEqual(resumed.report,first.report)
  assert.ok(first.stages.every(s=>!s.reused))
  assert.deepEqual(resumed.stages,first.stages.map(s=>({...s,reused:true})))
  assert.equal(f.runs.length,2)
  assert.equal(f.requests.length,1)
})

test('verifyLive rejects after two failed candidates',t=>{
  const f=fixture(t)
  const result=f.verify(n=>f.wrong(n===1?'upgrade':'rollback'))
  assert.equal(result.status,'rejected')
  assert.deepEqual(result.report.attempts.map(a=>[a.number,a.failed]),[[1,['upgrade']],[2,['rollback']]])
  assert.equal(f.requests.length,2)
})

test('verifyLive blocks when the provider is missing without exposing its error',t=>{
  const f=fixture(t)
  const detail='Missing provider: private configuration detail'
  let calls=0
  const result=f.verify(undefined,()=>{
    calls++
    throw Error(detail)
  })
  assert.equal(calls,1)
  assert.equal(result.status,'blocked')
  assert.equal(result.report.reason,'Generation failed or attempt already reserved')
  assert.deepEqual(result.report.attempts,[])
  assert.ok(!JSON.stringify(result).includes('private configuration detail'))
  assert.equal(f.runs.length,1)
})

test('verifyLive does not repeat an uncertain paid call after a crash reservation',t=>{
  const f=fixture(t)
  writeFileSync(f.checkpoint.path+'.request-1','reserved\n',{flag:'wx'})
  const result=f.verify()
  assert.equal(result.status,'blocked')
  assert.equal(result.report.reason,'Generation failed or attempt already reserved')
  assert.deepEqual(result.report.attempts,[])
  assert.equal(f.requests.length,0)
  assert.equal(f.runs.length,1)
})

for(const [name,output] of [
  ['non-array',()=>null],
  ['wrong length',()=>[]],
  ['baseline failure',f=>f.wrong('baseline','upgrade')],
  ['rollback failure',f=>f.wrong('rollback','upgrade')],
  ['no upgrade failure',f=>f.expected]
]){
  test(`verifyLive does not request a candidate for baseline results with ${name}`,t=>{
    const f=fixture(t)
    const result=verifyLive(f.job,{request:f.request,run:()=>output(f)})
    assert.equal(result.status,'blocked')
    assert.deepEqual(result.report.attempts,[])
    assert.equal(f.requests.length,0)
  })
}

test('live checkout is opt-in, supports interruption, and cannot certify a committed candidate',()=>{
  const candidate=['--candidate','./repo','a'.repeat(40),'fixtures.json']
  const live='--live'
  assert.equal(omegaOptions(['demo']).live,undefined)
  assert.equal(omegaOptions(['demo',live]).live,true)
  assert.equal(omegaOptions(['demo','--interrupt-after','source-1',live]).interruptAfter,'source-1')
  for(const args of [[live,live],[live,...candidate],[...candidate,live],[live,'--sonar','branch','task']]){
    assert.throws(()=>omegaOptions(['demo',...args]),/Usage:/)
  }
})

test('Tirion receives source and failed phase names without fixture answers',()=>{
  const first=repairPrompt('original',['upgrade'],1,'original')
  assert.match(first,/original/)
  assert.doesNotMatch(first,/Previous candidate/)
  const retry=repairPrompt('candidate-src',['rollback'],2,'original')
  assert.match(retry,/candidate-src/)
  assert.match(retry,/original/)
  assert.match(retry,/rollback/)
  assert.doesNotMatch(first+retry,/Pune|Mumbai|0012|9007199254740993|expected|cases\.json/)
})

test('live campaign requires generation evidence and will not accept an offline result',t=>{
  const f=fixture(t)
  const verified=f.verify()
  function run(report){
    return campaign({path:':memory:',pin:'live',mode:'live',makeRows:()=>f.job.rows,
      dispatch:({consumer})=>({session:'local-'+consumer,result:consumer==='checkout'
        ?{...verified,report}:{consumer,status:'passed'}})})
  }
  const good=run(verified.report)
  assert.equal(good.status,'complete')
  assert.equal(good.publish,false)
  assert.equal(good.simulatedDraft.candidate,verified.report.attempts[0].sha256)
  for(const override of [{generator:undefined},{baselineFailures:[]},{baselineFailures:['upgrade','rollback']},
    {publish:true},{status:'blocked'}]){
    const result=run({...verified.report,...override})
    assert.equal(result.status,'blocked')
    assert.equal(result.simulatedDraft,undefined)
  }
})
