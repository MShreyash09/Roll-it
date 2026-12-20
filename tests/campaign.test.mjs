import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {campaign} from '../src/campaign.mjs'

function attempt(number,failed=[]){
  return {number,sha256:String(number).repeat(64),outputDigest:'a'.repeat(64),failed}
}
const retry=[attempt(1,['upgrade']),attempt(2)]

function fixture(t,attempts=retry,status='verified'){
  const dir=mkdtempSync(join(tmpdir(),'roll-it-recovery-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'test.sqlite')
  const calls=[]
  function dispatch({consumer}){
    calls.push(consumer)
    const result=consumer==='checkout'
      ?{consumer,status,report:{attempts}}
      :{consumer,status:'passed'}
    return {session:'session-'+calls.length,result}
  }
  function sql(statement){
    const db=new DatabaseSync(path)
    try{return db.prepare(statement).all()}finally{db.close()}
  }
  const run=options=>campaign({path,pin:'one',makeRows:()=>[],dispatch,...options})
  return {run,calls,sql,dispatch}
}

for(const attempts of [[attempt(1)],retry]){
  test('creates a local draft for the passing attempt '+attempts.length,t=>{
    const {run,sql}=fixture(t,attempts)
    const result=run()
    const candidate=attempts.at(-1).sha256
    assert.equal(result.status,'complete')
    assert.equal(result.publish,false)
    assert.deepEqual(result.simulatedDraft,{candidate,created:true})
    for(const table of ['drafts','receipts']) assert.equal(sql('SELECT * FROM '+table)[0].candidate,candidate)
  })
}

test('two resumes reconcile one simulated draft without repeating verification',t=>{
  const {run,calls,sql}=fixture(t)
  assert.throws(()=>run({afterCreate(){throw Error('interrupted')}}),/interrupted/)
  assert.equal(sql('SELECT * FROM receipts').length,0)
  for(let i=0;i<2;i++){
    const result=run({makeRows:()=>assert.fail(),dispatch:()=>assert.fail()})
    assert.equal(result.status,'complete')
    assert.equal(result.publish,false)
    assert.equal(result.simulatedDraft.created,false)
    assert.ok(result.jobs.every(j=>j.reused))
  }
  assert.equal(calls.length,3)
  for(const table of ['drafts','receipts']) assert.equal(sql('SELECT * FROM '+table).length,1)
})

test('failed dispatch rolls back only unfinished work',t=>{
  const {run,calls,dispatch}=fixture(t)
  assert.throws(()=>run({dispatch(task){
    if(task.consumer==='notification') throw Error('worker failed')
    return dispatch(task)
  }}),/worker failed/)
  assert.deepEqual(run().jobs.map(j=>j.reused),[true,false,false])
  assert.deepEqual(calls,['invoice','notification','checkout'])
})

test('changed inputs and corrupted evidence block reuse',t=>{
  const {run,sql}=fixture(t)
  run()
  assert.throws(()=>run({pin:'two'}),/inputs changed/)
  sql("UPDATE jobs SET output='{}'")
  assert.throws(()=>run(),/Invalid saved verification/)
})

test('closed or conflicting drafts stop recovery',t=>{
  const {run,sql}=fixture(t)
  run()
  sql("UPDATE drafts SET state='closed'")
  assert.throws(()=>run(),/conflicting/)
  sql("UPDATE drafts SET state='open',candidate='different'")
  assert.throws(()=>run(),/conflicting/)
})

for(const [name,attempts,status] of [
  ['blocked checkout',retry,'blocked'],
  ['exhausted retries',[attempt(1,['rollback']),attempt(2,['review'])],'rejected'],
  ['failed final attempt marked verified',[attempt(1,['rollback']),attempt(2,['review'])]],
  ['empty history',[]],
  ['non-array history',{0:attempt(1),length:1}],
  ['null attempt',[null]],
  ['out-of-order attempt',[attempt(2)]],
  ['retry after success',[attempt(1),attempt(2)]],
  ['extra attempt',[attempt(1,['upgrade']),attempt(2,['review']),attempt(3)]],
  ['malformed failure list',[attempt(1,'')]],
  ['malformed failure reason',[attempt(1,[null]),attempt(2)]],
  ['invalid first hash',[{...retry[0],sha256:'bad'},attempt(2)]],
  ['invalid candidate hash',[{...attempt(1),sha256:'bad'}]],
  ['missing output digest',[{...attempt(1),outputDigest:undefined}]]
]){
  test(name+' produces no draft or receipt',t=>{
    const {run,sql}=fixture(t,attempts,status)
    const result=run()
    assert.equal(result.status,'blocked')
    assert.equal(result.publish,false)
    for(const table of ['drafts','receipts']) assert.equal(sql('SELECT * FROM '+table).length,0)
  })
}
